import { describe, expect, it } from 'vitest';
import {
  appendOrFocusMove,
  computeMaterialSummary,
  createTreeFromFen,
  deleteVariation,
  exportTreeToPgn,
  getMainLineIds,
  getPathToNode,
  promoteVariation,
} from '../variationTree';

describe('variationTree', () => {
  it('appends main line moves and branches variations cleanly', () => {
    let tree = createTreeFromFen();
    const r1 = appendOrFocusMove(tree, tree.rootId, 'e4')!;
    tree = r1.tree;
    const r2 = appendOrFocusMove(tree, r1.nodeId, 'e5')!;
    tree = r2.tree;
    const r3 = appendOrFocusMove(tree, r1.nodeId, 'c5')!;
    tree = r3.tree;

    // Replaying existing move focuses existing node instead of duplicating
    const dup = appendOrFocusMove(tree, r1.nodeId, 'c5')!;
    expect(dup.nodeId).toBe(r3.nodeId);
    expect(dup.tree.nodes[r1.nodeId].childrenIds).toEqual([r2.nodeId, r3.nodeId]);
    expect(getMainLineIds(tree)).toEqual([tree.rootId, r1.nodeId, r2.nodeId]);

    // Promote Sicilian sideline to main line
    const promoted = promoteVariation(tree, r3.nodeId);
    expect(promoted.nodes[r1.nodeId].childrenIds).toEqual([r3.nodeId, r2.nodeId]);
    expect(getMainLineIds(promoted)).toEqual([promoted.rootId, r1.nodeId, r3.nodeId]);
    expect(getPathToNode(promoted, r3.nodeId)).toEqual([promoted.rootId, r1.nodeId, r3.nodeId]);
  });

  it('deletes a variation subtree and returns parent fallback', () => {
    let tree = createTreeFromFen();
    const m1 = appendOrFocusMove(tree, tree.rootId, 'd4')!;
    tree = m1.tree;
    const m2 = appendOrFocusMove(tree, m1.nodeId, 'd5')!;
    tree = m2.tree;
    const alt = appendOrFocusMove(tree, m1.nodeId, 'Nf6')!;
    tree = alt.tree;
    const alt2 = appendOrFocusMove(tree, alt.nodeId, 'c4')!;
    tree = alt2.tree;

    const deleted = deleteVariation(tree, alt.nodeId);
    expect(deleted.fallbackNodeId).toBe(m1.nodeId);
    expect(deleted.tree.nodes[alt.nodeId]).toBeUndefined();
    expect(deleted.tree.nodes[alt2.nodeId]).toBeUndefined();
    expect(deleted.tree.nodes[m1.nodeId].childrenIds).toEqual([m2.nodeId]);
  });

  it('exports PGN with variations and headers', () => {
    let tree = createTreeFromFen(undefined, { White: 'Alice', Black: 'Bob', Result: '*' });
    const e4 = appendOrFocusMove(tree, tree.rootId, 'e4')!;
    tree = e4.tree;
    const e5 = appendOrFocusMove(tree, e4.nodeId, 'e5')!;
    tree = e5.tree;
    const c5 = appendOrFocusMove(tree, e4.nodeId, 'c5')!;
    tree = c5.tree;

    const pgn = exportTreeToPgn(tree);
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('1. e4 e5 (1... c5)');
  });

  it('computes captured pieces and material advantage accurately', () => {
    // Black missing queen and pawn after White captures them
    const fen = 'rnb1kbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const mat = computeMaterialSummary(fen);
    expect(mat.advantageWhite).toBe(10);
    expect(mat.capturedByWhite).toContain('q');
    expect(mat.capturedByWhite).toContain('p');
  });

  it('handles invalid moves, root deletion, and promotion no-ops safely', () => {
    const tree = createTreeFromFen();
    expect(appendOrFocusMove(tree, tree.rootId, 'e5')).toBeNull();
    expect(appendOrFocusMove(tree, 'nonexistent', 'e4')).toBeNull();
    expect(promoteVariation(tree, tree.rootId)).toBe(tree);
    const delRoot = deleteVariation(tree, tree.rootId);
    expect(delRoot.fallbackNodeId).toBe(tree.rootId);
    expect(delRoot.tree).toBe(tree);
  });
});
