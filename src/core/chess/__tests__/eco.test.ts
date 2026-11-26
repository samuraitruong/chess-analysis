import { describe, expect, it } from 'vitest';
import { createTreeFromPgn } from '../pgnImport';
import { getMainLineIds } from '../variationTree';
import { detectGameOpening, lookupOpeningByFen } from '../eco';
import { RAW_ECO_ENTRIES } from '../ecoData';

describe('eco opening database', () => {
  it("identifies Ruy Lopez and Queen's Gambit positions by FEN", () => {
    const ruy = createTreeFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5');
    const ruyIds = getMainLineIds(ruy);
    const ruyEntry = lookupOpeningByFen(ruy.nodes[ruyIds[5]].fen);
    expect(ruyEntry?.eco).toMatch(/^C6/);
    expect(ruyEntry?.name).toContain('Ruy Lopez');

    const qgd = createTreeFromPgn('1. d4 d5 2. c4 e6');
    const qgdIds = getMainLineIds(qgd);
    const qgdEntry = lookupOpeningByFen(qgd.nodes[qgdIds[4]].fen);
    expect(qgdEntry?.eco).toMatch(/^D3/);
    expect(qgdEntry?.name).toContain("Queen's Gambit");
  });

  it('detects deepest opening match and lastBookPly in a full game', () => {
    const tree = createTreeFromPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. h3');
    const nodes = getMainLineIds(tree).map((id) => tree.nodes[id]);
    const detected = detectGameOpening(nodes);
    expect(detected).not.toBeNull();
    expect(detected!.eco).toBe('B90');
    expect(detected!.name).toContain('Najdorf');
    expect(detected!.lastBookPly).toBe(10); // 5...a6
  });

  it('returns null for unknown positions and games with no book moves', () => {
    const offbeat = createTreeFromPgn('1. h4 a5 2. h5 a4');
    const ids = getMainLineIds(offbeat);
    expect(lookupOpeningByFen(offbeat.nodes[ids[1]].fen)).toBeNull();

    const nodes = ids.map((id) => offbeat.nodes[id]);
    expect(detectGameOpening(nodes)).toBeNull();
  });

  it('recognizes openings reached via transposition', () => {
    // 1. d4 e6 2. c4 d5 transposes to Queen's Gambit Declined (1. d4 d5 2. c4 e6)
    const transposed = createTreeFromPgn('1. d4 e6 2. c4 d5');
    const ids = getMainLineIds(transposed);
    const entry = lookupOpeningByFen(transposed.nodes[ids[4]].fen);
    expect(entry?.eco).toBe('D30');
    expect(entry?.name).toBe("Queen's Gambit Declined");
  });

  it('indexes every bundled ECO entry without parse errors or collisions', () => {
    for (const raw of RAW_ECO_ENTRIES) {
      const tree = createTreeFromPgn(raw.moves);
      const ids = getMainLineIds(tree);
      const leaf = tree.nodes[ids[ids.length - 1]];
      const entry = lookupOpeningByFen(leaf.fen);
      expect(entry).not.toBeNull();
      expect(entry!.eco).toBe(raw.eco);
      expect(entry!.name).toBe(raw.name);
      expect(entry!.ply).toBe(leaf.ply);
    }
  });
});
