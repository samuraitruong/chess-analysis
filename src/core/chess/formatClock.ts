/**
 * Formats a raw PGN `[%clk ...]` string for compact UI display.
 * Omits zero day and hour prefixes (e.g. `0.00:33:33` or `0:59:10` -> `33:33` / `59:10`).
 */
export function formatClock(rawClock: string): string {
  const trimmed = rawClock.trim();
  if (!trimmed) return '';

  // Chess.com style: D.HH:MM:SS(.f) e.g. 0.00:33:33 or 2.03:04:05
  const dayMatch = trimmed.match(/^(\d+)\.(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (dayMatch) {
    const days = Number(dayMatch[1]);
    const hours = Number(dayMatch[2]);
    const mm = dayMatch[3];
    const ss = dayMatch[4];
    if (days > 0) {
      return `${days}d ${String(hours).padStart(2, '0')}:${mm}:${ss}`;
    }
    if (hours > 0) {
      return `${hours}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }

  // Standard PGN style: H:MM:SS(.f) e.g. 0:59:10 or 1:05:20
  const hmsMatch = trimmed.match(/^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (hmsMatch) {
    const hours = Number(hmsMatch[1]);
    const mm = hmsMatch[2];
    const ss = hmsMatch[3];
    if (hours > 0) {
      return `${hours}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }

  return trimmed;
}
