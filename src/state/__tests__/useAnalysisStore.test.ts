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
    async ({
      fen,
      depth,
      multiPv,
    }: {
      fen: string;
      depth: number;
      multiPv?: number;
      signal?: AbortSignal;
    }) => makeMockEval(fen, depth, multiPv ?? 5)
  );
  const findBotMove = vi.fn(
    async (_params: { fen: string; elo: number; signal?: AbortSignal }) => 'c7c5'
  );
  return {
    init: vi.fn().mockResolvedValue('single-thread'),
    getThreadMode: vi.fn().mockReturnValue('single-thread'),
    configure: vi.fn().mockResolvedValue(undefined),
    analyzePosition,
    findBotMove,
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

    // Follow-up exploration move after solving succeeds and clears retryState
    expect(store.getState().playBoardMove('g1', 'f3')).toBe(true);
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('Nf3');
    expect(store.getState().retryState.active).toBe(false);

    store.getState().clearRetry();
    expect(store.getState().retryState.active).toBe(false);
  });

  it('aborts live analysis in setMode("play") and clears hoveredPvFirstUci on loadTree/startRetryMistake', async () => {
    let liveAborted = false;
    const analyzePosition = vi.fn(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<EngineEvaluation>((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => {
              liveAborted = true;
              reject(new Error('Search aborted'));
            },
            { once: true }
          );
        })
    );
    const engine = createMockEngine({ analyzePosition });
    const store = createAnalysisStore({ engine: engine as never });
    vi.spyOn(evalCacheAdapter, 'get').mockResolvedValue(null);

    const tree = createTreeFromPgn('1. e4 e5');
    store.getState().loadTree(tree, 'pgn');
    await flushMicrotasks();

    store.getState().setMode('play');
    expect(liveAborted).toBe(true);

    store.getState().setHoveredPvFirstUci('e2e4');
    expect(store.getState().hoveredPvFirstUci).toBe('e2e4');
    store.getState().loadTree(createTreeFromPgn('1. d4 d5'), 'pgn');
    expect(store.getState().hoveredPvFirstUci).toBeNull();

    const firstMoveId = store.getState().tree.nodes[store.getState().tree.rootId].childrenIds[0];
    store.getState().setHoveredPvFirstUci('d2d4');
    store.getState().startRetryMistake(firstMoveId);
    expect(store.getState().hoveredPvFirstUci).toBeNull();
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

  it('retains currentNodeId when deleting a non-focused sideline and preserves createdAt across saves', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    const savedRecords: Array<{ id: string; createdAt: number; updatedAt: number }> = [];
    vi.spyOn(gameStorage, 'save').mockImplementation(async (rec) => {
      savedRecords.push({ id: rec.id, createdAt: rec.createdAt, updatedAt: rec.updatedAt });
    });
    vi.spyOn(gameStorage, 'list').mockImplementation(async () => {
      const last = savedRecords[savedRecords.length - 1];
      if (!last) return [];
      return [
        {
          id: last.id,
          createdAt: last.createdAt,
          updatedAt: last.updatedAt,
          source: 'pgn',
          white: 'White',
          black: 'Black',
          result: '*',
          opening: '',
          tree: store.getState().tree,
        },
      ];
    });

    const tree = createTreeFromPgn('1. e4 e5');
    store.getState().loadTree(tree, 'pgn', undefined, 'game_persist_test');
    await flushMicrotasks();
    expect(savedRecords).toHaveLength(1);
    const firstCreatedAt = savedRecords[0].createdAt;

    // Step to 1. e4, branch 1...c5, then return focus to 1...e5
    store.getState().stepMove(1);
    const afterE4Id = store.getState().currentNodeId;
    store.getState().playBoardMove('c7', 'c5');
    const c5Id = store.getState().currentNodeId;
    store.getState().cycleVariation(-1);
    const e5Id = store.getState().currentNodeId;
    expect(store.getState().tree.nodes[e5Id].san).toBe('e5');

    // Delete the non-focused 1...c5 sideline -> focus must stay on 1...e5
    store.getState().deleteNodeVariation(c5Id);
    await flushMicrotasks();
    expect(store.getState().tree.nodes[c5Id]).toBeUndefined();
    expect(store.getState().currentNodeId).toBe(e5Id);
    expect(store.getState().tree.nodes[afterE4Id].childrenIds).toEqual([e5Id]);

    // Subsequent save must preserve original createdAt
    expect(savedRecords).toHaveLength(2);
    expect(savedRecords[1].createdAt).toBe(firstCreatedAt);
  });

  it('diffs updateEngineSettings cleanly, skips configure for cosmetic patches, and handles configure errors', async () => {
    vi.spyOn(settingsStorage, 'save').mockResolvedValue(undefined);
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    // Cosmetic / audio / reviewDepth changes must neither configure engine nor trigger live search
    await store.getState().updateEngineSettings({
      soundEnabled: false,
      boardTheme: 'walnut',
      showArrows: false,
      visibleArrowCount: 2,
      reviewDepth: 20,
    });
    await flushMicrotasks();
    expect(engine.configure).not.toHaveBeenCalled();
    expect(engine.analyzePosition).not.toHaveBeenCalled();

    // Depth change triggers live analysis without calling engine.configure
    await store.getState().updateEngineSettings({ depth: 20 });
    await flushMicrotasks();
    expect(engine.configure).not.toHaveBeenCalled();
    expect(engine.analyzePosition).toHaveBeenCalledTimes(1);

    // multiPv change calls engine.configure and triggers live analysis
    await store.getState().updateEngineSettings({ multiPv: 3 });
    await flushMicrotasks();
    expect(engine.configure).toHaveBeenCalledWith({
      threads: DEFAULT_ENGINE_SETTINGS.threads,
      hashMb: DEFAULT_ENGINE_SETTINGS.hashMb,
      multiPv: 3,
    });
    expect(engine.analyzePosition).toHaveBeenCalledTimes(2);

    // configure failure sets engineStatus: 'error' and lastError without running live analysis
    engine.configure.mockRejectedValueOnce(new Error('Configure failed'));
    await store.getState().updateEngineSettings({ hashMb: 128 });
    expect(store.getState().engineStatus).toBe('error');
    expect(store.getState().lastError).toBe('Configure failed');
    expect(engine.analyzePosition).toHaveBeenCalledTimes(2);
  });

  it('handles cancelReview status/live-analysis restoration, runReview clearing active bot, cache hits, and setMode leaving play', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    // 1. triggerLiveAnalysis cache hit skips engine.analyzePosition
    const rootFen = store.getState().tree.nodes[store.getState().currentNodeId].fen;
    const cachedEval = makeMockEval(rootFen, DEFAULT_ENGINE_SETTINGS.depth, DEFAULT_ENGINE_SETTINGS.multiPv);
    const cacheGetSpy = vi.spyOn(evalCacheAdapter, 'get').mockResolvedValue(cachedEval);

    store.getState().goToNode(store.getState().tree.rootId);
    await flushMicrotasks();
    expect(cacheGetSpy).toHaveBeenCalled();
    expect(store.getState().liveEval).toEqual(cachedEval);
    expect(store.getState().engineStatus).toBe('ready');
    expect(engine.analyzePosition).not.toHaveBeenCalled();

    // 2. cancelReview restores engineStatus and resumes live analysis when engineEnabled is true
    cacheGetSpy.mockResolvedValue(null);
    let rejectReviewSearch!: (err: Error) => void;
    engine.analyzePosition.mockImplementationOnce(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<EngineEvaluation>((_, reject) => {
          rejectReviewSearch = reject;
          signal?.addEventListener('abort', () => reject(new Error('Search aborted')), {
            once: true,
          });
        })
    );

    const reviewPromise = store.getState().runReview();
    await flushMicrotasks();
    store.getState().cancelReview();
    rejectReviewSearch(new Error('Search aborted'));
    await reviewPromise;
    await flushMicrotasks();

    // Live analysis resumed after cancelReview
    expect(engine.analyzePosition).toHaveBeenCalledTimes(2);
    expect(store.getState().engineStatus).toBe('ready');

    // cancelReview with engineEnabled = false restores engineStatus to 'ready' without calling analyzePosition
    store.getState().toggleEngine();
    expect(store.getState().engineEnabled).toBe(false);
    engine.analyzePosition.mockImplementationOnce(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<EngineEvaluation>((_, reject) => {
          rejectReviewSearch = reject;
          signal?.addEventListener('abort', () => reject(new Error('Search aborted')), {
            once: true,
          });
        })
    );
    const disabledReviewPromise = store.getState().runReview();
    await flushMicrotasks();
    store.getState().cancelReview();
    rejectReviewSearch(new Error('Search aborted'));
    await disabledReviewPromise;
    expect(store.getState().engineStatus).toBe('ready');
    expect(engine.analyzePosition).toHaveBeenCalledTimes(3);

    // 3. setMode leaving 'play' aborts bot and triggers live analysis when engineEnabled
    store.getState().toggleEngine();
    await flushMicrotasks();
    store.getState().loadTree(createTreeFromFen(), 'setup');
    await flushMicrotasks();
    const callsBeforePlay = engine.analyzePosition.mock.calls.length;

    await store.getState().startBotGame('w', 1500);
    expect(store.getState().botState.active).toBe(true);

    store.getState().setMode('analysis');
    await flushMicrotasks();
    expect(store.getState().mode).toBe('analysis');
    expect(store.getState().botState.active).toBe(false);
    expect(store.getState().botState.thinking).toBe(false);
    expect(engine.analyzePosition.mock.calls.length).toBeGreaterThan(callsBeforePlay);

    // 4. runReview while Play mode is active aborts in-flight bot and clears botState
    let rejectBot!: (err: Error) => void;
    engine.findBotMove.mockImplementationOnce(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise<string>((_, reject) => {
          rejectBot = reject;
          signal?.addEventListener('abort', () => reject(new Error('Search aborted')), {
            once: true,
          });
        })
    );
    store.getState().loadTree(createTreeFromFen(), 'setup');
    const botStartPromise = store.getState().startBotGame('b', 1600);
    expect(store.getState().botState.active).toBe(true);
    expect(store.getState().botState.thinking).toBe(true);

    const reviewFromPlayPromise = store.getState().runReview();
    expect(store.getState().botState.active).toBe(false);
    expect(store.getState().botState.thinking).toBe(false);
    rejectBot(new Error('Search aborted'));
    await botStartPromise;
    await reviewFromPlayPromise;
    expect(store.getState().mode).toBe('review');
  });

  it('prevents stale aborted bot or review runs from clobbering a newer active run', async () => {
    let rejectFirstBot!: (err: Error) => void;
    let resolveSecondBot!: (move: string) => void;
    const findBotMove = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((_, reject) => {
            rejectFirstBot = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveSecondBot = resolve;
          })
      );

    const engine = createMockEngine({ findBotMove });
    const store = createAnalysisStore({ engine: engine as never });
    store.getState().loadTree(createTreeFromFen(), 'setup');

    // Start first bot move (hangs), then immediately start second bot game
    const firstBotPromise = store.getState().startBotGame('b', 1200);
    expect(store.getState().botState.thinking).toBe(true);

    const secondBotPromise = store.getState().startBotGame('b', 1800);
    expect(store.getState().botState.thinking).toBe(true);

    // Stale first bot rejects after second bot started -> must NOT clear thinking=true
    rejectFirstBot(new Error('Search aborted'));
    await firstBotPromise;
    expect(store.getState().botState.thinking).toBe(true);

    // Second bot resolves normally
    resolveSecondBot('e2e4');
    await secondBotPromise;
    expect(store.getState().botState.thinking).toBe(false);
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('e4');

    // Now test stale review rejection after cancel + restart
    let rejectFirstReview!: (err: Error) => void;
    let resolveSecondReview!: (ev: EngineEvaluation) => void;
    engine.analyzePosition
      .mockImplementationOnce(
        () =>
          new Promise<EngineEvaluation>((_, reject) => {
            rejectFirstReview = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<EngineEvaluation>((resolve) => {
            resolveSecondReview = resolve;
          })
      );

    store.getState().loadTree(createTreeFromPgn('1. e4'), 'pgn');
    const firstReview = store.getState().runReview();
    await flushMicrotasks();
    store.getState().cancelReview();

    const secondReview = store.getState().runReview();
    await flushMicrotasks();
    expect(store.getState().reviewProgress.running).toBe(true);

    // First review finally rejects -> must NOT clobber secondReview's running=true
    rejectFirstReview(new Error('Search aborted'));
    await firstReview;
    expect(store.getState().reviewProgress.running).toBe(true);

    const rootFen = store.getState().tree.nodes[store.getState().tree.rootId].fen;
    resolveSecondReview(makeMockEval(rootFen, 16, 2));
    await secondReview;
    expect(store.getState().reviewProgress.running).toBe(false);
  });

  it('supports move annotations, explicit save, batch save, and collection management', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });
    vi.spyOn(gameStorage, 'save').mockResolvedValue(undefined);
    vi.spyOn(gameStorage, 'list').mockResolvedValue([]);

    store.getState().loadTree(createTreeFromPgn('1. e4 e5'), 'pgn', undefined, 'g_annot');
    store.getState().stepMove(1);
    const e4Id = store.getState().currentNodeId;

    store.getState().setMoveComment(e4Id, 'Best by test');
    store.getState().setMoveNag(e4Id, '!');
    expect(store.getState().hasUnsavedChanges).toBe(true);
    expect(store.getState().tree.nodes[e4Id].comment).toBe('Best by test');
    expect(store.getState().tree.nodes[e4Id].nag).toBe('!');

    const col = await store.getState().createCollection('Tournament Prep');
    expect(col).not.toBeNull();
    expect(store.getState().collections).toHaveLength(1);

    await store.getState().saveCurrentGame(col!.id);
    expect(store.getState().hasUnsavedChanges).toBe(false);
    expect(store.getState().currentCollectionId).toBe(col!.id);

    await store.getState().saveGamesBatch(
      [
        { tree: createTreeFromPgn('1. d4 d5'), source: 'pgn' },
        { tree: createTreeFromPgn('1. c4 e5'), source: 'pgn' },
      ],
      col!.id
    );
    expect(store.getState().savedGames.length).toBeGreaterThanOrEqual(2);

    await store.getState().deleteCollection(col!.id);
    expect(store.getState().collections).toHaveLength(0);
    expect(store.getState().currentCollectionId).toBeUndefined();
  });

  it('resets board to starting position via resetBoard and startBotGame default', async () => {
    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    // Load a non-root game and advance into it
    store.getState().loadTree(createTreeFromPgn('1. e4 e5 2. Nf3'), 'pgn');
    store.getState().jumpEnd();
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('Nf3');

    // startBotGame defaults to resetting board to standard starting position and clearing evals
    await store.getState().startBotGame('w', 1400);
    expect(store.getState().mode).toBe('play');
    expect(store.getState().currentNodeId).toBe(store.getState().tree.rootId);
    expect(store.getState().tree.nodes[store.getState().tree.rootId].childrenIds).toEqual([]);
    expect(store.getState().liveEval).toBeNull();

    // Play a move then resetBoard
    store.getState().playBoardMove('e2', 'e4');
    expect(store.getState().tree.nodes[store.getState().currentNodeId].san).toBe('e4');
    store.getState().resetBoard();
    expect(store.getState().currentNodeId).toBe(store.getState().tree.rootId);
    expect(store.getState().tree.nodes[store.getState().tree.rootId].childrenIds).toEqual([]);
  });

  it('resets board on setMode("play") and adapts bot Elo on win/loss with persistence', async () => {
    const saveSettingsSpy = vi.spyOn(settingsStorage, 'save').mockResolvedValue(undefined);
    vi.spyOn(gameStorage, 'save').mockResolvedValue(undefined);
    vi.spyOn(gameStorage, 'list').mockResolvedValue([]);

    const engine = createMockEngine();
    const store = createAnalysisStore({ engine: engine as never });

    // Load a game and step into it, then switch to 'play' mode -> resets to starting position
    store.getState().loadTree(createTreeFromPgn('1. e4 e5'), 'pgn');
    store.getState().jumpEnd();
    store.getState().setMode('play');
    expect(store.getState().currentNodeId).toBe(store.getState().tree.rootId);
    expect(store.getState().tree.nodes[store.getState().tree.rootId].childrenIds).toEqual([]);

    // Start Adaptive Bot from Fool's Mate-1 position where White plays Qh5# (human wins)
    const preMateTree = createTreeFromPgn('1. f3 e5 2. g4');
    store.getState().loadTree(preMateTree, 'pgn');
    store.getState().jumpEnd();
    await store.getState().startBotGame('b', 1200, { fromCurrentPosition: true, isAdaptive: true });
    expect(store.getState().botState.elo).toBe(1200);

    // Human plays 2...Qh4# -> checkmate win -> Adaptive Elo increases 1200 -> 1250
    expect(store.getState().playBoardMove('d8', 'h4')).toBe(true);
    await flushMicrotasks();
    expect(store.getState().engineSettings.adaptiveBotElo).toBe(1250);
    expect(store.getState().engineSettings.adaptiveBotRecord).toEqual({
      wins: 1,
      losses: 0,
      draws: 0,
    });
    expect(store.getState().botState.lastResultMessage).toContain('1200 → 1250');
    expect(saveSettingsSpy).toHaveBeenCalled();

    // Start Adaptive Bot as White from Fool's Mate-1 where bot plays Qh4# (human loses)
    engine.findBotMove.mockResolvedValueOnce('d8h4');
    store.getState().loadTree(createTreeFromPgn('1. f3 e5 2. g4'), 'pgn');
    store.getState().jumpEnd();
    await store.getState().startBotGame('w', 1250, { fromCurrentPosition: true, isAdaptive: true });
    await flushMicrotasks();
    expect(store.getState().engineSettings.adaptiveBotElo).toBe(1200);
    expect(store.getState().engineSettings.adaptiveBotRecord).toEqual({
      wins: 1,
      losses: 1,
      draws: 0,
    });
    expect(store.getState().botState.lastResultMessage).toContain('1250 → 1200');
  });

  it('persists bot games to savedGames history when moves are played or mode/game stops', async () => {
    const saved: Parameters<typeof gameStorage.save>[0][] = [];
    vi.spyOn(gameStorage, 'save').mockImplementation(async (rec) => {
      const idx = saved.findIndex((r) => r.id === rec.id);
      if (idx >= 0) saved[idx] = rec;
      else saved.unshift(rec);
    });
    vi.spyOn(gameStorage, 'list').mockImplementation(async () => saved);

    const engine = createMockEngine();
    engine.findBotMove.mockResolvedValueOnce('e7e5');
    const store = createAnalysisStore({ engine: engine as never });

    await store.getState().startBotGame('w', 1350);
    expect(store.getState().playBoardMove('e2', 'e4')).toBe(true);
    await flushMicrotasks();

    const botGameId = store.getState().gameId;
    expect(store.getState().savedGames.some((g) => g.id === botGameId)).toBe(true);
    const savedRecord = store.getState().savedGames.find((g) => g.id === botGameId);
    expect(savedRecord?.black).toContain('Stockfish (1350)');
    expect(savedRecord?.tree.nodes[savedRecord.tree.rootId].childrenIds.length).toBeGreaterThan(0);

    // Stopping bot game or switching to review keeps the bot game persisted
    store.getState().stopBotGame();
    store.getState().setMode('review');
    await flushMicrotasks();
    expect(store.getState().savedGames.some((g) => g.id === botGameId)).toBe(true);
  });
});
