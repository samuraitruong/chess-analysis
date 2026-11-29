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

/** Convert win-percentage loss into a 0..100 move accuracy score using the standard CAPS exponential curve. */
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

const ACCURACY_ELO_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [15, 400],
  [50, 700],
  [70, 1300],
  [80, 1750],
  [90, 2300],
  [97, 2750],
  [100, 2900],
];

const ACPL_ELO_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 2850],
  [10, 2600],
  [18, 2300],
  [35, 1750],
  [55, 1300],
  [120, 700],
  [200, 400],
];

/** Piecewise linear interpolation over sorted [x, y] anchor points, clamped to endpoints. */
function interpolatePiecewise(
  value: number,
  anchors: ReadonlyArray<readonly [number, number]>
): number {
  if (value <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (value >= last[0]) return last[1];

  for (let i = 0; i < anchors.length - 1; i++) {
    const [x0, y0] = anchors[i];
    const [x1, y1] = anchors[i + 1];
    if (value >= x0 && value <= x1) {
      const t = (value - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return last[1];
}

/** Estimate performance Elo in [400, 2900] rounded to 25 from accuracy, ACPL, and error rates. */
export function estimatePerformanceElo(
  accuracy: number,
  acpl: number,
  blunderRate: number,
  opponentElo?: number,
  mistakeRate = 0,
  inaccuracyRate = 0
): number {
  const safeAcc = Number.isFinite(accuracy) ? Math.max(0, Math.min(100, accuracy)) : 50;
  const safeAcpl = Number.isFinite(acpl) ? Math.max(0, acpl) : 50;
  const safeBlunderRate = Number.isFinite(blunderRate)
    ? Math.max(0, Math.min(1, blunderRate))
    : 0;
  const safeMistakeRate = Number.isFinite(mistakeRate)
    ? Math.max(0, Math.min(1, mistakeRate))
    : 0;
  const safeInaccuracyRate = Number.isFinite(inaccuracyRate)
    ? Math.max(0, Math.min(1, inaccuracyRate))
    : 0;

  const accElo = interpolatePiecewise(safeAcc, ACCURACY_ELO_ANCHORS);
  const acplElo = interpolatePiecewise(safeAcpl, ACPL_ELO_ANCHORS);
  let rawElo =
    accElo * 0.7 +
    acplElo * 0.3 -
    safeBlunderRate * 450 -
    safeMistakeRate * 350 -
    safeInaccuracyRate * 150;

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

  const blunderRate = pool.length === 0 ? 0 : counts.blunder / pool.length;
  const mistakeRate = pool.length === 0 ? 0 : (counts.mistake + counts.miss) / pool.length;
  const inaccuracyRate = pool.length === 0 ? 0 : counts.inaccuracy / pool.length;

  const rawAccuracy =
    pool.length === 0
      ? 100
      : pool.reduce((s, m) => s + m.accuracy, 0) / pool.length;
  const qualityPenalty = blunderRate * 45 + mistakeRate * 20 + inaccuracyRate * 8;
  const accuracy = Number(Math.max(0, rawAccuracy - qualityPenalty).toFixed(1));

  const acpl =
    pool.length === 0
      ? 0
      : Number(
          (pool.reduce((s, m) => s + Math.min(350, m.cpLoss), 0) / pool.length).toFixed(1)
        );

  const phases: PhaseAccuracy = {
    opening: averageAccuracy(sideMoves.filter((m) => m.phase === 'opening')),
    middlegame: averageAccuracy(sideMoves.filter((m) => m.phase === 'middlegame')),
    endgame: averageAccuracy(sideMoves.filter((m) => m.phase === 'endgame')),
  };

  return {
    accuracy,
    acpl,
    estimatedElo: estimatePerformanceElo(
      accuracy,
      acpl,
      blunderRate,
      opponentElo,
      mistakeRate,
      inaccuracyRate
    ),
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
