export interface ImportedGameSummary {
  id: string;
  source: 'chesscom' | 'lichess';
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  date: string;
  timeControl?: string;
  opening?: string;
  pgn: string;
  url?: string;
}

function handleApiStatus(status: number, platform: string, username?: string): never {
  if (status === 404) {
    throw new Error(`${platform} user "${username ?? ''}" not found.`);
  }
  if (status === 429) {
    throw new Error(`${platform} rate limit reached. Please wait a moment and try again.`);
  }
  throw new Error(`${platform} request failed with HTTP ${status}.`);
}

export async function fetchChessComArchives(username: string): Promise<string[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) throw new Error('Please enter a Chess.com username.');
  const res = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`);
  if (!res.ok) handleApiStatus(res.status, 'Chess.com', clean);
  const data = (await res.json()) as { archives?: string[] };
  return (data.archives ?? []).slice().reverse();
}

export async function fetchChessComMonthGames(archiveUrl: string): Promise<ImportedGameSummary[]> {
  const res = await fetch(archiveUrl);
  if (!res.ok) handleApiStatus(res.status, 'Chess.com');
  const data = (await res.json()) as {
    games?: Array<{
      url?: string;
      pgn?: string;
      time_control?: string;
      end_time?: number;
      white?: { username?: string; rating?: number; result?: string };
      black?: { username?: string; rating?: number; result?: string };
    }>;
  };

  const games: ImportedGameSummary[] = [];
  const reversed = (data.games ?? []).slice().reverse();

  for (let idx = 0; idx < reversed.length; idx++) {
    const g = reversed[idx];
    if (!g.pgn) continue;
    const resultMatch = g.pgn.match(/\[Result "([^"]+)"\]/);
    const dateStr = g.end_time ? new Date(g.end_time * 1000).toISOString().slice(0, 10) : '';
    games.push({
      id: g.url ?? `cc_${idx}`,
      source: 'chesscom',
      white: g.white?.username ?? 'White',
      black: g.black?.username ?? 'Black',
      whiteElo: g.white?.rating !== undefined ? String(g.white.rating) : undefined,
      blackElo: g.black?.rating !== undefined ? String(g.black.rating) : undefined,
      result: resultMatch?.[1] ?? '*',
      date: dateStr,
      timeControl: g.time_control,
      pgn: g.pgn,
      url: g.url,
    });
  }

  return games;
}

/** Formats a Chess.com archive URL (`.../games/YYYY/MM`) as `YYYY-MM`. */
export function formatChessComArchiveLabel(archiveUrl: string): string {
  const match = archiveUrl.match(/\/games\/(\d{4})\/(\d{2})\/?$/);
  return match ? `${match[1]}-${match[2]}` : archiveUrl;
}

/**
 * Fetches recent games across Chess.com monthly archives (newest first) until `limit` games
 * are collected or `maxMonthsToScan` archives are checked, skipping empty current months.
 */
export async function fetchChessComRecentGames(
  archives: string[],
  limit = 30,
  maxMonthsToScan = 6
): Promise<{ games: ImportedGameSummary[]; activeArchiveUrl: string | null }> {
  const collected: ImportedGameSummary[] = [];
  let firstNonEmptyArchive: string | null = null;
  const scanCount = Math.min(archives.length, maxMonthsToScan);

  for (let i = 0; i < scanCount; i++) {
    const archiveUrl = archives[i];
    const monthGames = await fetchChessComMonthGames(archiveUrl);
    if (monthGames.length > 0 && !firstNonEmptyArchive) {
      firstNonEmptyArchive = archiveUrl;
    }
    collected.push(...monthGames);
    if (collected.length >= limit) {
      break;
    }
  }

  return {
    games: collected.slice(0, limit),
    activeArchiveUrl: firstNonEmptyArchive ?? archives[0] ?? null,
  };
}
