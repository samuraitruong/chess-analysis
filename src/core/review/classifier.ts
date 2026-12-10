import { Chess } from 'chess.js';
import type { MoveClassification } from '../chess/types';
import { computeSquareSee } from './coachFeedback';
import { computeWinPctLoss, getMoverWinPct } from './winProbability';

export interface ClassifyMoveInput {
  isBook: boolean;
  playedUci: string;
  bestUci: string | null;
  topMovesUci?: string[];
  turn: 'w' | 'b';
  bestWinPctWhiteBefore: number;
  secondBestWinPctWhiteBefore: number | null;
  winPctWhiteAfter: number;
  bestScoreTypeBefore: 'cp' | 'mate';
  secondBestScoreTypeBefore?: 'cp' | 'mate';
  afterScoreType: 'cp' | 'mate';
  bestScoreBefore?: number;
  secondBestScoreBefore?: number;
  afterScore?: number;
  hasEquivalentOutcome?: boolean;
  prevOpponentWinPctLoss?: number;
  missedTacticalOpportunity?: boolean;
  gaveTacticalOpportunity?: boolean;
  isPieceSacrifice: boolean;
  legalMoveCount?: number;
  inCheckBefore?: boolean;
  isCaptureOnPrevSquare?: boolean;
  isPromotion?: boolean;
}

const PIECE_WORTH: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Maximum immediate SEE gain (>= 2 pawns) the original mover can win back on another square
 * after the opponent captures on `excludedSquare`. Filters out normal counter-attacks
 * (e.g., leaving a rook attacked while counter-attacking the opponent's queen).
 */
function maxImmediateCounterSee(chessAfterOppCapture: Chess, excludedSquare: string): number {
  const counterTargets = new Set<string>();
  for (const m of chessAfterOppCapture.moves({ verbose: true })) {
    if (
      m.to !== excludedSquare &&
      m.captured &&
      m.captured !== 'p' &&
      m.captured !== 'k'
    ) {
      counterTargets.add(m.to);
    }
  }
  let best = 0;
  for (const sq of counterTargets) {
    const see = computeSquareSee(chessAfterOppCapture, sq);
    if (see >= 2 && see > best) {
      best = see;
    }
  }
  return best;
}

/**
 * Compute net material loss on `targetSquare` after accounting for initial captured material
 * and any immediate counter-capture compensation on another square if the opponent takes.
 */
function getEffectiveSacrificeLoss(
  chessAfterMove: Chess,
  targetSquare: string,
  initialCapturedWorth: number
): number {
  const seeLoss = computeSquareSee(chessAfterMove, targetSquare);
  const netBeforeCounter = seeLoss - initialCapturedWorth;
  if (netBeforeCounter < 2) return netBeforeCounter;

  const oppCaptures = chessAfterMove
    .moves({ verbose: true })
    .filter((m) => m.to === targetSquare && m.captured);
  if (oppCaptures.length === 0) return netBeforeCounter;

  oppCaptures.sort((a, b) => {
    const wa = a.piece === 'k' ? 100 : (PIECE_WORTH[a.piece] ?? 0);
    const wb = b.piece === 'k' ? 100 : (PIECE_WORTH[b.piece] ?? 0);
    if (wa !== wb) return wa - wb;
    const pa = a.promotion ? (PIECE_WORTH[a.promotion] ?? 0) : 0;
    const pb = b.promotion ? (PIECE_WORTH[b.promotion] ?? 0) : 0;
    return pb - pa;
  });

  const cheapest = oppCaptures[0];
  const afterOpp = new Chess(chessAfterMove.fen());
  const oppPlayed = afterOpp.move({
    from: cheapest.from,
    to: cheapest.to,
    promotion: cheapest.promotion,
  });
  if (!oppPlayed) return netBeforeCounter;

  const counterSee = maxImmediateCounterSee(afterOpp, targetSquare);
  return netBeforeCounter - counterSee;
}

/**
 * Detect whether a UCI move is a genuine non-pawn piece sacrifice:
 * either moving a piece onto a square where Static Exchange Evaluation (SEE) loses >= 2 pawns
 * net of whatever was captured and any immediate counter-attack compensation, or playing a move
 * that leaves another non-pawn piece en prise without immediate counter-capture compensation.
 */
export function detectPieceSacrifice(fenBefore: string, uciMove: string, turn: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved || chess.turn() === turn) return false;

    const capturedWorth = moved.captured ? (PIECE_WORTH[moved.captured] ?? 0) : 0;

    // 1. Direct sacrifice on the destination square
    if (moved.piece !== 'p' && moved.piece !== 'k') {
      if (getEffectiveSacrificeLoss(chess, to, capturedWorth) >= 2) {
        return true;
      }
    }

    // 2. Indirect ("left en prise") sacrifice on another square
    const otherTargets = new Set<string>();
    for (const cap of chess.moves({ verbose: true })) {
      if (
        cap.to !== to &&
        cap.captured &&
        cap.captured !== 'p' &&
        cap.captured !== 'k'
      ) {
        otherTargets.add(cap.to);
      }
    }

    for (const sq of otherTargets) {
      if (getEffectiveSacrificeLoss(chess, sq, capturedWorth) >= 2) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

/** Classify a played move using human-calibrated Expected Points loss, tactical signals, and outcome transitions. */
export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  if (input.isBook) return 'book';

  const delta = computeWinPctLoss(
    input.bestWinPctWhiteBefore,
    input.winPctWhiteAfter,
    input.turn
  );
  const bestMoverWin = getMoverWinPct(input.bestWinPctWhiteBefore, input.turn);
  const afterMoverWin = getMoverWinPct(input.winPctWhiteAfter, input.turn);
  const secondBestMoverWin =
    input.secondBestWinPctWhiteBefore !== null
      ? getMoverWinPct(input.secondBestWinPctWhiteBefore, input.turn)
      : null;
  const secondGap =
    input.secondBestWinPctWhiteBefore !== null
      ? computeWinPctLoss(
          input.bestWinPctWhiteBefore,
          input.secondBestWinPctWhiteBefore,
          input.turn
        )
      : null;
  const isBestMove = input.bestUci !== null && input.playedUci === input.bestUci;
  const isInTop3 = input.topMovesUci
    ? input.topMovesUci.slice(0, 3).includes(input.playedUci)
    : true;

  const bestMoverMateIn =
    input.bestScoreTypeBefore === 'mate'
      ? input.bestScoreBefore !== undefined
        ? input.turn === 'w'
          ? input.bestScoreBefore
          : -input.bestScoreBefore
        : bestMoverWin >= 90
          ? 1
          : bestMoverWin <= 10
            ? -1
            : 0
      : 0;
  const moverDeliveredMateOnBoard =
    input.afterScoreType === 'mate' && input.afterScore === 0 && afterMoverWin >= 99;
  const moverDeliveredMate = input.afterScoreType === 'mate' && afterMoverWin >= 99;
  const hadForcedMate = input.bestScoreTypeBefore === 'mate' && bestMoverWin >= 90;
  const stillHasForcedMate = input.afterScoreType === 'mate' && afterMoverWin >= 90;
  const hadOppForcedMate = input.bestScoreTypeBefore === 'mate' && bestMoverWin <= 10;
  const walkedIntoForcedMate =
    input.afterScoreType === 'mate' && afterMoverWin <= 10 && !hadOppForcedMate;

  const bestMoverCp =
    input.bestScoreTypeBefore === 'cp' &&
    input.bestScoreBefore !== undefined &&
    Number.isFinite(input.bestScoreBefore)
      ? input.turn === 'w'
        ? input.bestScoreBefore
        : -input.bestScoreBefore
      : null;
  const secondBestMoverCp =
    input.secondBestScoreTypeBefore === 'cp' &&
    input.secondBestScoreBefore !== undefined &&
    Number.isFinite(input.secondBestScoreBefore)
      ? input.turn === 'w'
        ? input.secondBestScoreBefore
        : -input.secondBestScoreBefore
      : null;

  if (input.legalMoveCount === 1) return 'best';

  const isMatingSacrifice = hadForcedMate && stillHasForcedMate;
  const isKnockoutSacrifice =
    bestMoverCp !== null &&
    secondBestMoverCp !== null &&
    secondBestMoverCp < 300 &&
    bestMoverCp - secondBestMoverCp >= 150;
  const notAlreadyTriviallyWinning = isMatingSacrifice
    ? secondBestMoverWin === null ||
      (input.secondBestScoreTypeBefore !== 'mate' && secondBestMoverWin < 92)
    : isKnockoutSacrifice ||
      (secondBestMoverWin !== null ? secondBestMoverWin < 82 : bestMoverWin < 82);

  if (
    input.isPieceSacrifice &&
    (isBestMove || delta <= 0.5) &&
    bestMoverWin >= 35 &&
    afterMoverWin >= 50 &&
    notAlreadyTriviallyWinning
  ) {
    return 'brilliant';
  }

  const isForcedForGreat =
    (input.legalMoveCount !== undefined && input.legalMoveCount <= 3) ||
    Boolean(input.inCheckBefore && input.legalMoveCount !== undefined && input.legalMoveCount <= 5);
  const isTrivialForGreat =
    Boolean(input.isCaptureOnPrevSquare) ||
    Boolean(input.isPromotion) ||
    moverDeliveredMateOnBoard;
  const isOnlyWinningMove =
    bestMoverWin >= 65 && secondBestMoverWin !== null && secondBestMoverWin <= 52;
  const isOnlySavingMove =
    bestMoverWin >= 45 && secondBestMoverWin !== null && secondBestMoverWin <= 30;

  if (
    isBestMove &&
    !isForcedForGreat &&
    !isTrivialForGreat &&
    secondGap !== null &&
    secondGap >= 25 &&
    afterMoverWin >= 45 &&
    (isOnlyWinningMove || isOnlySavingMove)
  ) {
    return 'great';
  }

  if (isBestMove || input.hasEquivalentOutcome || moverDeliveredMate || delta <= 0.5) {
    return 'best';
  }

  if (walkedIntoForcedMate && bestMoverWin >= 15) {
    return 'blunder';
  }

  if (
    (bestMoverWin >= 45 && afterMoverWin < 30 && delta >= 18) ||
    (bestMoverWin >= 70 && afterMoverWin < 35 && delta >= 18)
  ) {
    return 'blunder';
  }

  if (hadForcedMate && !stillHasForcedMate) {
    if (afterMoverWin < 40) return 'blunder';
    const isShortMate = bestMoverMateIn > 0 && bestMoverMateIn <= 3;
    if (afterMoverWin < 85 || delta >= 10 || (isShortMate && afterMoverWin < 92)) {
      return 'miss';
    }
  }

  if (delta >= 10 && afterMoverWin >= 40) {
    if (
      (input.missedTacticalOpportunity && bestMoverWin >= 58) ||
      ((input.prevOpponentWinPctLoss ?? 0) >= 15 && bestMoverWin >= 65) ||
      (secondGap !== null && secondGap >= 15 && bestMoverWin >= 65)
    ) {
      return 'miss';
    }
  }

  if (delta >= 20) return 'blunder';
  if (delta >= 15 && bestMoverWin >= 45 && afterMoverWin < 28) return 'blunder';
  if (delta >= 15 && input.gaveTacticalOpportunity && afterMoverWin < 38) return 'blunder';
  if (delta >= 10) return 'mistake';
  if (delta >= 5 || (!isInTop3 && delta >= 3.5)) return 'inaccuracy';
  if (delta >= 2 || (!isInTop3 && delta >= 1.5)) return 'good';
  return 'excellent';
}
