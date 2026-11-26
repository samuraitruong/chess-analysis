import { Chess } from 'chess.js';
import type { GameHeaders, VariationTree } from './types';
import { appendOrFocusMove, createTreeFromFen, STANDARD_FEN } from './variationTree';

/** Validates and normalizes a FEN string, throwing a descriptive error on invalid input. */
export function parseFenStrict(fen: string): string {
  const trimmed = fen.trim();
  if (!trimmed) {
    throw new Error('Invalid FEN: input is empty.');
  }
  try {
    const chess = new Chess(trimmed);
    return chess.fen();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Malformed FEN string';
    throw new Error(`Invalid FEN: ${msg}`);
  }
}

/** Parses a PGN string into an immutable VariationTree, preserving headers and move comments. */
export function createTreeFromPgn(pgn: string): VariationTree {
  const trimmed = pgn.trim();
  if (!trimmed) {
    throw new Error('Invalid PGN: input is empty.');
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to parse PGN moves';
    throw new Error(`Invalid PGN: ${msg}`);
  }

  const rawHeaders = chess.getHeaders();
  const headers: GameHeaders = {};
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (typeof val === 'string') headers[key] = val;
  }

  const startFen = headers.FEN ? parseFenStrict(headers.FEN) : STANDARD_FEN;
  let tree = createTreeFromFen(startFen, headers);
  let cursorId = tree.rootId;

  const commentsByFen = new Map<string, string>();
  for (const entry of chess.getComments()) {
    commentsByFen.set(entry.fen, entry.comment);
  }

  const verboseMoves = chess.history({ verbose: true });
  for (const move of verboseMoves) {
    const res = appendOrFocusMove(tree, cursorId, {
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    if (!res) {
      throw new Error(`Invalid PGN: failed applying move ${move.san}`);
    }
    tree = res.tree;
    cursorId = res.nodeId;
    const node = tree.nodes[cursorId];
    const comment = commentsByFen.get(node.fen);
    if (comment) {
      tree = {
        ...tree,
        nodes: {
          ...tree.nodes,
          [cursorId]: { ...node, comment },
        },
      };
    }
  }

  return tree;
}
