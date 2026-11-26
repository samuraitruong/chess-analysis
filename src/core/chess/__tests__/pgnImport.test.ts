import { describe, expect, it } from 'vitest';
import { createTreeFromPgn, parseFenStrict, splitPgnGames } from '../pgnImport';
import { exportTreeToPgn, getMainLineIds } from '../variationTree';

describe('pgnImport', () => {
  it('parses standard PGN with headers, comments, and moves', () => {
    const pgn = `[Event "Test"]
[White "Carlsen"]
[Black "Nakamura"]
[WhiteElo "2830"]
[BlackElo "2790"]
[Result "1-0"]

1. e4 {King pawn} e5 2. Nf3 Nc6 3. Bb5 1-0`;

    const tree = createTreeFromPgn(pgn);
    const ids = getMainLineIds(tree);
    expect(tree.headers.White).toBe('Carlsen');
    expect(tree.headers.WhiteElo).toBe('2830');
    expect(ids).toHaveLength(6); // root + 5 plies
    expect(tree.nodes[ids[1]].san).toBe('e4');
    expect(tree.nodes[ids[1]].comment).toBe('King pawn');
    expect(tree.nodes[ids[5]].san).toBe('Bb5');
  });

  it('parses Lichess-style PGN with multiple adjacent {} blocks, [%eval], [%clk], and NAGs', () => {
    const pgn = `[Event "Best In The West 2026"]
[White "Nguyen, Anh Kiet"]
[Black "Dragicevic, Domagoj"]
[Result "0-1"]
[TimeControl "60+30s"]

1. e4 { [%eval 0.18] [%clk 1:00:56] } 1... e5 { [%eval 0.22] [%clk 0:59:49] } 2. Nf3 { [%eval 0.18] [%clk 1:01:08] } 2... Nc6 { [%eval 0.22] [%clk 1:00:10] } 3. Bc4 { [%eval 0.07] [%clk 1:01:22] } 3... Nf6 { [%eval 0.22] [%clk 0:58:06] } 4. d3 { [%eval 0.09] [%clk 1:01:16] } 4... h6 { [%eval 0.37] [%clk 0:58:05] } 5. O-O { [%eval 0.15] [%clk 1:01:17] } 5... d6 { [%eval 0.36] [%clk 0:58:29] } 6. c3 { [%eval 0.18] [%clk 1:00:54] } 6... g5 { [%eval 0.34] [%clk 0:57:49] } 7. Nbd2 { [%eval 0.22] [%clk 0:58:27] } 7... Bg7 { [%eval 0.29] [%clk 0:58:07] } 8. b4 { [%eval 0.11] [%clk 0:57:39] } 8... O-O { [%eval 0.21] [%clk 0:57:26] } 9. Bb3 { [%eval 0.11] [%clk 0:56:41] } 9... d5 { [%eval 0.27] [%clk 0:49:07] } 10. Bb2 { [%eval 0.21] [%clk 0:49:47] } 10... Re8 { [%eval 0.26] [%clk 0:46:24] } 11. Qe2 { [%eval -0.21] [%clk 0:45:42] } 11... a5 { [%eval -0.24] [%clk 0:43:40] } 12. b5 { [%eval -0.28] [%clk 0:42:29] } 12... a4 { [%eval 0.05] [%clk 0:43:08] } 13. Bxd5? { [%eval -1.16] } { Mistake. bxc6 was best. } { [%clk 0:39:07] } 13... Nxd5 { [%eval -1.06] [%clk 0:42:22] } 0-1`;

    const tree = createTreeFromPgn(pgn);
    const ids = getMainLineIds(tree);
    expect(ids).toHaveLength(27); // root + 26 plies
    const bxd5 = tree.nodes[ids[25]];
    expect(bxd5.san).toBe('Bxd5');
    expect(bxd5.nag).toBe('?');
    expect(bxd5.clock).toBe('0:39:07');
    expect(bxd5.comment).toBe('Mistake. bxc6 was best.');

    const reExported = exportTreeToPgn(tree);
    expect(reExported).toContain('13. Bxd5?');
    expect(reExported).toContain('[%clk 0:39:07]');
    expect(reExported).toContain('Mistake. bxc6 was best.');
  });

  it('splits multi-game PGN text into selectable game summaries', () => {
    const multi = `[Event "Round 1"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 1-0

[Event "Round 2"]
[White "Carol"]
[Black "Dave"]
[Result "0-1"]

1. d4 d5 0-1`;

    const games = splitPgnGames(multi);
    expect(games).toHaveLength(2);
    expect(games[0].white).toBe('Alice');
    expect(games[0].result).toBe('1-0');
    expect(games[1].white).toBe('Carol');
    expect(games[1].result).toBe('0-1');
    expect(getMainLineIds(createTreeFromPgn(games[1].pgn))).toHaveLength(3);
  });

  it('throws descriptive error on invalid PGN or FEN', () => {
    expect(() => createTreeFromPgn('1. e4 e9')).toThrow(/Invalid PGN/i);
    expect(() => parseFenStrict('not-a-fen')).toThrow(/Invalid FEN/i);
  });

  it('throws descriptive error on empty PGN or FEN', () => {
    expect(() => createTreeFromPgn('   ')).toThrow(/Invalid PGN/i);
    expect(() => parseFenStrict('   ')).toThrow(/Invalid FEN/i);
  });
});
