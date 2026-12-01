import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchChessComArchives,
  fetchChessComMonthGames,
  fetchChessComRecentGames,
  formatChessComArchiveLabel,
} from '../chessComApi';
import { fetchLichessUserGames } from '../lichessApi';

describe('external game importers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses Chess.com archives and monthly games, and surfaces 404/429 errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/11'] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          games: [
            {
              url: 'https://www.chess.com/game/live/123',
              pgn: '[White "hikaru"]\n[Black "player2"]\n[Result "1-0"]\n\n1. e4 e5 1-0',
              time_control: '180',
              end_time: 1760000000,
              white: { username: 'hikaru', rating: 3100, result: 'win' },
              black: { username: 'player2', rating: 2900, result: 'checkmated' },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 404 });

    vi.stubGlobal('fetch', fetchMock);

    const archives = await fetchChessComArchives('hikaru');
    expect(archives).toHaveLength(1);

    const games = await fetchChessComMonthGames(archives[0]);
    expect(games).toHaveLength(1);
    expect(games[0].white).toBe('hikaru');
    expect(games[0].whiteElo).toBe('3100');

    await expect(fetchChessComArchives('nobody_here')).rejects.toThrow(/not found/i);
  });

  it('skips empty current-month Chess.com archives and falls back to previous months', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ games: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          games: [
            {
              url: 'https://www.chess.com/game/live/99',
              pgn: '[Result "1-0"]\n\n1. e4 e5 1-0',
              white: { username: 'samuraitruong', rating: 1800 },
              black: { username: 'opp', rating: 1790 },
            },
          ],
        }),
      });

    vi.stubGlobal('fetch', fetchMock);

    const archives = [
      'https://api.chess.com/pub/player/samuraitruong/games/2026/12',
      'https://api.chess.com/pub/player/samuraitruong/games/2026/11',
    ];
    expect(formatChessComArchiveLabel(archives[0])).toBe('2026-12');

    const result = await fetchChessComRecentGames(archives, 30);
    expect(result.games).toHaveLength(1);
    expect(result.activeArchiveUrl).toBe(archives[1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('surfaces Chess.com 429 rate limit errors and reverses archive/game order', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          archives: [
            'https://api.chess.com/pub/player/hikaru/games/2026/10',
            'https://api.chess.com/pub/player/hikaru/games/2026/11',
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          games: [
            {
              url: 'https://www.chess.com/game/live/1',
              pgn: '[Result "0-1"]\n\n1. d4 d5 0-1',
              white: { username: 'a' },
              black: { username: 'b' },
            },
            {
              url: 'https://www.chess.com/game/live/2',
              // missing pgn should be filtered out
              white: { username: 'c' },
              black: { username: 'd' },
            },
            {
              url: 'https://www.chess.com/game/live/3',
              pgn: '[Result "1/2-1/2"]\n\n1. c4 c5 1/2-1/2',
              white: { username: 'e', rating: 2500 },
              black: { username: 'f', rating: 2490 },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 429 });

    vi.stubGlobal('fetch', fetchMock);

    const archives = await fetchChessComArchives('  Hikaru ');
    expect(archives).toEqual([
      'https://api.chess.com/pub/player/hikaru/games/2026/11',
      'https://api.chess.com/pub/player/hikaru/games/2026/10',
    ]);

    const games = await fetchChessComMonthGames(archives[0]);
    expect(games).toHaveLength(2);
    expect(games[0].id).toBe('https://www.chess.com/game/live/3');
    expect(games[0].result).toBe('1/2-1/2');
    expect(games[1].id).toBe('https://www.chess.com/game/live/1');

    await expect(fetchChessComArchives('hikaru')).rejects.toThrow(/rate limit/i);
    await expect(fetchChessComArchives('   ')).rejects.toThrow(/username/i);
  });

  it('parses Lichess NDJSON game stream', async () => {
    const ndjson = [
      JSON.stringify({
        id: 'abc123',
        speed: 'blitz',
        createdAt: 1760000000000,
        winner: 'white',
        opening: { name: 'Sicilian Defense' },
        players: {
          white: { user: { name: 'DrNykterstein' }, rating: 3200 },
          black: { user: { name: 'Opponent' }, rating: 3000 },
        },
        pgn: '[White "DrNykterstein"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 c5 1-0',
      }),
    ].join('\n');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => ndjson,
      })
    );

    const games = await fetchLichessUserGames('DrNykterstein', 10);
    expect(games).toHaveLength(1);
    expect(games[0].opening).toBe('Sicilian Defense');
    expect(games[0].result).toBe('1-0');
  });

  it('handles Lichess 404/429 errors, empty username, and draws', async () => {
    const drawLine = JSON.stringify({
      id: 'draw1',
      speed: 'rapid',
      createdAt: 1760000000000,
      players: {
        white: { user: { name: 'Alice' } },
        black: { user: { name: 'Bob' } },
      },
      pgn: '[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2',
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => `${drawLine}\n\n` })
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: false, status: 429 });

    vi.stubGlobal('fetch', fetchMock);

    const games = await fetchLichessUserGames('Alice');
    expect(games).toHaveLength(1);
    expect(games[0].result).toBe('1/2-1/2');
    expect(games[0].url).toBe('https://lichess.org/draw1');

    await expect(fetchLichessUserGames('missing_user')).rejects.toThrow(/not found/i);
    await expect(fetchLichessUserGames('Alice')).rejects.toThrow(/rate limit/i);
    await expect(fetchLichessUserGames('  ')).rejects.toThrow(/username/i);
  });
});
