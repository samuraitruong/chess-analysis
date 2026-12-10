import { Chess } from 'chess.js';
import { detectGameOpening } from '../chess/eco';
import type { MoveNode, VariationTree } from '../chess/types';
import { getMainLineIds } from '../chess/variationTree';
import type { EngineEvaluation } from '../engine/types';
import { computeMoveAccuracy, computeSideStats, detectGamePhase } from './accuracyAndElo';
import { classifyMove, detectPieceSacrifice } from './classifier';
import {
  detectHangingPieceAfterMove,
  detectLineTacticalWin,
  detectMoveMotifs,
  detectRemovedDefender,
  detectWeakenedKingShield,
  generateCoachFeedback,
} from './coachFeedback';
import type { GameReviewSummary, MoveReview } from './types';
import { computeWinPctLoss, formatEvalDisplay, getMoverWinPct } from './winProbability';

export interface ReviewAnalyzer {
  analyzePosition: (params: {
    fen: string;
    startFen?: string;
    moves?: string[];
    depth: number;
    multiPv: number;
    maxTimeMs?: number;
    signal?: AbortSignal;
  }) => Promise<EngineEvaluation>;
}

export interface ReviewEvalCache {
  get: (fen: string, minDepth: number, minMultiPv: number) => Promise<EngineEvaluation | null>;
  set: (evaluation: EngineEvaluation) => Promise<void>;
}

const REVIEW_MULTI_PV = 3;
const MATE_CP_EQUIVALENT = 1200;

function toWhiteEffectiveCp(
  scoreType: 'cp' | 'mate',
  score: number,
  winPctWhite: number
): number {
  if (scoreType !== 'mate') return score;
  if (score === 0) return winPctWhite >= 50 ? MATE_CP_EQUIVALENT : -MATE_CP_EQUIVALENT;
  return score > 0 ? MATE_CP_EQUIVALENT : -MATE_CP_EQUIVALENT;
}

function buildMoveReview(params: {
  prevNode: MoveNode;
  node: MoveNode;
  actualNextNodes: MoveNode[];
  evalBefore: EngineEvaluation;
  evalAfter: EngineEvaluation;
  prevOpponentWinPctLoss?: number;
  opening: { eco: string; name: string; lastBookPly: number } | null;
}): MoveReview {
  const {
    prevNode,
    node,
    actualNextNodes,
    evalBefore,
    evalAfter,
    prevOpponentWinPctLoss,
    opening,
  } = params;

  const bestLineBefore = evalBefore.lines[0];
  const secondLineBefore = evalBefore.lines[1] ?? null;
  const afterLine = evalAfter.lines[0];

  const bestWinPctWhiteBefore = bestLineBefore?.winPct ?? 50;
  const secondBestWinPctWhiteBefore = secondLineBefore ? secondLineBefore.winPct : null;
  const winPctWhiteAfter = afterLine?.winPct ?? 50;

  const bestScoreTypeBefore = bestLineBefore?.scoreType ?? 'cp';
  const bestScoreBefore = bestLineBefore?.score ?? 0;
  const afterScoreType = afterLine?.scoreType ?? 'cp';
  const afterScore = afterLine?.score ?? 0;

  const isBook = opening !== null && node.ply <= opening.lastBookPly;
  const isPieceSacrifice = !isBook && detectPieceSacrifice(prevNode.fen, node.uci, node.turn);
  let legalMoveCount: number | undefined;
  let inCheckBefore: boolean | undefined;
  if (!isBook) {
    try {
      const chessBefore = new Chess(prevNode.fen);
      legalMoveCount = chessBefore.moves().length;
      inCheckBefore = chessBefore.inCheck();
    } catch {
      legalMoveCount = undefined;
      inCheckBefore = undefined;
    }
  }
  const prevTo = prevNode.uci && prevNode.uci.length >= 4 ? prevNode.uci.slice(2, 4) : null;
  const isCaptureOnPrevSquare = Boolean(
    prevTo && node.uci.slice(2, 4) === prevTo && node.san.includes('x')
  );
  const isPromotion = node.uci.length > 4;
  const bestUci = evalBefore.bestMoveUci ?? bestLineBefore?.uciMoves[0] ?? null;
  const phase = detectGamePhase(node.fen, node.ply, isBook);
  const bestMotifs =
    !isBook && bestUci ? detectMoveMotifs(prevNode.fen, bestUci, node.ply, phase) : undefined;
  const bestLineTacticalWin =
    !isBook && bestLineBefore
      ? detectLineTacticalWin(prevNode.fen, bestLineBefore.uciMoves, node.turn, 6)
      : false;
  const bestReplyUci = afterLine?.uciMoves[0] ?? null;
  const oppTurn = node.turn === 'w' ? 'b' : 'w';
  const replyLineTacticalWin =
    !isBook && afterLine
      ? detectLineTacticalWin(node.fen, afterLine.uciMoves, oppTurn, 6)
      : false;
  const hangingPiece = !isBook
    ? detectHangingPieceAfterMove(node.fen, node.turn, prevNode.fen, node.uci, bestReplyUci)
    : null;
  const missedTacticalOpportunity = Boolean(
    bestLineTacticalWin ||
      bestMotifs?.isCheckmate ||
      bestMotifs?.isFork ||
      bestMotifs?.isPromotion ||
      (bestMotifs?.winsMaterial && bestLineBefore && bestLineBefore.uciMoves.length < 2)
  );
  const gaveTacticalOpportunity = Boolean(hangingPiece || replyLineTacticalWin);
  const topMovesUci = evalBefore.lines
    .slice(0, 3)
    .map((line) => line.uciMoves[0])
    .filter((u): u is string => Boolean(u));
  const playedLineBefore = evalBefore.lines.find((line) => line.uciMoves[0] === node.uci);
  const rawLoss = computeWinPctLoss(bestWinPctWhiteBefore, winPctWhiteAfter, node.turn);
  const hasEquivalentOutcome =
    bestLineBefore?.scoreType === 'cp' &&
    afterScoreType === 'cp' &&
    (afterScore === bestLineBefore.score ||
      (playedLineBefore?.scoreType === 'cp' &&
        playedLineBefore.depth >= bestLineBefore.depth &&
        playedLineBefore.score === bestLineBefore.score &&
        rawLoss <= 5));

  const classification = classifyMove({
    isBook,
    playedUci: node.uci,
    bestUci,
    topMovesUci,
    turn: node.turn,
    bestWinPctWhiteBefore,
    secondBestWinPctWhiteBefore,
    winPctWhiteAfter,
    bestScoreTypeBefore,
    secondBestScoreTypeBefore: secondLineBefore?.scoreType,
    afterScoreType,
    bestScoreBefore,
    secondBestScoreBefore: secondLineBefore?.score,
    afterScore,
    hasEquivalentOutcome,
    prevOpponentWinPctLoss,
    missedTacticalOpportunity,
    gaveTacticalOpportunity,
    isPieceSacrifice,
    legalMoveCount,
    inCheckBefore,
    isCaptureOnPrevSquare,
    isPromotion,
  });

  const winPctLoss = hasEquivalentOutcome ? 0 : rawLoss;
  const cpBeforeWhite = toWhiteEffectiveCp(
    bestScoreTypeBefore,
    bestScoreBefore,
    bestWinPctWhiteBefore
  );
  const cpAfterWhite = toWhiteEffectiveCp(afterScoreType, afterScore, winPctWhiteAfter);
  const signedBefore = node.turn === 'w' ? cpBeforeWhite : -cpBeforeWhite;
  const signedAfter = node.turn === 'w' ? cpAfterWhite : -cpAfterWhite;
  const cpLoss = hasEquivalentOutcome ? 0 : Math.max(0, signedBefore - signedAfter);

  const bestSan = bestLineBefore?.sanMoves[0] ?? null;
  const bestReplySan = afterLine?.sanMoves[0] ?? null;
  const evalAfterDisplay = formatEvalDisplay(afterScoreType, afterScore);

  const bestMoverWin = getMoverWinPct(bestWinPctWhiteBefore, node.turn);
  const afterMoverWin = getMoverWinPct(winPctWhiteAfter, node.turn);
  const secondGap =
    secondBestWinPctWhiteBefore !== null
      ? computeWinPctLoss(bestWinPctWhiteBefore, secondBestWinPctWhiteBefore, node.turn)
      : null;

  const playedMotifs = isBook
    ? undefined
    : detectMoveMotifs(prevNode.fen, node.uci, node.ply, phase);
  const replyMotifs =
    !isBook && bestReplyUci
      ? detectMoveMotifs(node.fen, bestReplyUci, node.ply + 1, phase)
      : undefined;
  const weakenedKingShield = !isBook
    ? detectWeakenedKingShield(prevNode.fen, node.uci, node.turn, phase)
    : false;
  const removedDefenderTarget = !isBook
    ? detectRemovedDefender(prevNode.fen, node.uci, bestReplyUci)
    : null;

  const actualReplyUci = actualNextNodes[0]?.uci ?? null;
  const replyLineUci = afterLine?.uciMoves.slice(0, 6) ?? [];
  const replyLineSan = afterLine?.sanMoves.slice(0, 6) ?? [];
  let actualPrefixPlies = 1; // played move itself
  for (let k = 0; k < Math.min(replyLineUci.length, actualNextNodes.length); k++) {
    if (replyLineUci[k] === actualNextNodes[k].uci) {
      actualPrefixPlies += 1;
    } else {
      break;
    }
  }
  const strongAlternativesUci = evalBefore.lines
    .filter((line) => line.uciMoves[0] && computeWinPctLoss(bestWinPctWhiteBefore, line.winPct, node.turn) < 3)
    .map((line) => line.uciMoves[0]);

  return {
    nodeId: node.id,
    ply: node.ply,
    moveNumber: node.moveNumber,
    turn: node.turn,
    san: node.san,
    uci: node.uci,
    bestUci,
    bestSan,
    bestLineUci: bestLineBefore?.uciMoves.slice(0, 8) ?? [],
    bestLineSan: bestLineBefore?.sanMoves.slice(0, 8) ?? [],
    replyLineUci,
    replyLineSan,
    strongAlternativesUci,
    actualReplyUci,
    actualPrefixPlies,
    classification,
    winPctWhiteBefore: bestWinPctWhiteBefore,
    winPctWhiteAfter,
    winPctLoss,
    cpLoss,
    accuracy: isBook ? 100 : computeMoveAccuracy(winPctLoss),
    phase,
    coachText: generateCoachFeedback({
      classification,
      san: node.san,
      bestSan,
      bestReplySan,
      evalAfterDisplay,
      openingName: opening?.name ?? null,
      bestScoreTypeBefore,
      bestScoreBefore,
      afterScoreType,
      afterScore,
      bestMoverWin,
      afterMoverWin,
      secondGap,
      ply: node.ply,
      phase,
      bestLineSan: bestLineBefore?.sanMoves.slice(0, 3),
      replyLineSan: afterLine?.sanMoves.slice(0, 3),
      bestLineTacticalWin,
      replyLineTacticalWin,
      hangingPiece,
      weakenedKingShield,
      playedMotifs,
      bestMotifs,
      replyMotifs,
      legalMoveCount,
      actualReplyUci,
      bestReplyUci,
      removedDefenderTarget,
    }),
    evalAfterDisplay,
  };
}

/**
 * Evaluate every main-line ply (using cached evaluations when available) and produce
 * move classifications, coach commentary, accuracy/Elo stats, and opening metadata.
 */
export async function runGameReview(params: {
  tree: VariationTree;
  depth: number;
  analyzer: ReviewAnalyzer;
  analyzers?: ReviewAnalyzer[];
  cache?: ReviewEvalCache;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}): Promise<GameReviewSummary> {
  const { tree, depth, analyzer, analyzers, cache, signal, onProgress } = params;
  const mainIds = getMainLineIds(tree);
  const nodes = mainIds.map((id) => tree.nodes[id]);
  const total = nodes.length;
  const opening = detectGameOpening(nodes);

  const positionCounts = new Map<string, number>();
  for (const node of nodes) {
    const posKey = node.fen.split(' ').slice(0, 4).join(' ');
    positionCounts.set(posKey, (positionCounts.get(posKey) ?? 0) + 1);
  }

  const pool = analyzers && analyzers.length > 0 ? analyzers : [analyzer];
  const workerCount = Math.min(pool.length, Math.max(1, total));
  const evals: EngineEvaluation[] = new Array(total);
  let nextIndex = 0;
  let completed = 0;

  const runWorker = async (workerAnalyzer: ReviewAnalyzer) => {
    while (true) {
      if (signal?.aborted) {
        throw new Error('Game review cancelled');
      }
      const i = nextIndex;
      if (i >= total) return;
      nextIndex += 1;

      const node = nodes[i];
      const posKey = node.fen.split(' ').slice(0, 4).join(' ');
      const isRepeatedPos = (positionCounts.get(posKey) ?? 0) > 1;
      const isBookPly = opening !== null && node.ply < opening.lastBookPly;
      const effectiveDepth = isBookPly ? Math.min(depth, 10) : depth;
      const maxTimeMs = isBookPly ? 500 : 2000;

      let ev =
        !isRepeatedPos && cache
          ? await cache.get(node.fen, effectiveDepth, REVIEW_MULTI_PV)
          : null;
      if (!ev) {
        const moves = i > 0 ? nodes.slice(1, i + 1).map((n) => n.uci) : undefined;
        ev = await workerAnalyzer.analyzePosition({
          fen: node.fen,
          ...(moves ? { startFen: nodes[0].fen, moves } : {}),
          depth: effectiveDepth,
          multiPv: REVIEW_MULTI_PV,
          maxTimeMs,
          signal,
        });
        if (!isRepeatedPos && cache) {
          await cache.set(ev);
        }
      }
      evals[i] = ev;
      completed += 1;
      onProgress?.(completed, total);
    }
  };

  await Promise.all(
    Array.from({ length: workerCount }, (_, idx) => runWorker(pool[idx]))
  );

  const reviews: MoveReview[] = [];

  for (let i = 1; i < nodes.length; i++) {
    const prevMoveReview = reviews[reviews.length - 1];
    const node = nodes[i];
    reviews.push(
      buildMoveReview({
        prevNode: nodes[i - 1],
        node,
        actualNextNodes: nodes.slice(i + 1, i + 7),
        evalBefore: evals[i - 1],
        evalAfter: evals[i],
        prevOpponentWinPctLoss:
          prevMoveReview && prevMoveReview.turn !== node.turn
            ? prevMoveReview.winPctLoss
            : undefined,
        opening,
      })
    );
  }

  const whiteHeaderElo = tree.headers.WhiteElo ? Number(tree.headers.WhiteElo) : undefined;
  const blackHeaderElo = tree.headers.BlackElo ? Number(tree.headers.BlackElo) : undefined;

  return {
    white: computeSideStats(reviews, 'w', blackHeaderElo),
    black: computeSideStats(reviews, 'b', whiteHeaderElo),
    opening: opening ? { eco: opening.eco, name: opening.name } : null,
    moves: reviews,
    analyzedDepth: depth,
    completedAt: Date.now(),
  };
}
