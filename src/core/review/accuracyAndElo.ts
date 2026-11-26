import type { MoveClassification } from '../chess/types';
import type { ClassificationCounts, GamePhase, MoveReview, PhaseAccuracy, SideReviewStats } from './types';

/** Create a zero-initialized count map for every move classification. */
export function emptyClassificationCounts(): ClassificationCounts {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/** Convert win-percentage loss into a 0..100 move accuracy score using the Lichess-style curve. */
export function computeMoveAccuracy(winPctLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, winPctLoss)) - 3.1669;
  return Math.max(0, Math.min(100, Number(raw.toFixed(2))));
}

/** Determine game phase from opening book status, ply count, and remaining non-king material. */
export function detectGamePhase(fen: string, ply: number, isBook: boolean): GamePhase {
  if (isBook || ply <= 16) {
    return 'opening';
  }
  const placement = fen.split(' ')[0] ?? '';
  let nonKingMaterial = 0;
  const weights: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (lower in weights) nonKingMaterial += weights[lower];
  }
  return nonKingMaterial <= 26 ? 'endgame' : 'middlegame';
}

/** Estimate performance Elo in [400, 2900] rounded to 25 from accuracy, ACPL, and blunder rate. */
export function estimatePerformanceElo(
  accuracy: number,
  acpl: number,
  blunderRate: number,
  opponentElo?: number
): number {
  // Combine accuracy curve with ACPL penalty and blunder damping
  const clampedAcc = Math.max(10, Math.min(99.5, accuracy));
  const accComponent = 350 + 25.2 * clampedAcc + 0.08 * Math.pow(Math.max(0, clampedAcc - 60), 2);
  const acplPenalty = Math.min(600, acpl * 2.2);
  const blunderPenalty = blunderRate * 450;

  let rawElo = accComponent - acplPenalty * 0.18 - blunderPenalty * 0.25;
  if (opponentElo && Number.isFinite(opponentElo) && opponentElo >= 300 && opponentElo <= 3200) {
    rawElo = rawElo * 0.8 + opponentElo * 0.2;
  }

  const rounded = Math.round(rawElo / 25) * 25;
  return Math.max(400, Math.min(2900, rounded));
}

function averageAccuracy(items: MoveReview[]): number | null {
  if (items.length < 2) return null;
  const sum = items.reduce((acc, m) => acc + m.accuracy, 0);
  return Number((sum / items.length).toFixed(1));
}

/** Aggregate accuracy, ACPL, estimated Elo, classification counts, and phase accuracy for one side. */
export function computeSideStats(
  allReviews: MoveReview[],
  turn: 'w' | 'b',
  opponentElo?: number
): SideReviewStats {
  const sideMoves = allReviews.filter((m) => m.turn === turn);
  const counts = emptyClassificationCounts();
  for (const m of sideMoves) {
    counts[m.classification] += 1;
  }

  const scoredMoves = sideMoves.filter((m) => m.classification !== 'book');
  const pool = scoredMoves.length > 0 ? scoredMoves : sideMoves;

  const accuracy =
    pool.length === 0
      ? 100
      : Number((pool.reduce((s, m) => s + m.accuracy, 0) / pool.length).toFixed(1));

  const acpl =
    pool.length === 0
      ? 0
      : Number(
          (pool.reduce((s, m) => s + Math.min(150, m.cpLoss), 0) / pool.length).toFixed(1)
        );

  const blunderRate = pool.length === 0 ? 0 : counts.blunder / pool.length;

  const phases: PhaseAccuracy = {
    opening: averageAccuracy(sideMoves.filter((m) => m.phase === 'opening')),
    middlegame: averageAccuracy(sideMoves.filter((m) => m.phase === 'middlegame')),
    endgame: averageAccuracy(sideMoves.filter((m) => m.phase === 'endgame')),
  };

  return {
    accuracy,
    acpl,
    estimatedElo: estimatePerformanceElo(accuracy, acpl, blunderRate, opponentElo),
    counts,
    phases,
  };
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; symbol: string; color: string; bg: string }
> = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: '#2dd4bf', bg: 'bg-teal-500' },
  great: { label: 'Great', symbol: '!', color: '#38bdf8', bg: 'bg-sky-500' },
  best: { label: 'Best', symbol: '★', color: '#4ade80', bg: 'bg-emerald-500' },
  excellent: { label: 'Excellent', symbol: '✓', color: '#86efac', bg: 'bg-emerald-600' },
  good: { label: 'Good', symbol: '○', color: '#a3e635', bg: 'bg-lime-600' },
  book: { label: 'Book', symbol: '📖', color: '#c084fc', bg: 'bg-amber-700' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#facc15', bg: 'bg-yellow-500' },
  mistake: { label: 'Mistake', symbol: '?', color: '#fb923c', bg: 'bg-orange-500' },
  miss: { label: 'Miss', symbol: '×', color: '#f87171', bg: 'bg-rose-500' },
  blunder: { label: 'Blunder', symbol: '??', color: '#ef4444', bg: 'bg-red-600' },
};
