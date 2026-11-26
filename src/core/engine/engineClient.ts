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
  private factory: () => { worker: WorkerLike; mode: EngineThreadMode };
  private worker: WorkerLike | null = null;
  private mode: EngineThreadMode = 'single-thread';
  private readyPromise: Promise<EngineThreadMode> | null = null;
  private activeSearch: ActiveSearch | null = null;
  private pendingLineWaiters: LineWaiter[] = [];
  private lastConfig = {
    threads: 1,
    hashMb: 64,
    multiPv: 5,
    limitStrength: false,
    elo: 1500,
  };

  constructor(
    factory: () => { worker: WorkerLike; mode: EngineThreadMode } = createStockfishWorker
  ) {
    this.factory = factory;
  }

  getThreadMode(): EngineThreadMode {
    return this.mode;
  }

  async init(): Promise<EngineThreadMode> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.spawnAndHandshake().catch((err) => {
      this.readyPromise = null;
      throw err;
    });
    return this.readyPromise;
  }

  private async spawnAndHandshake(): Promise<EngineThreadMode> {
    const { worker, mode } = this.factory();
    this.worker = worker;
    this.mode = mode;

    worker.onmessage = (ev) => {
      const text = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line) this.handleLine(line);
      }
    };

    worker.onerror = () => {
      const err = new Error('Stockfish worker crashed');
      this.readyPromise = null;
      this.rejectLineWaiters(err);

      const search = this.activeSearch;
      this.activeSearch = null;
      if (search) {
        search.cleanupAbort?.();
        if (!search.aborted) {
          search.reject(err);
        }
      }

      worker.terminate();
      if (this.worker === worker) {
        this.worker = null;
      }
    };

    this.send('uci');
    await this.waitForLine((l) => l === 'uciok', 5000);
    this.send('isready');
    await this.waitForLine((l) => l === 'readyok', 5000);
    return mode;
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
    const lines = Array.from(search.linesByMultipv.values())
      .filter((l) => l.multipv <= search.multiPv)
      .sort((a, b) => a.multipv - b.multipv);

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
    const current = this.activeSearch;
    if (!current) return;
    current.aborted = true;
    this.send('stop');
    try {
      await this.waitForLine((l) => l.startsWith('bestmove '), 1500);
    } catch {
      // Respawn hung worker cleanly
      this.dispose();
      await this.init();
      await this.configure(this.lastConfig);
    }
  }

  async configure(opts: {
    threads?: number;
    hashMb?: number;
    multiPv?: number;
    limitStrength?: boolean;
    elo?: number;
  }): Promise<void> {
    await this.init();
    this.lastConfig = { ...this.lastConfig, ...opts };
    await this.stopCurrent();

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
    targetDepth: number;
    multiPv: number;
    goCommand: string;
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

      if (params.signal) {
        const onAbort = () => {
          if (this.activeSearch === search) {
            void this.stopCurrent();
          }
        };
        params.signal.addEventListener('abort', onAbort, { once: true });
        search.cleanupAbort = () => params.signal?.removeEventListener('abort', onAbort);
      }

      this.send(`position fen ${params.fen}`);
      this.send(params.goCommand);
    });
  }

  async analyzePosition(params: {
    fen: string;
    depth: number;
    multiPv: number;
    onProgress?: (evaluation: EngineEvaluation) => void;
    signal?: AbortSignal;
  }): Promise<EngineEvaluation> {
    const terminal = this.checkTerminalPosition(params.fen, params.depth, params.multiPv);
    if (terminal) return terminal;

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    await this.init();
    await this.stopCurrent();

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    if (this.lastConfig.multiPv !== params.multiPv || this.lastConfig.limitStrength) {
      await this.configure({ multiPv: params.multiPv, limitStrength: false });
    }

    return this.runSearch({
      fen: params.fen,
      targetDepth: params.depth,
      multiPv: params.multiPv,
      goCommand: `go depth ${params.depth}`,
      onProgress: params.onProgress,
      signal: params.signal,
    });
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

    await this.init();
    await this.stopCurrent();

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    await this.configure({ multiPv: 1, limitStrength: true, elo: params.elo });

    const evaluation = await this.runSearch({
      fen: params.fen,
      targetDepth: 12,
      multiPv: 1,
      goCommand: `go movetime ${params.moveTimeMs ?? 600}`,
      signal: params.signal,
    });
    return evaluation.bestMoveUci;
  }

  dispose(): void {
    const search = this.activeSearch;
    this.activeSearch = null;
    if (search) {
      search.cleanupAbort?.();
      search.reject(new Error(search.aborted ? 'Search aborted' : 'Engine disposed'));
    }

    this.readyPromise = null;
    this.rejectLineWaiters(new Error('Engine disposed'));
    this.worker?.terminate();
    this.worker = null;
  }
}
