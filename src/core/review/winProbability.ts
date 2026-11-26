/** Convert White-perspective win percentage to the side-to-move's win percentage. */
export function getMoverWinPct(whiteWinPct: number, turn: 'w' | 'b'): number {
  return turn === 'w' ? whiteWinPct : 100 - whiteWinPct;
}

/** Compute non-negative win percentage loss for the mover between best and played outcomes. */
export function computeWinPctLoss(
  bestWhiteWinPct: number,
  afterWhiteWinPct: number,
  turn: 'w' | 'b'
): number {
  const bestMover = getMoverWinPct(bestWhiteWinPct, turn);
  const afterMover = getMoverWinPct(afterWhiteWinPct, turn);
  return Math.max(0, bestMover - afterMover);
}

/** Format a centipawn or mate score (from White's perspective) for display. */
export function formatEvalDisplay(scoreType: 'cp' | 'mate', score: number): string {
  if (scoreType === 'mate') {
    if (score === 0) return '#';
    return score > 0 ? `M${score}` : `-M${Math.abs(score)}`;
  }
  const pawns = score / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const formatted = pawns.toFixed(1);
  if (formatted === '0.0' || formatted === '-0.0') return '0.0';
  return pawns > 0 ? `+${formatted}` : formatted;
}
