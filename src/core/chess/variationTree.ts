import { Chess } from 'chess.js';
import type { GameHeaders, MaterialSummary, MoveNode, VariationTree } from './types';

export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let nodeSeq = 0;
function nextNodeId(): string {
  nodeSeq += 1;
  return `n_${Date.now().toString(36)}_${nodeSeq.toString(36)}`;
}

/** Creates an empty variation tree rooted at the given FEN (defaults to standard start). */
export function createTreeFromFen(
  fen: string = STANDARD_FEN,
  headers: GameHeaders = {}
): VariationTree {
  const chess = new Chess(fen);
  const normalizedFen = chess.fen();
  const sideToMove = chess.turn();
  const fullMove = Number(normalizedFen.split(' ')[5] ?? '1');
  const rootId = 'root';

  const nextHeaders: GameHeaders = { ...headers };
  if (normalizedFen !== STANDARD_FEN && !nextHeaders.FEN) {
    nextHeaders.FEN = normalizedFen;
  }

  return {
    rootId,
    headers: nextHeaders,
    nodes: {
      [rootId]: {
        id: rootId,
        parentId: null,
        childrenIds: [],
        ply: 0,
        // Root represents the state before the first move; store prior half-move turn so
        // White's first move increments moveNumber while Black's first move reuses fullMove.
        moveNumber: sideToMove === 'w' ? Math.max(0, fullMove - 1) : fullMove,
        turn: sideToMove === 'w' ? 'b' : 'w',
        san: '',
        uci: '',
        fen: normalizedFen,
      },
    },
  };
}

/** Plays a legal move under parentId, returning the existing child if already present. */
export function appendOrFocusMove(
  tree: VariationTree,
  parentId: string,
  moveInput: { from: string; to: string; promotion?: string } | string
): { tree: VariationTree; nodeId: string } | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;

  const chess = new Chess(parent.fen);
  let played;
  try {
    played = chess.move(moveInput);
  } catch {
    return null;
  }
  if (!played) return null;

  const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
  for (const childId of parent.childrenIds) {
    const child = tree.nodes[childId];
    if (child && child.uci === uci) {
      return { tree, nodeId: childId };
    }
  }

  const newId = nextNodeId();
  const ply = parent.ply + 1;
  const moveNumber =
    played.color === 'w'
      ? parent.turn === 'b'
        ? parent.moveNumber + 1
        : parent.moveNumber
      : parent.moveNumber;
  const newNode: MoveNode = {
    id: newId,
    parentId,
    childrenIds: [],
    ply,
    moveNumber: Math.max(1, moveNumber),
    turn: played.color,
    san: played.san,
    uci,
    fen: chess.fen(),
  };

  return {
    nodeId: newId,
    tree: {
      ...tree,
      nodes: {
        ...tree.nodes,
        [parentId]: {
          ...parent,
          childrenIds: [...parent.childrenIds, newId],
        },
        [newId]: newNode,
      },
    },
  };
}

/** Updates or clears the text comment on nodeId immutably. */
export function setNodeComment(
  tree: VariationTree,
  nodeId: string,
  comment: string
): VariationTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const trimmed = comment.trim();
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        comment: trimmed ? trimmed : undefined,
      },
    },
  };
}

/** Updates or clears the NAG annotation symbol (e.g. '!', '?', '!!', '?!') on nodeId immutably. */
export function setNodeNag(
  tree: VariationTree,
  nodeId: string,
  nag?: string
): VariationTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const clean = nag?.trim();
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        nag: clean ? clean : undefined,
      },
    },
  };
}

/** Moves nodeId to index 0 of its parent's children, making it the primary continuation. */
export function promoteVariation(tree: VariationTree, nodeId: string): VariationTree {
  const node = tree.nodes[nodeId];
  if (!node || !node.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  if (!parent || parent.childrenIds[0] === nodeId) return tree;

  const reordered = [nodeId, ...parent.childrenIds.filter((id) => id !== nodeId)];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parent.id]: {
        ...parent,
        childrenIds: reordered,
      },
    },
  };
}

/** Removes nodeId and all its descendants, returning its parent as the fallback focus node. */
export function deleteVariation(
  tree: VariationTree,
  nodeId: string
): { tree: VariationTree; fallbackNodeId: string } {
  const target = tree.nodes[nodeId];
  if (!target || !target.parentId) {
    return { tree, fallbackNodeId: tree.rootId };
  }

  const toDelete = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    toDelete.add(id);
    const current = tree.nodes[id];
    if (current) {
      for (const childId of current.childrenIds) {
        stack.push(childId);
      }
    }
  }

  const nextNodes: Record<string, MoveNode> = {};
  for (const [id, node] of Object.entries(tree.nodes)) {
    if (toDelete.has(id)) continue;
    if (id === target.parentId) {
      nextNodes[id] = {
        ...node,
        childrenIds: node.childrenIds.filter((cid) => cid !== nodeId),
      };
    } else {
      nextNodes[id] = node;
    }
  }

  return {
    tree: { ...tree, nodes: nextNodes },
    fallbackNodeId: target.parentId,
  };
}

/** Returns node IDs from root along the first child at each ply. */
export function getMainLineIds(tree: VariationTree): string[] {
  const ids: string[] = [];
  let cursor: MoveNode | undefined = tree.nodes[tree.rootId];
  while (cursor) {
    ids.push(cursor.id);
    const nextId: string | undefined = cursor.childrenIds[0];
    cursor = nextId ? tree.nodes[nextId] : undefined;
  }
  return ids;
}

/** Returns node IDs from root down to nodeId inclusive. */
export function getPathToNode(tree: VariationTree, nodeId: string): string[] {
  const path: string[] = [];
  let cursor: MoveNode | undefined = tree.nodes[nodeId];
  while (cursor) {
    path.push(cursor.id);
    cursor = cursor.parentId ? tree.nodes[cursor.parentId] : undefined;
  }
  return path.reverse();
}

function serializeLine(tree: VariationTree, nodeId: string, forceMoveNumber: boolean): string {
  const node = tree.nodes[nodeId];
  if (!node) return '';

  const parts: string[] = [];
  let current: MoveNode | undefined = node;
  let needNum = forceMoveNumber;

  while (current) {
    const prefix =
      current.turn === 'w'
        ? `${current.moveNumber}. `
        : needNum
          ? `${current.moveNumber}... `
          : '';
    let token = `${prefix}${current.san}${current.nag ?? ''}`;
    const commentParts: string[] = [];
    if (current.clock) {
      commentParts.push(`[%clk ${current.clock}]`);
    }
    if (current.comment) {
      commentParts.push(current.comment.replace(/[{}]/g, ''));
    }
    if (commentParts.length > 0) {
      token += ` {${commentParts.join(' ')}}`;
    }
    parts.push(token);

    // Emit sidelines attached to parent of next main move (i.e. siblings of current's first child)
    const parent = current.parentId ? tree.nodes[current.parentId] : undefined;
    if (parent && parent.childrenIds[0] === current.id && parent.childrenIds.length > 1) {
      for (const altId of parent.childrenIds.slice(1)) {
        const altStr = serializeLine(tree, altId, true);
        if (altStr) {
          parts.push(`(${altStr})`);
        }
      }
      needNum = true;
    } else {
      needNum = false;
    }

    const nextId: string | undefined = current.childrenIds[0];
    current = nextId ? tree.nodes[nextId] : undefined;
  }

  return parts.join(' ');
}

/** Exports headers, main line, nested variations, and comments to a PGN string. */
export function exportTreeToPgn(tree: VariationTree): string {
  const headerLines = Object.entries(tree.headers)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `[${key} "${String(value).replace(/"/g, '\\"')}"]`);

  const root = tree.nodes[tree.rootId];
  let movesText = '';
  if (root && root.childrenIds.length > 0) {
    movesText = serializeLine(tree, root.childrenIds[0], true);
  }
  const result = tree.headers.Result || '*';
  const body = movesText ? `${movesText} ${result}` : result;

  return headerLines.length > 0 ? `${headerLines.join('\n')}\n\n${body}` : body;
}

export interface LineMovePreview {
  uci: string;
  san: string;
  fen: string;
  moveNumber: number;
  turn: 'w' | 'b';
}

/** Computes SAN, move number, turn, and resulting FEN for each UCI move in a line starting from `startFen`. */
export function computeLineFens(startFen: string, uciMoves: string[]): LineMovePreview[] {
  const result: LineMovePreview[] = [];
  try {
    const chess = new Chess(startFen);
    for (const uci of uciMoves) {
      if (uci.length < 4) break;
      const moveNumber = chess.moveNumber();
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const moved = chess.move({ from, to, promotion });
      if (!moved) break;
      result.push({
        uci,
        san: moved.san,
        fen: chess.fen(),
        moveNumber,
        turn: moved.color,
      });
    }
  } catch {
    return result;
  }
  return result;
}

const STARTING_COUNTS: Record<string, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<string, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

/** Computes material totals, advantage, and captured pieces relative to a standard start. */
export function computeMaterialSummary(fen: string): MaterialSummary {
  const placement = fen.split(' ')[0] ?? '';
  const whiteCounts: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackCounts: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in STARTING_COUNTS)) continue;
    if (ch === lower) {
      blackCounts[lower] += 1;
    } else {
      whiteCounts[lower] += 1;
    }
  }

  let whiteScore = 0;
  let blackScore = 0;
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];

  for (const piece of ['q', 'r', 'b', 'n', 'p'] as const) {
    whiteScore += whiteCounts[piece] * PIECE_VALUES[piece];
    blackScore += blackCounts[piece] * PIECE_VALUES[piece];

    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - blackCounts[piece]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(piece);

    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - whiteCounts[piece]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(piece.toUpperCase());
  }

  return {
    whiteScore,
    blackScore,
    advantageWhite: whiteScore - blackScore,
    capturedByWhite,
    capturedByBlack,
  };
}
