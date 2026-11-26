import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../core/chess/pgnImport';
import { createTreeFromFen } from '../../core/chess/variationTree';
import { DEFAULT_ENGINE_SETTINGS, type EngineEvaluation } from '../../core/engine/types';
import { evalCacheAdapter, gameStorage, settingsStorage } from '../../services/storage';
import { createAnalysisStore } from '../useAnalysisStore';

function makeMockEval(
  fen: string,
  depth: number,
  multiPv = 5,
  overrides: Partial<EngineEvaluation> = {}
): EngineEvaluation {
  return {
    fen,
    targetDepth: depth,
    currentDepth: depth,
    multiPv,
    lines: [
      {
        multipv: 1,
        depth,
        scoreType: 'cp',
        score: 30,
        winPct: 53,
        nodes: 500,
        nps: 10000,
        uciMoves: ['e2e4'],
        sanMoves: ['e4'],
      },
    ],
    bestMoveUci: 'e2e4',
    ponderUci: null,
    isComplete: true,
    timestamp: Date.now(),
    ...overrides,
  };
}

function createMockEngine(overrides: Record<string, unknown> = {}) {
  const analyzePosition = vi.fn(
    async ({ fen, depth, multiPv }: { fen: string; depth: number; multiPv?: number }) =>
      makeMockEval(fen, depth, multiPv ?? 5)
  );
  return {
    init: vi.fn().mockResolvedValue('single-thread'),
    getThreadMode: vi.fn().mockReturnValue('single-thread'),
    configure: vi.fn().mockResolvedValue(undefined),
    analyzePosition,
    findBotMove: vi.fn().mockResolvedValue('c7c5'),
    stopCurrent: vi.fn().mockResolvedValue(undefined),
    dispose: vi.fn(),
    ...overrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('useAnalysisStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads a PGN, navigates moves, branches a variation, and plays bot moves', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    const tree = createTreeFromPgn('1. e4 e5 2. Nf3');
    store.getState().loadTree(tree, 'pgn');
    expect(store.getState().currentNodeId).toBe(tree.rootId);
    expect(store.getState().source).toBe('pgn');

    store.getState().stepMove(1);
    const afterE4Id = store.getState().currentNodeId;
    expect(store.getState().tree.nodes[afterE4Id].san).toBe('e4');

    // Play sideline 1...c5
    const moved = store.getState().playBoardMove('c7', 'c5');
    expect(moved).toBe(true);
    const c5Id = store.getState().currentNodeId;
    const c5Node = store.getState().tree.nodes[c5Id];
    expect(c5Node.san).toBe('c5');
    expect(c5Node.parentId).toBe(afterE4Id);

    // Cycle between main line (1...e5) and sideline (1...c5)
    store.getState().cycleVariation(-1);
    const e5Id = store.getState().currentNodeId;
    expect(store.getState().tree.nodes[e5Id].san).toBe('e5');
    store.getState().cycleVariation(1);
    expect(store.getState().currentNodeId).toBe(c5Id);

    // Promote sideline and jump to end / start
    store.getState().promoteNodeVariation(c5Id);
    store.getState().jumpStart();
    expect(store.getState().currentNodeId).toBe(tree.rootId);
    store.getState().jumpEnd();
    expect(store.getState().currentNodeId).toBe(c5Id);

    // Delete sideline falls back to parent (e4)
    store.getState().deleteNodeVariation(c5Id);
    expect(store.getState().tree.nodes[c5Id]).toBeUndefined();
    expect(store.getState().currentNodeId).toBe(afterE4Id);

    // Play PV line moves
    store.getState().playPvLineMoves(['e7e5', 'g1f3', 'b8c6']);
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('Nc6');
  });

  it('coordinates bot play for human as White and Black, and stops cleanly', async () => {
    const findBotMove = vi
      .fn()
      .mockResolvedValueOnce('e7e5')
      .mockResolvedValueOnce('e2e4');
    const engine = createMockEngine({ findBotMove });
    const store = createAnalysisStore({ engine: engine as never });

    const freshTree = createTreeFromFen();
    store.getState().loadTree(freshTree, 'setup');

    // Start bot game with human as White
    await store.getState().startBotGame('w', 1600);
    expect(store.getState().mode).toBe('play');
    expect(store.getState().boardOrientation).toBe('white');
    expect(store.getState().botState.active).toBe(true);
    expect(findBotMove).not.toHaveBeenCalled();

    // Human plays 1. e4 -> bot plays 1...e5
    const humanMoved = store.getState().playBoardMove('e2', 'e4');
    expect(humanMoved).toBe(true);
    await flushMicrotasks();

    expect(findBotMove).toHaveBeenCalledTimes(1);
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('e5');
    expect(store.getState().botState.thinking).toBe(false);

    // Start bot game with human as Black from root -> bot plays White immediately
    store.getState().jumpStart();
    await store.getState().startBotGame('b', 1400);
    expect(store.getState().boardOrientation).toBe('black');
    expect(findBotMove).toHaveBeenCalledTimes(2);
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('e4');

    // Stop bot game
    store.getState().stopBotGame();
    expect(store.getState().botState.active).toBe(false);
    expect(store.getState().botState.thinking).toBe(false);
  });

  it('rejects human moves on bot turn during active bot game', async () => {
    let resolveBot!: (val: string) => void;
    const findBotMove = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveBot = resolve;
        })
    );
    const engine = createMockEngine({ findBotMove });
    const store = createAnalysisStore({ engine: engine as never });
    store.getState().loadTree(createTreeFromFen(), 'setup');

    const startPromise = store.getState().startBotGame('b', 1500);
    // White to move, human is Black -> moving should be rejected
    expect(store.getState().playBoardMove('e2', 'e4')).toBe(false);
    resolveBot('d2d4');
    await startPromise;
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('d4');
  });

  it('runs game review, annotates move nodes, supports retry mistake, and handles cancellation', async () => {
    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) => {
      // Make root best move e2e4 (+40 cp), after 1. e4 best move e7e5 (+30 cp), after 1...a6 (+220 cp blunder for Black)
      if (fen.includes(' b ')) {
        return makeMockEval(fen, depth, 2, {
          bestMoveUci: 'e7e5',
          lines: [
            {
              multipv: 1,
              depth,
              scoreType: 'cp',
              score: 30,
              winPct: 53,
              nodes: 100,
              nps: 1000,
              uciMoves: ['e7e5'],
              sanMoves: ['e5'],
            },
            {
              multipv: 2,
              depth,
              scoreType: 'cp',
              score: 50,
              winPct: 55,
              nodes: 100,
              nps: 1000,
              uciMoves: ['c7c5'],
              sanMoves: ['c5'],
            },
          ],
        });
      }
      if (fen.startsWith('rnbqkbnr/1ppppppp/p7/8/4P3/8/PPPP1PPP/RNBQKBNR')) {
        return makeMockEval(fen, depth, 2, {
          bestMoveUci: 'd2d4',
          lines: [
            {
              multipv: 1,
              depth,
              scoreType: 'cp',
              score: 260,
              winPct: 76,
              nodes: 100,
              nps: 1000,
              uciMoves: ['d2d4'],
              sanMoves: ['d4'],
            },
          ],
        });
      }
      return makeMockEval(fen, depth, 2);
    });

    const engine = createMockEngine({ analyzePosition });
    const store = createAnalysisStore({ engine: engine as never });
    const tree = createTreeFromPgn('1. e4 a6');
    store.getState().loadTree(tree, 'pgn');

    await store.getState().runReview();

    const summary = store.getState().reviewSummary;
    expect(summary).not.toBeNull();
    expect(summary?.moves).toHaveLength(2);
    expect(store.getState().mode).toBe('review');
    expect(store.getState().reviewProgress.running).toBe(false);

    const a6Review = summary!.moves[1];
    expect(a6Review.san).toBe('a6');
    expect(store.getState().tree.nodes[a6Review.nodeId].classification).toBe(
      a6Review.classification
    );

    // Retry mistake on 1...a6 (best move is e7e5)
    store.getState().startRetryMistake(a6Review.nodeId);
    expect(store.getState().retryState.active).toBe(true);
    expect(store.getState().retryState.status).toBe('prompt');

    // Wrong move 1...h6
    expect(store.getState().playBoardMove('h7', 'h6')).toBe(false);
    expect(store.getState().retryState.status).toBe('wrong');

    // Correct move 1...e5
    expect(store.getState().playBoardMove('e7', 'e5')).toBe(true);
    expect(store.getState().retryState.status).toBe('solved');

    store.getState().clearRetry();
    expect(store.getState().retryState.active).toBe(false);
  });

  it('cancels an in-progress review cleanly without setting lastError', async () => {
    let rejectSearch!: (err: Error) => void;
    const analyzePosition = vi.fn(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<EngineEvaluation>((_, reject) => {
          rejectSearch = reject;
          signal?.addEventListener('abort', () => reject(new Error('Search aborted')), {
            once: true,
          });
        })
    );

    const engine = createMockEngine({ analyzePosition });
    const store = createAnalysisStore({ engine: engine as never });
    const reviewPromise = store.getState().runReview();
    await flushMicrotasks();

    expect(store.getState().reviewProgress.running).toBe(true);
    store.getState().cancelReview();
    rejectSearch(new Error('Search aborted'));
    await reviewPromise;

    expect(store.getState().reviewProgress.running).toBe(false);
    expect(store.getState().lastError).toBeNull();
  });

  it('initializes settings/engine, handles engine errors, updates settings, and runs threat analysis', async () => {
    const customSettings = {
      ...DEFAULT_ENGINE_SETTINGS,
      depth: 14,
      multiPv: 3,
      showThreat: true,
    };
    vi.spyOn(settingsStorage, 'load').mockResolvedValue(customSettings);
    const saveSettingsSpy = vi.spyOn(settingsStorage, 'save').mockResolvedValue(undefined);
    vi.spyOn(gameStorage, 'list').mockResolvedValue([]);
    vi.spyOn(evalCacheAdapter, 'get').mockResolvedValue(null);
    vi.spyOn(evalCacheAdapter, 'set').mockResolvedValue(undefined);

    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    await store.getState().initializeApp();
    await flushMicrotasks();

    expect(store.getState().engineStatus).toBe('ready');
    expect(store.getState().engineSettings.depth).toBe(14);
    expect(engine.configure).toHaveBeenCalledWith({
      threads: customSettings.threads,
      hashMb: customSettings.hashMb,
      multiPv: 3,
    });
    // Live eval + threat eval both ran in analysis mode
    expect(engine.analyzePosition).toHaveBeenCalledTimes(2);
    expect(store.getState().liveEval).not.toBeNull();
    expect(store.getState().threatEval).not.toBeNull();

    // Update settings
    await store.getState().updateEngineSettings({ depth: 16, showThreat: false });
    expect(saveSettingsSpy).toHaveBeenCalled();
    expect(store.getState().engineSettings.depth).toBe(16);

    // Toggle engine off and on
    store.getState().toggleEngine();
    expect(store.getState().engineEnabled).toBe(false);
    store.getState().toggleEngine();
    expect(store.getState().engineEnabled).toBe(true);

    // Engine init failure sets error status
    const failingEngine = createMockEngine({
      init: vi.fn().mockRejectedValue(new Error('WASM load failed')),
    });
    const failingStore = createAnalysisStore({ engine: failingEngine as never });
    await failingStore.getState().initializeApp();
    expect(failingStore.getState().engineStatus).toBe('error');
    expect(failingStore.getState().lastError).toBe('WASM load failed');
    failingStore.getState().clearError();
    expect(failingStore.getState().lastError).toBeNull();
  });

  it('supports UI toggles and saved game management', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    expect(store.getState().boardOrientation).toBe('white');
    store.getState().flipBoard();
    expect(store.getState().boardOrientation).toBe('black');

    store.getState().setHoveredPvFirstUci('e2e4');
    expect(store.getState().hoveredPvFirstUci).toBe('e2e4');

    store.getState().setShowBestPreview(true);
    expect(store.getState().showBestPreview).toBe(true);

    store.getState().toggleAutoPlay();
    expect(store.getState().autoPlaying).toBe(true);

    const savedTree = createTreeFromPgn('1. d4 d5');
    const savedRecord = {
      id: 'saved_1',
      createdAt: 100,
      updatedAt: 200,
      source: 'pgn' as const,
      white: 'White',
      black: 'Black',
      result: '*',
      opening: 'Queen Pawn',
      tree: savedTree,
    };

    const listSpy = vi.spyOn(gameStorage, 'list').mockResolvedValue([savedRecord]);
    const removeSpy = vi.spyOn(gameStorage, 'remove').mockResolvedValue(undefined);
    vi.spyOn(gameStorage, 'save').mockResolvedValue(undefined);

    await store.getState().refreshSavedGames();
    expect(store.getState().savedGames).toEqual([savedRecord]);

    store.getState().loadSavedGame(savedRecord);
    expect(store.getState().gameId).toBe('saved_1');
    expect(store.getState().tree.rootId).toBe(savedTree.rootId);

    listSpy.mockResolvedValue([]);
    await store.getState().deleteSavedGame('saved_1');
    expect(removeSpy).toHaveBeenCalledWith('saved_1');
    expect(store.getState().savedGames).toEqual([]);
  });
});
