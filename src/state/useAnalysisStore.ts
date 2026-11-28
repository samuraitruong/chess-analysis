import { Chess } from 'chess.js';
import { create } from 'zustand';
import { createTreeFromPgn } from '../core/chess/pgnImport';
import type { VariationTree } from '../core/chess/types';
import {
  appendOrFocusMove,
  createTreeFromFen,
  deleteVariation,
  getMainLineIds,
  promoteVariation,
  setNodeComment,
  setNodeNag,
  STANDARD_FEN,
} from '../core/chess/variationTree';
import { ADAPTIVE_ELO_STEP, clampBotElo } from '../core/engine/botPresets';
import { EngineClient } from '../core/engine/engineClient';
import {
  DEFAULT_ENGINE_SETTINGS,
  type EngineEvaluation,
  type EngineSettings,
  type EngineStatus,
  type EngineThreadMode,
} from '../core/engine/types';
import { runGameReview } from '../core/review/runGameReview';
import type { GameReviewSummary } from '../core/review/types';
import { SAMPLE_GAMES } from '../services/sampleGames';
import { playChessSound } from '../services/sound';
import {
  collectionStorage,
  evalCacheAdapter,
  gameStorage,
  settingsStorage,
  type GameCollection,
  type SavedGameRecord,
} from '../services/storage';

export type AnalysisMode = 'review' | 'analysis' | 'play';

export interface RetryState {
  active: boolean;
  targetNodeId: string | null;
  status: 'prompt' | 'wrong' | 'solved';
  message: string;
}

export interface AnalysisStoreState {
  gameId: string;
  source: SavedGameRecord['source'];
  tree: VariationTree;
  currentNodeId: string;
  mode: AnalysisMode;
  boardOrientation: 'white' | 'black';
  engineEnabled: boolean;
  engineStatus: EngineStatus;
  threadMode: EngineThreadMode;
  engineSettings: EngineSettings;
  liveEval: EngineEvaluation | null;
  threatEval: EngineEvaluation | null;
  hoveredPvFirstUci: string | null;
  showBestPreview: boolean;
  reviewSummary: GameReviewSummary | null;
  reviewProgress: { running: boolean; completed: number; total: number };
  retryState: RetryState;
  botState: {
    active: boolean;
    humanSide: 'w' | 'b';
    elo: number;
    thinking: boolean;
    isAdaptive: boolean;
    moveTimeMs: number;
    lastResultMessage: string | null;
  };
  autoPlaying: boolean;
  autoPlayQueue: string[];
  savedGames: SavedGameRecord[];
  collections: GameCollection[];
  currentCollectionId?: string;
  hasUnsavedChanges: boolean;
  lastSavedAt: number | null;
  lastError: string | null;

  initializeApp: () => Promise<void>;
  loadTree: (
    tree: VariationTree,
    source: SavedGameRecord['source'],
    existingReview?: GameReviewSummary,
    existingId?: string,
    collectionId?: string
  ) => void;
  setMode: (mode: AnalysisMode) => void;
  flipBoard: () => void;
  goToNode: (nodeId: string) => void;
  stepMove: (delta: -1 | 1) => void;
  jumpStart: () => void;
  jumpEnd: () => void;
  cycleVariation: (delta: -1 | 1) => void;
  playBoardMove: (from: string, to: string, promotion?: string) => boolean;
  playPvLineMoves: (uciMoves: string[]) => void;
  playBestLineFromNode: (
    nodeId: string,
    uciMoves: string[],
    count?: number,
    autoPlay?: boolean
  ) => void;
  playReplyLineFromNode: (nodeId: string, uciMoves: string[], count?: number) => void;
  setMoveComment: (nodeId: string, comment: string) => void;
  setMoveNag: (nodeId: string, nag?: string) => void;
  promoteNodeVariation: (nodeId: string) => void;
  deleteNodeVariation: (nodeId: string) => void;
  toggleEngine: () => void;
  updateEngineSettings: (patch: Partial<EngineSettings>) => Promise<void>;
  setHoveredPvFirstUci: (uci: string | null) => void;
  setShowBestPreview: (show: boolean) => void;
  runReview: () => Promise<void>;
  cancelReview: () => void;
  startRetryMistake: (nodeId: string) => void;
  clearRetry: () => void;
  resetBoard: () => void;
  startBotGame: (
    humanSide: 'w' | 'b',
    elo: number,
    options?: boolean | { fromCurrentPosition?: boolean; isAdaptive?: boolean; moveTimeMs?: number }
  ) => Promise<void>;
  stopBotGame: () => void;
  setBotMoveTimeMs: (moveTimeMs: number) => void;
  toggleAutoPlay: () => void;
  refreshSavedGames: () => Promise<void>;
  saveCurrentGame: (collectionId?: string) => Promise<void>;
  saveGamesBatch: (
    items: Array<{ tree: VariationTree; source: SavedGameRecord['source'] }>,
    collectionId?: string
  ) => Promise<void>;
  loadSavedGame: (record: SavedGameRecord) => void;
  deleteSavedGame: (id: string) => Promise<void>;
  deleteSavedGamesBatch: (ids: string[]) => Promise<void>;
  assignGamesBatchToCollection: (ids: string[], collectionId?: string) => Promise<void>;
  createCollection: (name: string) => Promise<GameCollection | null>;
  renameCollection: (id: string, name: string) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  assignGameToCollection: (gameId: string, collectionId?: string) => Promise<void>;
  clearError: () => void;
}

const INITIAL_RETRY_STATE: RetryState = {
  active: false,
  targetNodeId: null,
  status: 'prompt',
  message: '',
};

function playSoundForSan(san: string, enabled: boolean): void {
  if (san.includes('+') || san.includes('#')) {
    playChessSound('check', enabled);
  } else if (san.includes('=')) {
    playChessSound('promote', enabled);
  } else if (san.includes('O-O')) {
    playChessSound('castle', enabled);
  } else if (san.includes('x')) {
    playChessSound('capture', enabled);
  } else {
    playChessSound('move', enabled);
  }
}

function parseUciMove(uci: string): { from: string; to: string; promotion?: string } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

/** Creates the central Zustand analysis store with optional injected EngineClient for testing. */
export function createAnalysisStore(deps?: { engine?: EngineClient }) {
  const engine = deps?.engine ?? new EngineClient();
  let liveAbort: AbortController | null = null;
  let reviewAbort: AbortController | null = null;
  let botAbort: AbortController | null = null;
  let lastProgressDispatch = 0;

  const initialTree = createTreeFromPgn(SAMPLE_GAMES[0].pgn);

  const store = create<AnalysisStoreState>((set, get) => {
    const triggerLiveAnalysis = async () => {
      const state = get();
      if (!state.engineEnabled || state.reviewProgress.running || state.botState.active) {
        return;
      }

      liveAbort?.abort();
      const controller = new AbortController();
      liveAbort = controller;
      const { signal } = controller;

      const node = state.tree.nodes[state.currentNodeId];
      if (!node) return;

      const cached = await evalCacheAdapter.get(
        node.fen,
        state.engineSettings.depth,
        state.engineSettings.multiPv
      );
      if (signal.aborted) return;

      if (cached) {
        set({ liveEval: cached, engineStatus: 'ready', threatEval: null });
      } else {
        set({ engineStatus: 'analyzing', threatEval: null });
        try {
          const finalEval = await engine.analyzePosition({
            fen: node.fen,
            depth: state.engineSettings.depth,
            multiPv: state.engineSettings.multiPv,
            signal,
            onProgress: (partial) => {
              if (signal.aborted) return;
              const now = Date.now();
              if (now - lastProgressDispatch > 70) {
                lastProgressDispatch = now;
                set({ liveEval: partial });
              }
            },
          });
          if (signal.aborted) return;
          set({ liveEval: finalEval, engineStatus: 'ready' });
          void evalCacheAdapter.set(finalEval);
        } catch (err) {
          if (!signal.aborted) {
            set({
              engineStatus: 'error',
              lastError: err instanceof Error ? err.message : 'Engine analysis failed',
            });
          }
          return;
        }
      }

      // Optional opponent threat analysis in Analysis mode
      if (get().engineSettings.showThreat && get().mode === 'analysis' && !signal.aborted) {
        const parts = node.fen.split(' ');
        const oppTurn = parts[1] === 'w' ? 'b' : 'w';
        const threatFen = `${parts[0]} ${oppTurn} ${parts[2]} - 0 ${parts[5] ?? '1'}`;
        try {
          const threatChess = new Chess(threatFen);
          if (!threatChess.isGameOver()) {
            const threat = await engine.analyzePosition({
              fen: threatFen,
              depth: Math.min(12, state.engineSettings.depth),
              multiPv: 1,
              signal,
            });
            if (!signal.aborted) set({ threatEval: threat });
          }
        } catch {
          // Threat FEN may be illegal if opponent king is in check; silently skip
        }
      }
    };

    const persistCurrentGame = async (overrideCollectionId?: string | null) => {
      const s = get();
      const existing = s.savedGames.find((g) => g.id === s.gameId);
      const now = Date.now();
      const nextCollectionId =
        overrideCollectionId === null
          ? undefined
          : overrideCollectionId ?? s.currentCollectionId ?? existing?.collectionId;
      const record: SavedGameRecord = {
        id: s.gameId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        source: s.source,
        white: s.tree.headers.White ?? 'White',
        black: s.tree.headers.Black ?? 'Black',
        result: s.tree.headers.Result ?? '*',
        opening: s.reviewSummary?.opening?.name ?? s.tree.headers.Opening ?? '',
        collectionId: nextCollectionId,
        whiteAccuracy: s.reviewSummary?.white.accuracy,
        blackAccuracy: s.reviewSummary?.black.accuracy,
        tree: s.tree,
        reviewSummary: s.reviewSummary ?? undefined,
      };
      await gameStorage.save(record);
      const games = await gameStorage.list();
      const mergedGames =
        games.length > 0
          ? games
          : [record, ...s.savedGames.filter((g) => g.id !== record.id)];
      set({
        savedGames: mergedGames,
        currentCollectionId: nextCollectionId,
        hasUnsavedChanges: false,
        lastSavedAt: now,
      });
    };

    const finalizeBotGame = (chess: Chess) => {
      const s = get();
      const humanSide = s.botState.humanSide;
      let outcome: 'win' | 'loss' | 'draw' = 'draw';
      let resultHeader = '1/2-1/2';

      if (chess.isCheckmate()) {
        const winner = chess.turn() === 'w' ? 'b' : 'w';
        resultHeader = winner === 'w' ? '1-0' : '0-1';
        outcome = winner === humanSide ? 'win' : 'loss';
      }

      const prevElo = s.engineSettings.adaptiveBotElo;
      const prevRec = s.engineSettings.adaptiveBotRecord;
      let resultMessage =
        outcome === 'win'
          ? 'Checkmate! You won the game.'
          : outcome === 'loss'
            ? 'Checkmate! Stockfish won the game.'
            : 'Game drawn.';

      let nextSettings = s.engineSettings;
      if (s.botState.isAdaptive) {
        const delta =
          outcome === 'win'
            ? ADAPTIVE_ELO_STEP
            : outcome === 'loss'
              ? -ADAPTIVE_ELO_STEP
              : 0;
        const nextElo = clampBotElo(prevElo + delta);
        const nextRec = {
          wins: prevRec.wins + (outcome === 'win' ? 1 : 0),
          losses: prevRec.losses + (outcome === 'loss' ? 1 : 0),
          draws: prevRec.draws + (outcome === 'draw' ? 1 : 0),
        };
        nextSettings = {
          ...s.engineSettings,
          adaptiveBotElo: nextElo,
          adaptiveBotRecord: nextRec,
        };
        void settingsStorage.save(nextSettings);

        if (outcome === 'win') {
          resultMessage = `You won! Adaptive Bot Elo increased: ${prevElo} → ${nextElo}`;
        } else if (outcome === 'loss') {
          resultMessage = `You lost! Adaptive Bot Elo reduced: ${prevElo} → ${nextElo}`;
        } else {
          resultMessage = `Draw! Adaptive Bot Elo remains ${nextElo}`;
        }
      }

      set((st) => ({
        engineSettings: nextSettings,
        tree: {
          ...st.tree,
          headers: { ...st.tree.headers, Result: resultHeader },
        },
        botState: {
          ...st.botState,
          active: false,
          thinking: false,
          lastResultMessage: resultMessage,
        },
      }));
      playChessSound('end', s.engineSettings.soundEnabled);
      void persistCurrentGame();
    };

    const maybePlayBotMove = async () => {
      const s = get();
      if (!s.botState.active) return;
      const node = s.tree.nodes[s.currentNodeId];
      if (!node) return;
      const chess = new Chess(node.fen);
      if (chess.isGameOver()) {
        finalizeBotGame(chess);
        return;
      }
      if (chess.turn() === s.botState.humanSide) return;

      botAbort?.abort();
      const controller = new AbortController();
      botAbort = controller;
      set((st) => ({ botState: { ...st.botState, thinking: true } }));

      try {
        const uci = await engine.findBotMove({
          fen: node.fen,
          elo: s.botState.elo,
          moveTimeMs: s.botState.moveTimeMs,
          signal: controller.signal,
        });
        if (botAbort !== controller || controller.signal.aborted || !get().botState.active) {
          if (botAbort === controller) {
            set((st) => ({ botState: { ...st.botState, thinking: false } }));
          }
          return;
        }
        if (!uci) {
          set((st) => ({ botState: { ...st.botState, thinking: false } }));
          return;
        }
        const res = appendOrFocusMove(get().tree, get().currentNodeId, parseUciMove(uci));
        if (res) {
          const playedNode = res.tree.nodes[res.nodeId];
          set((st) => ({
            tree: res.tree,
            currentNodeId: res.nodeId,
            botState: { ...st.botState, thinking: false },
          }));
          if (playedNode) {
            playSoundForSan(playedNode.san, get().engineSettings.soundEnabled);
            const afterBotChess = new Chess(playedNode.fen);
            if (afterBotChess.isGameOver()) {
              finalizeBotGame(afterBotChess);
            } else {
              void persistCurrentGame();
            }
          }
        } else {
          set((st) => ({ botState: { ...st.botState, thinking: false } }));
        }
      } catch {
        if (botAbort === controller) {
          set((st) => ({ botState: { ...st.botState, thinking: false } }));
        }
      }
    };

    const playLineFromCursor = (
      startNodeId: string,
      uciMoves: string[],
      count: number,
      autoPlay: boolean
    ) => {
      const s = get();
      let tree = s.tree;
      let cursorId = startNodeId;
      const lineIds: string[] = [];
      for (const uci of uciMoves.slice(0, count)) {
        const res = appendOrFocusMove(tree, cursorId, parseUciMove(uci));
        if (!res) break;
        tree = res.tree;
        cursorId = res.nodeId;
        lineIds.push(cursorId);
      }
      if (lineIds.length === 0) return;

      if (autoPlay && lineIds.length > 1) {
        const [firstId, ...restIds] = lineIds;
        const firstNode = tree.nodes[firstId];
        if (firstNode) {
          playSoundForSan(firstNode.san, s.engineSettings.soundEnabled);
        }
        set({
          tree,
          currentNodeId: firstId,
          liveEval: null,
          threatEval: null,
          hoveredPvFirstUci: null,
          showBestPreview: false,
          autoPlaying: true,
          autoPlayQueue: restIds,
          hasUnsavedChanges: true,
        });
      } else {
        set({
          tree,
          currentNodeId: cursorId,
          liveEval: null,
          threatEval: null,
          hoveredPvFirstUci: null,
          showBestPreview: false,
          autoPlaying: false,
          autoPlayQueue: [],
          hasUnsavedChanges: true,
        });
        void triggerLiveAnalysis();
      }
    };

    return {
      gameId: `game_${SAMPLE_GAMES[0].id}`,
      source: 'sample',
      tree: initialTree,
      currentNodeId: initialTree.rootId,
      mode: 'analysis',
      boardOrientation: 'white',
      engineEnabled: true,
      engineStatus: 'initializing',
      threadMode: 'single-thread',
      engineSettings: DEFAULT_ENGINE_SETTINGS,
      liveEval: null,
      threatEval: null,
      hoveredPvFirstUci: null,
      showBestPreview: false,
      reviewSummary: null,
      reviewProgress: { running: false, completed: 0, total: 0 },
      retryState: INITIAL_RETRY_STATE,
      botState: {
        active: false,
        humanSide: 'w',
        elo: 1500,
        thinking: false,
        isAdaptive: false,
        moveTimeMs: 600,
        lastResultMessage: null,
      },
      autoPlaying: false,
      autoPlayQueue: [],
      savedGames: [],
      collections: [],
      currentCollectionId: undefined,
      hasUnsavedChanges: false,
      lastSavedAt: null,
      lastError: null,

      async initializeApp() {
        const [savedSettings, games, collections] = await Promise.all([
          settingsStorage.load(),
          gameStorage.list(),
          collectionStorage.list(),
        ]);
        set({ engineSettings: savedSettings, savedGames: games, collections });
        try {
          const mode = await engine.init();
          await engine.configure({
            threads: savedSettings.threads,
            hashMb: savedSettings.hashMb,
            multiPv: savedSettings.multiPv,
          });
          set({ threadMode: mode, engineStatus: 'ready' });
          void triggerLiveAnalysis();
        } catch (err) {
          set({
            engineStatus: 'error',
            lastError: err instanceof Error ? err.message : 'Failed to initialize Stockfish',
          });
        }
      },

      loadTree(tree, source, existingReview, existingId, collectionId) {
        liveAbort?.abort();
        reviewAbort?.abort();
        reviewAbort = null;
        botAbort?.abort();
        botAbort = null;
        set({
          gameId: existingId ?? `game_${Date.now().toString(36)}`,
          source,
          tree,
          currentNodeId: tree.rootId,
          reviewSummary: existingReview ?? null,
          reviewProgress: { running: false, completed: 0, total: 0 },
          liveEval: null,
          threatEval: null,
          hoveredPvFirstUci: null,
          showBestPreview: false,
          autoPlaying: false,
          retryState: INITIAL_RETRY_STATE,
          botState: {
        active: false,
        humanSide: 'w',
        elo: 1500,
        thinking: false,
        isAdaptive: false,
        moveTimeMs: 600,
        lastResultMessage: null,
      },
          currentCollectionId: collectionId,
          hasUnsavedChanges: false,
        });
        void persistCurrentGame(collectionId ?? null);
        void triggerLiveAnalysis();
      },

      setMode(mode) {
        if (mode === 'play') {
          liveAbort?.abort();
          liveAbort = null;
          const prevMode = get().mode;
          if (prevMode !== 'play' && !get().botState.active) {
            const freshTree = createTreeFromFen(STANDARD_FEN, { Event: 'Bot Game' });
            set({
              mode: 'play',
              gameId: `game_${Date.now().toString(36)}`,
              source: 'setup',
              tree: freshTree,
              currentNodeId: freshTree.rootId,
              reviewSummary: null,
              liveEval: null,
              threatEval: null,
              showBestPreview: false,
              autoPlaying: false,
              hoveredPvFirstUci: null,
              retryState: INITIAL_RETRY_STATE,
              hasUnsavedChanges: false,
              engineStatus: get().engineStatus === 'analyzing' ? 'ready' : get().engineStatus,
            });
          } else {
            set({
              mode: 'play',
              showBestPreview: false,
              autoPlaying: false,
              hoveredPvFirstUci: null,
              retryState: INITIAL_RETRY_STATE,
              engineStatus: get().engineStatus === 'analyzing' ? 'ready' : get().engineStatus,
            });
          }
        } else {
          const prevMode = get().mode;
          const curTree = get().tree;
          const hasMoves = (curTree.nodes[curTree.rootId]?.childrenIds.length ?? 0) > 0;
          botAbort?.abort();
          botAbort = null;
          set((s) => ({
            mode,
            showBestPreview: false,
            autoPlaying: false,
            hoveredPvFirstUci: null,
            retryState: mode === 'review' ? s.retryState : INITIAL_RETRY_STATE,
            botState: { ...s.botState, active: false, thinking: false },
          }));
          if (prevMode === 'play' && hasMoves) {
            void persistCurrentGame();
          }
          void triggerLiveAnalysis();
        }
      },

      flipBoard() {
        set((s) => ({
          boardOrientation: s.boardOrientation === 'white' ? 'black' : 'white',
        }));
      },

      goToNode(nodeId) {
        if (!get().tree.nodes[nodeId]) return;
        set({
          currentNodeId: nodeId,
          liveEval: null,
          threatEval: null,
          showBestPreview: false,
          hoveredPvFirstUci: null,
          retryState: INITIAL_RETRY_STATE,
        });
        void triggerLiveAnalysis();
      },

      stepMove(delta) {
        const s = get();
        if (delta > 0 && s.autoPlaying && s.autoPlayQueue.length > 0) {
          const [nextQueued, ...restQueue] = s.autoPlayQueue;
          const target = s.tree.nodes[nextQueued];
          if (target) {
            playSoundForSan(target.san, s.engineSettings.soundEnabled);
            set({
              currentNodeId: nextQueued,
              liveEval: null,
              threatEval: null,
              showBestPreview: false,
              hoveredPvFirstUci: null,
              retryState: INITIAL_RETRY_STATE,
              autoPlayQueue: restQueue,
              autoPlaying: restQueue.length > 0,
            });
            if (restQueue.length === 0) {
              void triggerLiveAnalysis();
            }
            return;
          }
        }

        const node = s.tree.nodes[s.currentNodeId];
        if (!node) return;
        const targetId = delta < 0 ? node.parentId : node.childrenIds[0];
        if (!targetId) {
          if (delta > 0 && s.autoPlaying) set({ autoPlaying: false, autoPlayQueue: [] });
          return;
        }
        const target = s.tree.nodes[targetId];
        if (delta > 0 && target) {
          playSoundForSan(target.san, s.engineSettings.soundEnabled);
        }
        set({ autoPlayQueue: [] });
        get().goToNode(targetId);
      },

      jumpStart() {
        get().goToNode(get().tree.rootId);
      },

      jumpEnd() {
        const ids = getMainLineIds(get().tree);
        const last = ids[ids.length - 1];
        if (last) get().goToNode(last);
      },

      cycleVariation(delta) {
        const s = get();
        const curr = s.tree.nodes[s.currentNodeId];
        if (!curr || !curr.parentId) return;
        const parent = s.tree.nodes[curr.parentId];
        if (!parent || parent.childrenIds.length < 2) return;
        const idx = parent.childrenIds.indexOf(curr.id);
        const nextIdx = (idx + delta + parent.childrenIds.length) % parent.childrenIds.length;
        get().goToNode(parent.childrenIds[nextIdx]);
      },

      playBoardMove(from, to, promotion) {
        const s = get();
        if (s.botState.active) {
          const currNode = s.tree.nodes[s.currentNodeId];
          const turn = currNode?.fen.split(' ')[1] === 'b' ? 'b' : 'w';
          if (turn !== s.botState.humanSide) return false;
        }

        const res = appendOrFocusMove(s.tree, s.currentNodeId, { from, to, promotion });
        if (!res) return false;

        const playedNode = res.tree.nodes[res.nodeId];
        playSoundForSan(playedNode.san, s.engineSettings.soundEnabled);

        if (s.retryState.active && s.retryState.status !== 'solved' && s.retryState.targetNodeId) {
          const targetReview = s.reviewSummary?.moves.find(
            (m) => m.nodeId === s.retryState.targetNodeId
          );
          const isAcceptedAlternative =
            targetReview &&
            (playedNode.uci === targetReview.bestUci ||
              targetReview.strongAlternativesUci?.includes(playedNode.uci));
          if (isAcceptedAlternative) {
            const isTop = playedNode.uci === targetReview.bestUci;
            set({
              tree: res.tree,
              currentNodeId: res.nodeId,
              retryState: {
                active: true,
                targetNodeId: s.retryState.targetNodeId,
                status: 'solved',
                message: isTop
                  ? `Great find! ${playedNode.san} is the engine's best move.`
                  : `Strong alternative! ${playedNode.san} keeps the position in good shape.`,
              },
            });
            void triggerLiveAnalysis();
            return true;
          }

          set({
            retryState: {
              ...s.retryState,
              status: 'wrong',
              message: `${playedNode.san} isn't the best move here — try another idea!`,
            },
          });
          return false;
        }

        set({
          tree: res.tree,
          currentNodeId: res.nodeId,
          liveEval: null,
          threatEval: null,
          showBestPreview: false,
          hoveredPvFirstUci: null,
          retryState: INITIAL_RETRY_STATE,
          hasUnsavedChanges: true,
        });

        if (s.botState.active) {
          void persistCurrentGame();
          void maybePlayBotMove();
        } else {
          void triggerLiveAnalysis();
        }
        return true;
      },

      playPvLineMoves(uciMoves) {
        const s = get();
        let tree = s.tree;
        let nodeId = s.currentNodeId;
        for (const uci of uciMoves.slice(0, 6)) {
          const res = appendOrFocusMove(tree, nodeId, parseUciMove(uci));
          if (!res) break;
          tree = res.tree;
          nodeId = res.nodeId;
        }
        set({
          tree,
          currentNodeId: nodeId,
          liveEval: null,
          threatEval: null,
          hoveredPvFirstUci: null,
          hasUnsavedChanges: true,
        });
        void triggerLiveAnalysis();
      },

      playBestLineFromNode(nodeId, uciMoves, count = 6, autoPlay = true) {
        const s = get();
        const target = s.tree.nodes[nodeId];
        if (!target || !target.parentId || uciMoves.length === 0) return;
        playLineFromCursor(target.parentId, uciMoves, count, autoPlay);
      },

      playReplyLineFromNode(nodeId, uciMoves, count = 4) {
        const s = get();
        if (!s.tree.nodes[nodeId] || uciMoves.length === 0) return;
        playLineFromCursor(nodeId, uciMoves, count, true);
      },

      setMoveComment(nodeId, comment) {
        set((s) => ({
          tree: setNodeComment(s.tree, nodeId, comment),
          hasUnsavedChanges: true,
        }));
      },

      setMoveNag(nodeId, nag) {
        set((s) => ({
          tree: setNodeNag(s.tree, nodeId, nag),
          hasUnsavedChanges: true,
        }));
      },

      promoteNodeVariation(nodeId) {
        set((s) => ({ tree: promoteVariation(s.tree, nodeId) }));
        void persistCurrentGame();
      },

      deleteNodeVariation(nodeId) {
        const s = get();
        const { tree, fallbackNodeId } = deleteVariation(s.tree, nodeId);
        const nextNodeId = tree.nodes[s.currentNodeId] ? s.currentNodeId : fallbackNodeId;
        set({ tree, currentNodeId: nextNodeId });
        void persistCurrentGame();
        void triggerLiveAnalysis();
      },

      toggleEngine() {
        const next = !get().engineEnabled;
        if (!next) {
          liveAbort?.abort();
          set({ engineEnabled: false, engineStatus: 'ready' });
        } else {
          set({ engineEnabled: true });
          void triggerLiveAnalysis();
        }
      },

      async updateEngineSettings(patch) {
        const prev = get().engineSettings;
        const next = { ...prev, ...patch };
        set({ engineSettings: next });
        await settingsStorage.save(next);

        const needsConfigure =
          next.threads !== prev.threads ||
          next.hashMb !== prev.hashMb ||
          next.multiPv !== prev.multiPv;

        const affectsLiveAnalysis =
          needsConfigure ||
          next.depth !== prev.depth ||
          next.showThreat !== prev.showThreat;

        if (needsConfigure) {
          try {
            await engine.configure({
              threads: next.threads,
              hashMb: next.hashMb,
              multiPv: next.multiPv,
            });
          } catch (err) {
            set({
              engineStatus: 'error',
              lastError: err instanceof Error ? err.message : 'Failed to configure Stockfish',
            });
            return;
          }
        }

        if (affectsLiveAnalysis) {
          void triggerLiveAnalysis();
        }
      },

      setHoveredPvFirstUci(uci) {
        set({ hoveredPvFirstUci: uci });
      },

      setShowBestPreview(show) {
        set({ showBestPreview: show });
      },

      async runReview() {
        const s = get();
        if (s.reviewProgress.running) return;
        liveAbort?.abort();
        botAbort?.abort();
        botAbort = null;
        reviewAbort?.abort();
        const controller = new AbortController();
        reviewAbort = controller;
        const { signal } = controller;

        const mainIds = getMainLineIds(s.tree);
        set((st) => ({
          mode: 'review',
          botState: { ...st.botState, active: false, thinking: false },
          reviewProgress: { running: true, completed: 0, total: mainIds.length },
          lastError: null,
        }));

        const extraWorkers: EngineClient[] = [];
        try {
          if (!deps?.engine && typeof Worker !== 'undefined' && mainIds.length > 4) {
            const cores =
              typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
            const desiredTotalWorkers = Math.min(4, Math.max(2, cores - 1));
            for (let w = 1; w < desiredTotalWorkers; w++) {
              const workerClient = new EngineClient();
              extraWorkers.push(workerClient);
              void workerClient.configure({ threads: 1, hashMb: 32, multiPv: 3 }).catch(() => {});
            }
          }

          const summary = await runGameReview({
            tree: s.tree,
            depth: s.engineSettings.reviewDepth,
            analyzer: engine,
            analyzers: [engine, ...extraWorkers],
            cache: evalCacheAdapter,
            signal,
            onProgress: (completed, total) => {
              if (reviewAbort === controller && !signal.aborted) {
                set({ reviewProgress: { running: true, completed, total } });
              }
            },
          });
          if (reviewAbort !== controller || signal.aborted) return;

          const nextNodes = { ...get().tree.nodes };
          for (const rev of summary.moves) {
            if (nextNodes[rev.nodeId]) {
              nextNodes[rev.nodeId] = {
                ...nextNodes[rev.nodeId],
                classification: rev.classification,
                winPctAfter: rev.winPctWhiteAfter,
                winPctLoss: rev.winPctLoss,
              };
            }
          }

          set((st) => ({
            tree: { ...st.tree, nodes: nextNodes },
            reviewSummary: summary,
            reviewProgress: { running: false, completed: mainIds.length, total: mainIds.length },
          }));
          await persistCurrentGame();
          if (reviewAbort === controller && !signal.aborted) {
            void triggerLiveAnalysis();
          }
        } catch (err) {
          if (reviewAbort !== controller) return;
          if (signal.aborted) {
            set({ reviewProgress: { running: false, completed: 0, total: 0 } });
            return;
          }
          set({
            reviewProgress: { running: false, completed: 0, total: 0 },
            lastError:
              err instanceof Error && err.message !== 'Game review cancelled'
                ? err.message
                : null,
          });
        } finally {
          for (const extra of extraWorkers) {
            extra.dispose();
          }
        }
      },

      cancelReview() {
        reviewAbort?.abort();
        reviewAbort = null;
        set({
          reviewProgress: { running: false, completed: 0, total: 0 },
          engineStatus: 'ready',
        });
        if (get().engineEnabled) {
          void triggerLiveAnalysis();
        }
      },

      startRetryMistake(nodeId) {
        const node = get().tree.nodes[nodeId];
        if (!node || !node.parentId) return;
        set({
          currentNodeId: node.parentId,
          showBestPreview: false,
          hoveredPvFirstUci: null,
          retryState: {
            active: true,
            targetNodeId: nodeId,
            status: 'prompt',
            message: `Find a stronger move instead of ${node.san}.`,
          },
        });
      },

      clearRetry() {
        set({ retryState: INITIAL_RETRY_STATE });
      },

      resetBoard() {
        get().loadTree(createTreeFromFen(STANDARD_FEN, { Event: 'New Analysis' }), 'setup');
      },

      async startBotGame(humanSide, elo, options = false) {
        const opts =
          typeof options === 'boolean' ? { fromCurrentPosition: options } : options;
        const fromCurrentPosition = opts.fromCurrentPosition ?? false;
        const isAdaptive = opts.isAdaptive ?? false;
        const moveTimeMs = opts.moveTimeMs ?? 600;
        const effectiveElo = isAdaptive ? get().engineSettings.adaptiveBotElo : elo;

        liveAbort?.abort();
        liveAbort = null;
        botAbort?.abort();
        if (fromCurrentPosition) {
          set({
            mode: 'play',
            boardOrientation: humanSide === 'w' ? 'white' : 'black',
            liveEval: null,
            threatEval: null,
            hoveredPvFirstUci: null,
            showBestPreview: false,
            retryState: INITIAL_RETRY_STATE,
            botState: {
              active: true,
              humanSide,
              elo: effectiveElo,
              thinking: false,
              isAdaptive,
              moveTimeMs,
              lastResultMessage: null,
            },
          });
        } else {
          const freshTree = createTreeFromFen(STANDARD_FEN, {
            Event: isAdaptive ? 'Adaptive Bot Game' : 'Bot Game',
            White: humanSide === 'w' ? 'Player' : `Stockfish (${effectiveElo})`,
            Black: humanSide === 'b' ? 'Player' : `Stockfish (${effectiveElo})`,
          });
          set({
            gameId: `game_${Date.now().toString(36)}`,
            source: 'setup',
            tree: freshTree,
            currentNodeId: freshTree.rootId,
            reviewSummary: null,
            reviewProgress: { running: false, completed: 0, total: 0 },
            mode: 'play',
            boardOrientation: humanSide === 'w' ? 'white' : 'black',
            liveEval: null,
            threatEval: null,
            hoveredPvFirstUci: null,
            showBestPreview: false,
            autoPlaying: false,
            retryState: INITIAL_RETRY_STATE,
            hasUnsavedChanges: false,
            botState: {
              active: true,
              humanSide,
              elo: effectiveElo,
              thinking: false,
              isAdaptive,
              moveTimeMs,
              lastResultMessage: null,
            },
          });
        }
        await maybePlayBotMove();
      },

      stopBotGame() {
        botAbort?.abort();
        botAbort = null;
        const curTree = get().tree;
        const hasMoves = (curTree.nodes[curTree.rootId]?.childrenIds.length ?? 0) > 0;
        set((s) => ({ botState: { ...s.botState, active: false, thinking: false } }));
        if (hasMoves) {
          void persistCurrentGame();
        }
      },

      setBotMoveTimeMs(moveTimeMs) {
        set((s) => ({
          botState: { ...s.botState, moveTimeMs },
        }));
      },

      toggleAutoPlay() {
        set((s) => ({
          autoPlaying: !s.autoPlaying,
          autoPlayQueue: s.autoPlaying ? [] : s.autoPlayQueue,
        }));
      },

      async refreshSavedGames() {
        const [games, collections] = await Promise.all([
          gameStorage.list(),
          collectionStorage.list(),
        ]);
        set({ savedGames: games, collections });
      },

      async saveCurrentGame(collectionId) {
        await persistCurrentGame(collectionId === undefined ? undefined : collectionId || null);
      },

      async saveGamesBatch(items, collectionId) {
        const now = Date.now();
        const added: SavedGameRecord[] = [];
        for (let i = 0; i < items.length; i++) {
          const { tree, source } = items[i];
          const record: SavedGameRecord = {
            id: `game_${now.toString(36)}_${i.toString(36)}`,
            createdAt: now + i,
            updatedAt: now + i,
            source,
            white: tree.headers.White ?? 'White',
            black: tree.headers.Black ?? 'Black',
            result: tree.headers.Result ?? '*',
            opening: tree.headers.Opening ?? '',
            collectionId: collectionId || undefined,
            tree,
          };
          await gameStorage.save(record);
          added.push(record);
        }
        const games = await gameStorage.list();
        set((s) => ({
          savedGames: games.length > 0 ? games : [...added.reverse(), ...s.savedGames],
        }));
      },

      loadSavedGame(record) {
        get().loadTree(
          record.tree,
          record.source,
          record.reviewSummary,
          record.id,
          record.collectionId
        );
      },

      async deleteSavedGame(id) {
        await gameStorage.remove(id);
        const games = await gameStorage.list();
        set((s) => ({
          savedGames: games.length > 0 ? games : s.savedGames.filter((g) => g.id !== id),
        }));
      },

      async deleteSavedGamesBatch(ids) {
        const idSet = new Set(ids);
        for (const id of ids) {
          await gameStorage.remove(id);
        }
        const games = await gameStorage.list();
        set((s) => ({
          savedGames: games.length > 0 ? games : s.savedGames.filter((g) => !idSet.has(g.id)),
        }));
      },

      async assignGamesBatchToCollection(ids, collectionId) {
        const idSet = new Set(ids);
        const nextCol = collectionId || undefined;
        const now = Date.now();
        for (const game of get().savedGames) {
          if (idSet.has(game.id)) {
            await gameStorage.save({ ...game, collectionId: nextCol, updatedAt: now });
          }
        }
        set((s) => ({
          savedGames: s.savedGames.map((g) =>
            idSet.has(g.id) ? { ...g, collectionId: nextCol, updatedAt: now } : g
          ),
          currentCollectionId: idSet.has(s.gameId) ? nextCol : s.currentCollectionId,
        }));
      },

      async createCollection(name) {
        const clean = name.trim();
        if (!clean) return null;
        const collection: GameCollection = {
          id: `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: clean,
          createdAt: Date.now(),
        };
        await collectionStorage.save(collection);
        const list = await collectionStorage.list();
        set((s) => ({
          collections: list.length > 0 ? list : [...s.collections, collection],
        }));
        return collection;
      },

      async renameCollection(id, name) {
        const clean = name.trim();
        if (!clean) return;
        const target = get().collections.find((c) => c.id === id);
        if (!target) return;
        const updated = { ...target, name: clean };
        await collectionStorage.save(updated);
        set((s) => ({
          collections: s.collections.map((c) => (c.id === id ? updated : c)),
        }));
      },

      async deleteCollection(id) {
        await collectionStorage.remove(id);
        const gamesToUpdate = get().savedGames.filter((g) => g.collectionId === id);
        for (const game of gamesToUpdate) {
          await gameStorage.save({ ...game, collectionId: undefined });
        }
        set((s) => ({
          collections: s.collections.filter((c) => c.id !== id),
          savedGames: s.savedGames.map((g) =>
            g.collectionId === id ? { ...g, collectionId: undefined } : g
          ),
          currentCollectionId: s.currentCollectionId === id ? undefined : s.currentCollectionId,
        }));
      },

      async assignGameToCollection(gameId, collectionId) {
        const target = get().savedGames.find((g) => g.id === gameId);
        const nextCol = collectionId || undefined;
        if (target) {
          await gameStorage.save({ ...target, collectionId: nextCol, updatedAt: Date.now() });
        }
        set((s) => ({
          savedGames: s.savedGames.map((g) =>
            g.id === gameId ? { ...g, collectionId: nextCol } : g
          ),
          currentCollectionId: s.gameId === gameId ? nextCol : s.currentCollectionId,
        }));
      },

      clearError() {
        set({ lastError: null });
      },
    };
  });

  return store;
}

export const useAnalysisStore = createAnalysisStore();
