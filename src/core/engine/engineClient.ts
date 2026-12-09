import { Chess } from 'chess.js';
import { createStockfishWorker, type WorkerLike } from './stockfishWorker';
import type { EngineEvaluation, EngineThreadMode, PvLine } from './types';
import { parseBestMoveLine, parseUciInfoLine } from './uciParser';

interface ActiveSearch {
  fen: string;
  targetDepth: number;
  multiPv: number;
  linesByMultipv: Map<number, PvLine>;
  maxDepthSeen: number;
  onProgress?: (evaluation: EngineEvaluation) => void;
  resolve: (evaluation: EngineEvaluation) => void;
  reject: (err: Error) => void;
  cleanupAbort?: () => void;
  aborted: boolean;
}

interface LineWaiter {
  predicate: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (err: Error) => void;
}

/**
 * Cancellable UCI client managing a Stockfish Web Worker lifecycle and MultiPV searches.
 */
export class EngineClient {
  private factory: (opts?: { preferLite?: boolean }) => { worker: WorkerLike; mode: EngineThreadMode };
  private forceLite = false;
  private worker: WorkerLike | null = null;
  private mode: EngineThreadMode = 'single-thread';
  private readyPromise: Promise<EngineThreadMode> | null = null;
  private activeSearch: ActiveSearch | null = null;
  private pendingLineWaiters: LineWaiter[] = [];
  private stopPromise: Promise<void> | null = null;
  private opQueue: Promise<void> = Promise.resolve();
  private disposeGeneration = 0;
  private lastConfig = {
    threads: 1,
    hashMb: 64,
    multiPv: 5,
    limitStrength: false,
    elo: 1500,
  };

  constructor(
    factory: (opts?: { preferLite?: boolean }) => { worker: WorkerLike; mode: EngineThreadMode } = createStockfishWorker
  ) {
    this.factory = factory;
  }

  getThreadMode(): EngineThreadMode {
    return this.mode;
  }

  private enqueueOp<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(fn, fn);
    this.opQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private assertActiveGeneration(expectedGen: number): void {
    if (this.disposeGeneration !== expectedGen) {
      throw new Error('Engine disposed');
    }
  }

  async init(): Promise<EngineThreadMode> {
    const gen = this.disposeGeneration;
    return this.enqueueOp(() => this.initInternal(gen));
  }

  private async initInternal(expectedGen: number): Promise<EngineThreadMode> {
    this.assertActiveGeneration(expectedGen);
    if (this.readyPromise) return this.readyPromise;
    const promise = this.spawnAndHandshake(expectedGen).catch((err) => {
      if (this.readyPromise === promise) {
        this.readyPromise = null;
      }
      throw err;
    });
    this.readyPromise = promise;
    return promise;
  }

  private async spawnAndHandshake(expectedGen: number): Promise<EngineThreadMode> {
    try {
      return await this.spawnAndHandshakeOnce(expectedGen, this.forceLite);
    } catch (err) {
      if (!this.forceLite && this.disposeGeneration === expectedGen) {
        this.forceLite = true;
        return this.spawnAndHandshakeOnce(expectedGen, true);
      }
      throw err;
    }
  }

  private async spawnAndHandshakeOnce(
    expectedGen: number,
    preferLite: boolean
  ): Promise<EngineThreadMode> {
    const { worker, mode } = this.factory({ preferLite });
    this.worker = worker;
    this.mode = mode;

    worker.onmessage = (ev) => {
      if (this.worker !== worker) return;
      const text = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line) this.handleLine(line);
      }
    };

    worker.onerror = () => {
      if (this.worker !== worker) return;
      const err = new Error('Stockfish worker crashed');
      this.readyPromise = null;
      this.rejectLineWaiters(err);

      const search = this.activeSearch;
      this.activeSearch = null;
      if (search) {
        search.cleanupAbort?.();
        search.reject(search.aborted ? new Error('Search aborted') : err);
      }

      worker.terminate();
      if (this.worker === worker) {
        this.worker = null;
      }
    };

    try {
      this.assertActiveGeneration(expectedGen);
      this.send('uci');
      await this.waitForLine((l) => l === 'uciok', 20000);
      this.assertActiveGeneration(expectedGen);
      this.send('setoption name UCI_ShowWDL value true');
      this.send('isready');
      await this.waitForLine((l) => l === 'readyok', 20000);
      this.assertActiveGeneration(expectedGen);
      return mode;
    } catch (err) {
      worker.terminate();
      if (this.worker === worker) {
        this.worker = null;
      }
      throw err;
    }
  }

  private handleLine(line: string): void {
    // Notify any handshake/sync waiters
    for (let i = this.pendingLineWaiters.length - 1; i >= 0; i--) {
      const waiter = this.pendingLineWaiters[i];
      if (waiter.predicate(line)) {
        this.pendingLineWaiters.splice(i, 1);
        waiter.resolve(line);
      }
    }

    const search = this.activeSearch;
    if (!search) return;

    if (line.startsWith('info ')) {
      const pvLine = parseUciInfoLine(line, search.fen);
      if (!pvLine) return;

      if (pvLine.depth > search.maxDepthSeen) {
        search.maxDepthSeen = pvLine.depth;
      }
      search.linesByMultipv.set(pvLine.multipv, pvLine);
      if (!search.aborted && search.onProgress) {
        search.onProgress(this.buildEvalSnapshot(search, null, null, false));
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const bm = parseBestMoveLine(line);
      this.activeSearch = null;
      search.cleanupAbort?.();
      if (search.aborted) {
        search.reject(new Error('Search aborted'));
        return;
      }
      search.resolve(
        this.buildEvalSnapshot(search, bm?.bestMoveUci ?? null, bm?.ponderUci ?? null, true)
      );
    }
  }

  private buildEvalSnapshot(
    search: ActiveSearch,
    bestMoveUci: string | null,
    ponderUci: string | null,
    isComplete: boolean
  ): EngineEvaluation {
    const rawLines = Array.from(search.linesByMultipv.values()).filter(
      (l) => l.multipv <= search.multiPv
    );
    const dedupedByFirstMove = new Map<string, PvLine>();
    const noMoveLines: PvLine[] = [];
    for (const line of rawLines) {
      const firstMove = line.uciMoves[0];
      if (!firstMove) {
        noMoveLines.push(line);
        continue;
      }
      const existing = dedupedByFirstMove.get(firstMove);
      if (
        !existing ||
        line.depth > existing.depth ||
        (line.depth === existing.depth && line.multipv < existing.multipv)
      ) {
        dedupedByFirstMove.set(firstMove, line);
      }
    }
    const lines = [...dedupedByFirstMove.values(), ...noMoveLines].sort(
      (a, b) => a.multipv - b.multipv
    );

    return {
      fen: search.fen,
      targetDepth: search.targetDepth,
      currentDepth: search.maxDepthSeen,
      multiPv: search.multiPv,
      lines,
      bestMoveUci,
      ponderUci,
      isComplete,
      timestamp: Date.now(),
    };
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private rejectLineWaiters(err: Error): void {
    const waiters = this.pendingLineWaiters;
    this.pendingLineWaiters = [];
    for (const waiter of waiters) {
      waiter.reject(err);
    }
  }

  private waitForLine(predicate: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pendingLineWaiters.findIndex((w) => w.resolve === wrappedResolve);
        if (idx !== -1) this.pendingLineWaiters.splice(idx, 1);
        reject(new Error('Stockfish response timeout'));
      }, timeoutMs);

      const wrappedResolve = (line: string) => {
        clearTimeout(timer);
        resolve(line);
      };
      this.pendingLineWaiters.push({
        predicate,
        resolve: wrappedResolve,
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  async stopCurrent(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;
    const current = this.activeSearch;
    if (!current) return;

    const gen = this.disposeGeneration;
    current.aborted = true;
    this.send('stop');

    const promise = (async () => {
      try {
        await this.waitForLine((l) => l.startsWith('bestmove '), 1500);
      } catch {
        // Do not respawn if the client was disposed while stopping
        if (this.disposeGeneration !== gen) {
          return;
        }
        // Respawn hung or crashed worker cleanly
        try {
          this.teardownWorker('Engine restarted');
          await this.initInternal(gen);
          this.assertActiveGeneration(gen);
          await this.applyConfig(this.lastConfig, gen);
        } catch (err) {
          if (this.disposeGeneration !== gen) {
            return;
          }
          throw err;
        }
      }
    })();

    this.stopPromise = promise;
    try {
      await promise;
    } finally {
      if (this.stopPromise === promise) {
        this.stopPromise = null;
      }
    }
  }

  async configure(opts: {
    threads?: number;
    hashMb?: number;
    multiPv?: number;
    limitStrength?: boolean;
    elo?: number;
  }): Promise<void> {
    const gen = this.disposeGeneration;
    return this.enqueueOp(async () => {
      this.assertActiveGeneration(gen);
      await this.initInternal(gen);
      await this.stopCurrent();
      this.assertActiveGeneration(gen);
      await this.applyConfig(opts, gen);
    });
  }

  private async applyConfig(
    opts: {
      threads?: number;
      hashMb?: number;
      multiPv?: number;
      limitStrength?: boolean;
      elo?: number;
    },
    expectedGen: number
  ): Promise<void> {
    this.assertActiveGeneration(expectedGen);
    this.lastConfig = { ...this.lastConfig, ...opts };

    const effectiveThreads = this.mode === 'multi-thread' ? Math.max(1, this.lastConfig.threads) : 1;
    if (this.mode === 'multi-thread') {
      this.send(`setoption name Threads value ${effectiveThreads}`);
    }
    this.send(`setoption name Hash value ${this.lastConfig.hashMb}`);
    this.send(`setoption name MultiPV value ${this.lastConfig.multiPv}`);
    this.send(
      `setoption name UCI_LimitStrength value ${this.lastConfig.limitStrength ? 'true' : 'false'}`
    );
    if (this.lastConfig.limitStrength) {
      this.send(
        `setoption name UCI_Elo value ${Math.max(800, Math.min(2850, this.lastConfig.elo))}`
      );
    }
    this.send('isready');
    await this.waitForLine((l) => l === 'readyok', 3000);
    this.assertActiveGeneration(expectedGen);
  }

  private checkTerminalPosition(
    fen: string,
    targetDepth: number,
    multiPv: number
  ): EngineEvaluation | null {
    const chess = new Chess(fen);
    if (!chess.isGameOver()) return null;

    let winPct = 50;
    let scoreType: 'cp' | 'mate' = 'cp';
    let score = 0;

    if (chess.isCheckmate()) {
      scoreType = 'mate';
      score = 0;
      winPct = chess.turn() === 'w' ? 0 : 100;
    }

    return {
      fen,
      targetDepth,
      currentDepth: targetDepth,
      multiPv,
      lines: [
        {
          multipv: 1,
          depth: targetDepth,
          scoreType,
          score,
          winPct,
          nodes: 0,
          nps: 0,
          uciMoves: [],
          sanMoves: [],
        },
      ],
      bestMoveUci: null,
      ponderUci: null,
      isComplete: true,
      timestamp: Date.now(),
    };
  }

  private runSearch(params: {
    fen: string;
    startFen?: string;
    moves?: string[];
    targetDepth: number;
    multiPv: number;
    goCommand: string;
    maxTimeMs?: number;
    onProgress?: (evaluation: EngineEvaluation) => void;
    signal?: AbortSignal;
  }): Promise<EngineEvaluation> {
    if (params.signal?.aborted) {
      return Promise.reject(new Error('Search aborted'));
    }

    return new Promise((resolve, reject) => {
      const search: ActiveSearch = {
        fen: params.fen,
        targetDepth: params.targetDepth,
        multiPv: params.multiPv,
        linesByMultipv: new Map(),
        maxDepthSeen: 0,
        onProgress: params.onProgress,
        resolve,
        reject,
        aborted: false,
      };
      this.activeSearch = search;

      const timer =
        params.maxTimeMs && params.maxTimeMs > 0
          ? setTimeout(() => {
              if (this.activeSearch === search && !search.aborted) {
                this.send('stop');
              }
            }, params.maxTimeMs + 200)
          : null;

      const onAbort = () => {
        if (this.activeSearch === search) {
          void this.stopCurrent().catch(() => {});
        }
      };
      if (params.signal) {
        params.signal.addEventListener('abort', onAbort, { once: true });
      }
      search.cleanupAbort = () => {
        if (timer) clearTimeout(timer);
        if (params.signal) params.signal.removeEventListener('abort', onAbort);
      };

      const positionCmd =
        params.moves && params.moves.length > 0
          ? `position ${params.startFen ? `fen ${params.startFen}` : 'startpos'} moves ${params.moves.join(' ')}`
          : `position fen ${params.fen}`;
      this.send(positionCmd);
      this.send(params.goCommand);
    });
  }

  async analyzePosition(params: {
    fen: string;
    startFen?: string;
    moves?: string[];
    depth: number;
    multiPv: number;
    maxTimeMs?: number;
    onProgress?: (evaluation: EngineEvaluation) => void;
    signal?: AbortSignal;
  }): Promise<EngineEvaluation> {
    const terminal = this.checkTerminalPosition(params.fen, params.depth, params.multiPv);
    if (terminal) return terminal;

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    const gen = this.disposeGeneration;
    const { promise } = await this.enqueueOp(async () => {
      this.assertActiveGeneration(gen);
      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      await this.initInternal(gen);
      await this.stopCurrent();
      this.assertActiveGeneration(gen);

      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      if (this.lastConfig.multiPv !== params.multiPv || this.lastConfig.limitStrength) {
        await this.applyConfig({ multiPv: params.multiPv, limitStrength: false }, gen);
      }

      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      const goCommand =
        params.maxTimeMs && params.maxTimeMs > 0
          ? `go depth ${params.depth} movetime ${params.maxTimeMs}`
          : `go depth ${params.depth}`;

      const searchPromise = this.runSearch({
        fen: params.fen,
        startFen: params.startFen,
        moves: params.moves,
        targetDepth: params.depth,
        multiPv: params.multiPv,
        goCommand,
        maxTimeMs: params.maxTimeMs,
        onProgress: params.onProgress,
        signal: params.signal,
      });
      searchPromise.catch(() => {});
      return { promise: searchPromise };
    });

    return promise;
  }

  async findBotMove(params: {
    fen: string;
    elo: number;
    moveTimeMs?: number;
    signal?: AbortSignal;
  }): Promise<string | null> {
    if (new Chess(params.fen).isGameOver()) {
      return null;
    }
    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    const gen = this.disposeGeneration;
    const { promise } = await this.enqueueOp(async () => {
      this.assertActiveGeneration(gen);
      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      await this.initInternal(gen);
      await this.stopCurrent();
      this.assertActiveGeneration(gen);

      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      const placement = params.fen.split(' ')[0] ?? '';
      const weights: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
      let nonKingMaterial = 0;
      for (const ch of placement) {
        const lower = ch.toLowerCase();
        if (lower in weights) nonKingMaterial += weights[lower];
      }
      // At >= 2100 Elo in reduced endgames (or >= 2600 overall), disable UCI_LimitStrength
      // so Stockfish uses the full movetime budget instead of injecting random endgame blunders.
      const useLimitStrength =
        params.elo < 2600 && !(params.elo >= 2100 && nonKingMaterial <= 20);
      await this.applyConfig({ multiPv: 1, limitStrength: useLimitStrength, elo: params.elo }, gen);

      if (params.signal?.aborted) {
        throw new Error('Search aborted');
      }

      const moveTime = Math.max(150, params.moveTimeMs ?? 600);
      const searchPromise = this.runSearch({
        fen: params.fen,
        targetDepth: 20,
        multiPv: 1,
        goCommand: `go movetime ${moveTime}`,
        signal: params.signal,
      });
      searchPromise.catch(() => {});
      return { promise: searchPromise };
    });

    const evaluation = await promise;
    return evaluation.bestMoveUci;
  }

  private teardownWorker(reason: string): void {
    const search = this.activeSearch;
    this.activeSearch = null;
    if (search) {
      search.cleanupAbort?.();
      search.reject(new Error(search.aborted ? 'Search aborted' : reason));
    }

    this.readyPromise = null;
    this.rejectLineWaiters(new Error(reason));
    this.worker?.terminate();
    this.worker = null;
  }

  dispose(): void {
    this.disposeGeneration += 1;
    this.teardownWorker('Engine disposed');
  }
}
