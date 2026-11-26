import { describe, expect, it } from 'vitest';
import { createTreeFromPgn, parseFenStrict } from '../pgnImport';
import { getMainLineIds } from '../variationTree';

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

  it('throws descriptive error on invalid PGN or FEN', () => {
    expect(() => createTreeFromPgn('1. e4 e9')).toThrow(/Invalid PGN/i);
    expect(() => parseFenStrict('not-a-fen')).toThrow(/Invalid FEN/i);
  });

  it('throws descriptive error on empty PGN or FEN', () => {
    expect(() => createTreeFromPgn('   ')).toThrow(/Invalid PGN/i);
    expect(() => parseFenStrict('   ')).toThrow(/Invalid FEN/i);
  });
});
