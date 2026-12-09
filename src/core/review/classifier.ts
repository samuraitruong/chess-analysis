import { Chess } from 'chess.js';
import type { MoveClassification } from '../chess/types';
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
  afterScoreType: 'cp' | 'mate';
  bestScoreBefore?: number;
  afterScore?: number;
  hasEquivalentOutcome?: boolean;
  prevOpponentWinPctLoss?: number;
  missedTacticalOpportunity?: boolean;
  gaveTacticalOpportunity?: boolean;
  isPieceSacrifice: boolean;
  legalMoveCount?: number;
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
 * Detect whether a UCI move is a genuine non-pawn piece sacrifice:
 * either the destination square is undefended after an opponent capture,
 * or the opponent can capture with a strictly cheaper piece (e.g. pawn/minor vs rook/queen)
 * for a net material loss of at least 2 pawns.
 */
export function detectPieceSacrifice(fenBefore: string, uciMove: string, turn: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved || chess.turn() === turn) return false;
    // Only consider non-pawn, non-king sacrifices (N/B/R/Q)
    if (moved.piece === 'p' || moved.piece === 'k') return false;

    const capturedWorth = moved.captured ? PIECE_WORTH[moved.captured] : 0;
    const movedWorth = PIECE_WORTH[moved.piece];
    if (movedWorth - capturedWorth < 2) return false;

    const oppCaptures = chess.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    if (oppCaptures.length === 0) return false;

    // Pick opponent's cheapest legal capture on `to` (king treated as high unless square is undefended)
    const sortedCaptures = [...oppCaptures].sort((a, b) => {
      const wa = a.piece === 'k' ? 100 : PIECE_WORTH[a.piece];
      const wb = b.piece === 'k' ? 100 : PIECE_WORTH[b.piece];
      return wa - wb;
    });
    const cheapest = sortedCaptures[0];
    const cheapestWorth = cheapest.piece === 'k' ? 100 : PIECE_WORTH[cheapest.piece];

    // Simulate opponent's cheapest recapture and check if mover can recapture on `to`
    const afterOpp = new Chess(chess.fen());
    const oppPlayed = afterOpp.move({ from: cheapest.from, to: cheapest.to, promotion: cheapest.promotion });
    if (!oppPlayed) return false;

    const moverRecaptures = afterOpp.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    const isUndefended = moverRecaptures.length === 0;

    if (isUndefended) {
      // Opponent wins the piece outright (minus whatever was initially captured)
      return movedWorth - capturedWorth >= 2;
    }

    // Even if defended, it's a sacrifice if opponent's cheapest attacker is strictly cheaper
    // (e.g. Rook/Queen placed where a pawn/minor can take it, net loss >= 2)
    return cheapestWorth < 100 && movedWorth - capturedWorth - cheapestWorth >= 2;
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
  const moverDeliveredMate = input.afterScoreType === 'mate' && afterMoverWin >= 99;
  const hadForcedMate = input.bestScoreTypeBefore === 'mate' && bestMoverWin >= 90;
  const stillHasForcedMate = input.afterScoreType === 'mate' && afterMoverWin >= 90;
  const hadOppForcedMate = input.bestScoreTypeBefore === 'mate' && bestMoverWin <= 10;
  const walkedIntoForcedMate =
    input.afterScoreType === 'mate' && afterMoverWin <= 10 && !hadOppForcedMate;

  if (
    input.isPieceSacrifice &&
    (isBestMove || delta <= 0.5) &&
    bestMoverWin < 82 &&
    bestMoverWin >= 35 &&
    afterMoverWin >= 50
  ) {
    return 'brilliant';
  }

  if (input.legalMoveCount === 1) return 'best';

  const isForced = input.legalMoveCount !== undefined && input.legalMoveCount <= 2;
  if (
    isBestMove &&
    !isForced &&
    secondGap !== null &&
    secondGap >= 20 &&
    bestMoverWin >= 35 &&
    bestMoverWin < 86 &&
    afterMoverWin >= 45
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
