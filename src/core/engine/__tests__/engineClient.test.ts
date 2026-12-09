import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineClient } from '../engineClient';
import {
  createStockfishWorker,
  detectEngineThreadMode,
  type WorkerLike,
} from '../stockfishWorker';
import type { EngineEvaluation } from '../types';

class MockStockfishWorker implements WorkerLike {
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  sent: string[] = [];
  terminated = false;
  autoRespondGo = true;
  autoRespondStop = true;
  autoRespondUci = true;
  autoRespondReady = true;
  private commandWaiters: Array<{ predicate: (cmd: string) => boolean; resolve: () => void }> = [];

  postMessage(cmd: string) {
    this.sent.push(cmd);
    for (let i = this.commandWaiters.length - 1; i >= 0; i--) {
      if (this.commandWaiters[i].predicate(cmd)) {
        const waiter = this.commandWaiters[i];
        this.commandWaiters.splice(i, 1);
        waiter.resolve();
      }
    }

    if (cmd === 'uci' && this.autoRespondUci) {
      queueMicrotask(() => this.emit('uciok'));
    } else if (cmd === 'isready' && this.autoRespondReady) {
      queueMicrotask(() => this.emit('readyok'));
    } else if (cmd.startsWith('go ') && this.autoRespondGo) {
      queueMicrotask(() => {
        this.emit('info depth 10 multipv 1 score cp 25 nodes 1000 nps 50000 pv e2e4 e7e5');
        this.emit('info depth 10 multipv 2 score cp 10 nodes 1000 nps 50000 pv d2d4 d7d5');
        this.emit('bestmove e2e4 ponder e7e5');
      });
    } else if (cmd === 'stop' && this.autoRespondStop) {
      queueMicrotask(() => this.emit('bestmove e2e4'));
    }
  }

  waitForCommand(predicate: (cmd: string) => boolean): Promise<void> {
    if (this.sent.some(predicate)) return Promise.resolve();
    return new Promise((resolve) => {
      this.commandWaiters.push({ predicate, resolve });
    });
  }

  emit(line: string) {
    this.onmessage?.({ data: line });
  }

  triggerError(ev: unknown = new Error('Worker error')) {
    this.onerror?.(ev);
  }

  terminate() {
    this.terminated = true;
  }
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('stockfishWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects single-thread mode when crossOriginIsolated is false', () => {
    vi.stubGlobal('window', { crossOriginIsolated: false });
    expect(detectEngineThreadMode()).toBe('single-thread');
  });

  it('detects multi-thread mode when crossOriginIsolated and SharedArrayBuffer are available', () => {
    vi.stubGlobal('window', { crossOriginIsolated: true });
    vi.stubGlobal('SharedArrayBuffer', ArrayBuffer);
    expect(detectEngineThreadMode()).toBe('multi-thread');
  });

  it('selects the matching Stockfish script path in createStockfishWorker', () => {
    const workerPaths: string[] = [];
    class FakeWorker {
      onmessage = null;
      onerror = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor(url: string) {
        workerPaths.push(url);
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    vi.stubGlobal('window', { crossOriginIsolated: false });
    const single = createStockfishWorker();
    expect(single.mode).toBe('single-thread');
    expect(workerPaths[0]).toBe('/engine/stockfish-19-single.js');

    vi.stubGlobal('window', { crossOriginIsolated: true });
    vi.stubGlobal('SharedArrayBuffer', ArrayBuffer);
    const multi = createStockfishWorker();
    expect(multi.mode).toBe('multi-thread');
    expect(workerPaths[1]).toBe('/engine/stockfish-19.js');
  });
});

describe('EngineClient', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('initializes UCI, evaluates MultiPV lines, and skips terminal checkmate FENs', async () => {
    const worker = new MockStockfishWorker();
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));

    const mode = await client.init();
    expect(mode).toBe('single-thread');
    expect(client.getThreadMode()).toBe('single-thread');

    const result = await client.analyzePosition({ fen: START_FEN, depth: 10, multiPv: 2 });
    expect(result.isComplete).toBe(true);
    expect(result.bestMoveUci).toBe('e2e4');
    expect(result.ponderUci).toBe('e7e5');
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0].multipv).toBe(1);
    expect(result.lines[1].multipv).toBe(2);

    // Fool's mate (White is checkmated -> terminal evaluation without calling `go`)
    const foolMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const sentBefore = worker.sent.length;
    const mateEval = await client.analyzePosition({ fen: foolMateFen, depth: 10, multiPv: 2 });
    expect(worker.sent.length).toBe(sentBefore);
    expect(mateEval.isComplete).toBe(true);
    expect(mateEval.lines[0].scoreType).toBe('mate');
    expect(mateEval.lines[0].score).toBe(0);
    expect(mateEval.lines[0].winPct).toBe(0);

    client.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('handles terminal stalemate and Black-mated positions without calling engine', async () => {
    const worker = new MockStockfishWorker();
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));
    await client.init();

    // Stalemate: Black to move, no legal moves, not in check
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const sentBefore = worker.sent.length;
    const stalemateEval = await client.analyzePosition({
      fen: stalemateFen,
      depth: 12,
      multiPv: 3,
    });
    expect(worker.sent.length).toBe(sentBefore);
    expect(stalemateEval.isComplete).toBe(true);
    expect(stalemateEval.lines[0].scoreType).toBe('cp');
    expect(stalemateEval.lines[0].score).toBe(0);
    expect(stalemateEval.lines[0].winPct).toBe(50);

    // Checkmate where Black is mated -> White has 100% winPct
    const queenMateFen = 'k7/1Q6/1K6/8/8/8/8/8 b - - 0 1';
    const mateEval = await client.analyzePosition({ fen: queenMateFen, depth: 12, multiPv: 1 });
    expect(worker.sent.length).toBe(sentBefore);
    expect(mateEval.lines[0].scoreType).toBe('mate');
    expect(mateEval.lines[0].score).toBe(0);
    expect(mateEval.lines[0].winPct).toBe(100);

    client.dispose();
  });

  it('streams progressive MultiPV updates via onProgress before bestmove', async () => {
    const worker = new MockStockfishWorker();
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));
    await client.init();

    const progressUpdates: EngineEvaluation[] = [];
    const finalEval = await client.analyzePosition({
      fen: START_FEN,
      depth: 10,
      multiPv: 2,
      onProgress: (ev) => progressUpdates.push(ev),
    });

    expect(progressUpdates.length).toBe(2);
    expect(progressUpdates[0].isComplete).toBe(false);
    expect(progressUpdates[0].bestMoveUci).toBeNull();
    expect(progressUpdates[0].lines).toHaveLength(1);
    expect(progressUpdates[1].lines).toHaveLength(2);
    expect(finalEval.isComplete).toBe(true);

    client.dispose();
  });

  it('cancels an active search via AbortSignal and allows subsequent searches', async () => {
    const worker = new MockStockfishWorker();
    worker.autoRespondGo = false;
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));
    await client.init();

    // Pre-aborted signal rejects before starting search
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(
      client.analyzePosition({
        fen: START_FEN,
        depth: 10,
        multiPv: 1,
        signal: preAborted.signal,
      })
    ).rejects.toThrow('Search aborted');
    expect(worker.sent.some((c) => c.startsWith('go '))).toBe(false);

    // Mid-search abort sends `stop` and rejects with Search aborted
    const controller = new AbortController();
    const searchPromise = client.analyzePosition({
      fen: START_FEN,
      depth: 14,
      multiPv: 1,
      signal: controller.signal,
    });

    // Wait for `go depth 14` to be dispatched
    await worker.waitForCommand((c) => c === 'go depth 14');

    controller.abort();
    await expect(searchPromise).rejects.toThrow('Search aborted');
    expect(worker.sent).toContain('stop');

    // Subsequent search succeeds cleanly
    worker.autoRespondGo = true;
    const nextResult = await client.analyzePosition({ fen: START_FEN, depth: 10, multiPv: 2 });
    expect(nextResult.bestMoveUci).toBe('e2e4');

    client.dispose();
  });

  it('configures Threads only in multi-thread mode and clamps UCI_Elo', async () => {
    const singleWorker = new MockStockfishWorker();
    const singleClient = new EngineClient(() => ({ worker: singleWorker, mode: 'single-thread' }));
    await singleClient.configure({
      threads: 4,
      hashMb: 128,
      multiPv: 3,
      limitStrength: true,
      elo: 3200,
    });

    expect(singleWorker.sent.some((c) => c.startsWith('setoption name Threads'))).toBe(false);
    expect(singleWorker.sent).toContain('setoption name Hash value 128');
    expect(singleWorker.sent).toContain('setoption name MultiPV value 3');
    expect(singleWorker.sent).toContain('setoption name UCI_LimitStrength value true');
    expect(singleWorker.sent).toContain('setoption name UCI_Elo value 2850');
    singleClient.dispose();

    const multiWorker = new MockStockfishWorker();
    const multiClient = new EngineClient(() => ({ worker: multiWorker, mode: 'multi-thread' }));
    await multiClient.configure({
      threads: 4,
      hashMb: 64,
      multiPv: 5,
      limitStrength: false,
    });
    expect(multiWorker.sent).toContain('setoption name Threads value 4');
    expect(multiWorker.sent).toContain('setoption name UCI_LimitStrength value false');
    multiClient.dispose();
  });

  it('finds bot move with UCI_LimitStrength and resets limitStrength on next analysis', async () => {
    const worker = new MockStockfishWorker();
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));

    const botMove = await client.findBotMove({ fen: START_FEN, elo: 1200, moveTimeMs: 400 });
    expect(botMove).toBe('e2e4');
    expect(worker.sent).toContain('setoption name UCI_LimitStrength value true');
    expect(worker.sent).toContain('setoption name UCI_Elo value 1200');
    expect(worker.sent).toContain('go movetime 400');

    worker.sent = [];
    await client.analyzePosition({ fen: START_FEN, depth: 10, multiPv: 2 });
    expect(worker.sent).toContain('setoption name UCI_LimitStrength value false');
    expect(worker.sent).toContain('setoption name MultiPV value 2');

    client.dispose();
  });

  it('rejects active search when worker crashes and allows re-initialization', async () => {
    let instanceCount = 0;
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      w.autoRespondGo = instanceCount > 0;
      instanceCount += 1;
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    await client.init();
    const pending = client.analyzePosition({ fen: START_FEN, depth: 14, multiPv: 1 });
    await workers[0].waitForCommand((c) => c === 'go depth 14');

    workers[0].triggerError(new Error('wasm crash'));
    await expect(pending).rejects.toThrow('Stockfish worker crashed');
    expect(workers[0].terminated).toBe(true);

    const recovered = await client.analyzePosition({ fen: START_FEN, depth: 10, multiPv: 2 });
    expect(recovered.bestMoveUci).toBe('e2e4');
    expect(workers).toHaveLength(2);

    client.dispose();
  });

  it('respawns a hung worker when stopCurrent times out', async () => {
    vi.useFakeTimers();
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      w.autoRespondGo = false;
      w.autoRespondStop = false;
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    await client.init();
    const searchPromise = client.analyzePosition({ fen: START_FEN, depth: 12, multiPv: 1 });
    const searchRejection = expect(searchPromise).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(0);
    const stopPromise = client.stopCurrent();

    // Advance past the 1500ms stop timeout so respawn triggers
    await vi.advanceTimersByTimeAsync(1600);
    await stopPromise;
    await searchRejection;

    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);

    client.dispose();
  });

  it('does not resurrect a worker if dispose() is called while stopCurrent() is awaiting bestmove', async () => {
    vi.useFakeTimers();
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      w.autoRespondGo = false;
      w.autoRespondStop = false;
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    await client.init();
    const searchPromise = client.analyzePosition({ fen: START_FEN, depth: 12, multiPv: 1 });
    const searchRejection = expect(searchPromise).rejects.toThrow('Search aborted');
    await workers[0].waitForCommand((c) => c === 'go depth 12');

    const stopPromise = client.stopCurrent();
    client.dispose();

    await vi.advanceTimersByTimeAsync(2000);
    await stopPromise;
    await searchRejection;

    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(true);
  });

  it('settles active search when worker.onerror fires during stopCurrent()', async () => {
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      w.autoRespondGo = workers.length > 0;
      w.autoRespondStop = false;
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    await client.init();
    const searchPromise = client.analyzePosition({ fen: START_FEN, depth: 14, multiPv: 1 });
    await workers[0].waitForCommand((c) => c === 'go depth 14');

    const stopPromise = client.stopCurrent();
    workers[0].triggerError(new Error('crash during stop'));

    await expect(searchPromise).rejects.toThrow('Search aborted');
    await stopPromise;

    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);

    const next = await client.analyzePosition({ fen: START_FEN, depth: 10, multiPv: 2 });
    expect(next.bestMoveUci).toBe('e2e4');

    client.dispose();
  });

  it('serializes overlapping analyzePosition/configure calls and coalesces concurrent stopCurrent()', async () => {
    const worker = new MockStockfishWorker();
    let goCount = 0;
    const origPost = worker.postMessage.bind(worker);
    worker.postMessage = (cmd: string) => {
      if (cmd.startsWith('go ')) {
        goCount += 1;
        if (goCount === 1) {
          // First search waits for `stop` instead of immediately returning `bestmove`
          worker.autoRespondGo = false;
        } else {
          worker.autoRespondGo = true;
        }
      }
      origPost(cmd);
    };

    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));
    await client.init();

    const fen2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const first = client.analyzePosition({ fen: START_FEN, depth: 14, multiPv: 1 });
    const second = client.analyzePosition({ fen: fen2, depth: 10, multiPv: 2 });

    await expect(first).rejects.toThrow('Search aborted');
    const secondEval = await second;
    expect(secondEval.fen).toBe(fen2);
    expect(secondEval.bestMoveUci).toBe('e2e4');

    // Concurrent stopCurrent() calls coalesce to a single `stop` command
    worker.sent = [];
    worker.autoRespondGo = false;
    const third = client.analyzePosition({ fen: START_FEN, depth: 14, multiPv: 2 });
    await worker.waitForCommand((c) => c === 'go depth 14');
    await Promise.all([client.stopCurrent(), client.stopCurrent()]);
    await expect(third).rejects.toThrow('Search aborted');
    expect(worker.sent.filter((c) => c === 'stop')).toHaveLength(1);

    client.dispose();
  });

  it('terminates hung worker when spawnAndHandshake() times out on uciok or readyok', async () => {
    vi.useFakeTimers();
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      if (workers.length < 2) {
        w.autoRespondUci = false;
      } else {
        w.autoRespondReady = false;
      }
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    const uciInit = client.init();
    const uciRejection = expect(uciInit).rejects.toThrow('Stockfish response timeout');
    await vi.advanceTimersByTimeAsync(40200);
    await uciRejection;
    expect(workers[0].terminated).toBe(true);
    expect(workers[1].terminated).toBe(true);

    const readyInit = client.init();
    const readyRejection = expect(readyInit).rejects.toThrow('Stockfish response timeout');
    await vi.advanceTimersByTimeAsync(20100);
    await readyRejection;
    expect(workers[2].terminated).toBe(true);

    client.dispose();
  });

  it('falls back to Lite Stockfish worker if full worker crashes during initialization', async () => {
    const preferLiteFlags: boolean[] = [];
    const client = new EngineClient((opts) => {
      const preferLite = opts?.preferLite ?? false;
      preferLiteFlags.push(preferLite);
      const w = new MockStockfishWorker();
      if (!preferLite) {
        queueMicrotask(() => w.onerror?.(new Error('404 or OOM')));
      }
      return { worker: w, mode: 'single-thread' };
    });

    const mode = await client.init();
    expect(mode).toBe('single-thread');
    expect(preferLiteFlags).toEqual([false, true]);
    client.dispose();
  });

  it('ignores stale onmessage and onerror events from previously terminated workers', async () => {
    vi.useFakeTimers();
    const workers: MockStockfishWorker[] = [];
    const client = new EngineClient(() => {
      const w = new MockStockfishWorker();
      if (workers.length === 0) {
        w.autoRespondGo = false;
        w.autoRespondStop = false;
      }
      workers.push(w);
      return { worker: w, mode: 'single-thread' };
    });

    await client.init();
    const stalled = client.analyzePosition({ fen: START_FEN, depth: 14, multiPv: 1 });
    const stalledRejection = expect(stalled).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(0);

    const stopPromise = client.stopCurrent();
    await vi.advanceTimersByTimeAsync(1600);
    await stopPromise;
    await stalledRejection;
    expect(workers).toHaveLength(2);

    // Start a fresh search on worker[1]
    workers[1].autoRespondGo = false;
    const freshSearch = client.analyzePosition({ fen: START_FEN, depth: 12, multiPv: 1 });
    await vi.advanceTimersByTimeAsync(0);

    // Stale events from worker[0] must be completely ignored
    workers[0].emit('bestmove a2a3');
    workers[0].triggerError(new Error('stale crash'));

    // Now finish on worker[1] -> resolves cleanly
    workers[1].emit('info depth 12 multipv 1 score cp 35 nodes 100 nps 1000 pv d2d4 d7d5');
    workers[1].emit('bestmove d2d4 ponder d7d5');
    const result = await freshSearch;
    expect(result.bestMoveUci).toBe('d2d4');

    client.dispose();
  });

  it('enables UCI_ShowWDL, sends move history when provided, and deduplicates MultiPV first moves by depth', async () => {
    const worker = new MockStockfishWorker();
    worker.autoRespondGo = false;
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));
    await client.init();

    expect(worker.sent).toContain('setoption name UCI_ShowWDL value true');

    const searchPromise = client.analyzePosition({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      startFen: START_FEN,
      moves: ['e2e4'],
      depth: 12,
      multiPv: 3,
    });
    await worker.waitForCommand((c) => c.startsWith('go '));
    expect(worker.sent).toContain(`position fen ${START_FEN} moves e2e4`);

    // Simulate mid-iteration MultiPV reordering where e7e5 appears at depth 11 (multipv 2) and depth 12 (multipv 1)
    worker.emit('info depth 11 multipv 2 score cp -20 nodes 500 nps 1000 pv e7e5 g1f3');
    worker.emit('info depth 12 multipv 1 score cp -30 nodes 900 nps 1000 pv e7e5 g1f3');
    worker.emit('info depth 11 multipv 3 score cp -10 nodes 500 nps 1000 pv c7c5 g1f3');
    worker.emit('bestmove e7e5');

    const res = await searchPromise;
    expect(res.lines.map((l) => l.uciMoves[0])).toEqual(['e7e5', 'c7c5']);
    expect(res.lines[0].depth).toBe(12);
    expect(res.lines[0].score).toBe(30);

    client.dispose();
  });
});
