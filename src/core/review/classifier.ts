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

/** Classify a played move using win-probability delta, strict sacrifice status, and alternative gaps. */
export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  if (input.isBook) return 'book';

  const delta = computeWinPctLoss(
    input.bestWinPctWhiteBefore,
    input.winPctWhiteAfter,
    input.turn
  );
  const bestMoverWin = getMoverWinPct(input.bestWinPctWhiteBefore, input.turn);
  const afterMoverWin = getMoverWinPct(input.winPctWhiteAfter, input.turn);
  const isBestMove = input.bestUci !== null && input.playedUci === input.bestUci;
  const isInTop3 = input.topMovesUci
    ? input.topMovesUci.slice(0, 3).includes(input.playedUci)
    : true;

  if (
    input.isPieceSacrifice &&
    (isBestMove || delta <= 0.3) &&
    bestMoverWin < 82 &&
    bestMoverWin >= 35 &&
    afterMoverWin >= 50
  ) {
    return 'brilliant';
  }

  const isForced = input.legalMoveCount !== undefined && input.legalMoveCount <= 2;
  if (input.legalMoveCount === 1) return 'best';

  if (
    isBestMove &&
    !isForced &&
    input.secondBestWinPctWhiteBefore !== null &&
    bestMoverWin >= 35 &&
    bestMoverWin < 86 &&
    afterMoverWin >= 45
  ) {
    const secondGap = computeWinPctLoss(
      input.bestWinPctWhiteBefore,
      input.secondBestWinPctWhiteBefore,
      input.turn
    );
    if (secondGap >= 20) {
      return 'great';
    }
  }

  if (isBestMove || delta <= 0.3) return 'best';

  const hadForcedMate = input.bestScoreTypeBefore === 'mate' && bestMoverWin >= 90;
  const brokeForcedMate =
    hadForcedMate && (input.afterScoreType !== 'mate' || afterMoverWin < 50);
  if (brokeForcedMate) {
    return 'miss';
  }
  if (bestMoverWin >= 72 && afterMoverWin >= 42 && delta >= 8) {
    return 'miss';
  }

  if (delta >= 18) return 'blunder';
  if (delta >= 8) return 'mistake';
  if (delta >= 3) return 'inaccuracy';
  if (!isInTop3 && delta > 2) return 'inaccuracy';
  if (delta > 1.2 || (!isInTop3 && delta > 0.8)) return 'good';
  return 'excellent';
}
