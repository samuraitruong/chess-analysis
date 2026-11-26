import { Chess } from 'chess.js';
import type { MoveClassification } from '../chess/types';
import { computeWinPctLoss, getMoverWinPct } from './winProbability';

export interface ClassifyMoveInput {
  isBook: boolean;
  playedUci: string;
  bestUci: string | null;
  turn: 'w' | 'b';
  bestWinPctWhiteBefore: number;
  secondBestWinPctWhiteBefore: number | null;
  winPctWhiteAfter: number;
  bestScoreTypeBefore: 'cp' | 'mate';
  afterScoreType: 'cp' | 'mate';
  isPieceSacrifice: boolean;
}

const PIECE_WORTH: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/** Detect whether a UCI move leaves a non-pawn, non-king piece capturable at a net material deficit. */
export function detectPieceSacrifice(fenBefore: string, uciMove: string, turn: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved) return false;
    // Only consider non-pawn sacrifices (N/B/R/Q)
    if (moved.piece === 'p' || moved.piece === 'k') return false;

    const capturedWorth = moved.captured ? PIECE_WORTH[moved.captured] : 0;
    const movedWorth = PIECE_WORTH[moved.piece];

    // Check if opponent can capture on target square with lower or equal material gain
    const oppMoves = chess.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    if (oppMoves.length === 0) return false;

    const bestRecaptureValue = movedWorth - capturedWorth;
    return bestRecaptureValue >= 2 && chess.turn() !== turn;
  } catch {
    return false;
  }
}

/** Classify a played move using win-probability delta, sacrifice status, and alternative gaps. */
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

  if (
    input.isPieceSacrifice &&
    (isBestMove || delta <= 1.5) &&
    bestMoverWin < 90 &&
    afterMoverWin >= 45
  ) {
    return 'brilliant';
  }

  if (
    (isBestMove || delta <= 0.5) &&
    input.secondBestWinPctWhiteBefore !== null
  ) {
    const secondGap = computeWinPctLoss(
      input.bestWinPctWhiteBefore,
      input.secondBestWinPctWhiteBefore,
      input.turn
    );
    if (secondGap >= 12) {
      return 'great';
    }
  }

  if (isBestMove || delta <= 0.5) return 'best';

  if (
    (bestMoverWin >= 80 || input.bestScoreTypeBefore === 'mate') &&
    afterMoverWin < 65 &&
    afterMoverWin >= 40
  ) {
    return 'miss';
  }

  if (delta > 20) return 'blunder';
  if (delta > 10) return 'mistake';
  if (delta > 5) return 'inaccuracy';
  if (delta > 2) return 'good';
  return 'excellent';
}
