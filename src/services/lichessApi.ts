import type { ImportedGameSummary } from './chessComApi';

interface LichessNdjsonGame {
  id: string;
  speed?: string;
  createdAt?: number;
  winner?: 'white' | 'black';
  status?: string;
  opening?: { eco?: string; name?: string };
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
  pgn?: string;
}

export async function fetchLichessUserGames(
  username: string,
  max: number = 25
): Promise<ImportedGameSummary[]> {
  const clean = username.trim();
  if (!clean) throw new Error('Please enter a Lichess username.');

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(clean)}?max=${max}&pgnInJson=true&opening=true`;
  const res = await fetch(url, {
    headers: { Accept: 'application/x-ndjson' },
  });

  if (res.status === 404) throw new Error(`Lichess user "${clean}" not found.`);
  if (res.status === 429) throw new Error('Lichess rate limit reached. Wait a moment and retry.');
  if (!res.ok) throw new Error(`Lichess request failed with HTTP ${res.status}.`);

  const text = await res.text();
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const games: ImportedGameSummary[] = [];

  for (const line of lines) {
    const g = JSON.parse(line) as LichessNdjsonGame;
    if (!g.pgn) continue;
    const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
    games.push({
      id: g.id,
      source: 'lichess',
      white: g.players?.white?.user?.name ?? 'White',
      black: g.players?.black?.user?.name ?? 'Black',
      whiteElo: g.players?.white?.rating !== undefined ? String(g.players.white.rating) : undefined,
      blackElo: g.players?.black?.rating !== undefined ? String(g.players.black.rating) : undefined,
      result,
      date: g.createdAt ? new Date(g.createdAt).toISOString().slice(0, 10) : '',
      timeControl: g.speed,
      opening: g.opening?.name,
      pgn: g.pgn,
      url: `https://lichess.org/${g.id}`,
    });
  }
  return games;
}
