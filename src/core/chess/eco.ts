import { Chess } from 'chess.js';
import type { MoveNode } from './types';
import { RAW_ECO_ENTRIES } from './ecoData';

export interface EcoEntry {
  eco: string;
  name: string;
  moves: string;
  ply: number;
}

function fenPositionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 3).join(' ');
}

let cachedIndex: Map<string, EcoEntry> | null = null;

function getEcoIndex(): Map<string, EcoEntry> {
  if (cachedIndex) return cachedIndex;

  const map = new Map<string, EcoEntry>();
  for (const raw of RAW_ECO_ENTRIES) {
    const chess = new Chess();
    try {
      chess.loadPgn(raw.moves);
    } catch {
      continue;
    }
    const ply = chess.history().length;
    const key = fenPositionKey(chess.fen());
    map.set(key, { eco: raw.eco, name: raw.name, moves: raw.moves, ply });
  }
  cachedIndex = map;
  return map;
}

/** Looks up an ECO opening entry matching the piece placement, turn, and castling rights of the given FEN. */
export function lookupOpeningByFen(fen: string): EcoEntry | null {
  return getEcoIndex().get(fenPositionKey(fen)) ?? null;
}

/** Finds the deepest ECO opening match along a line of move nodes (up to ply 24) and returns its last book ply. */
export function detectGameOpening(
  nodes: MoveNode[]
): { eco: string; name: string; lastBookPly: number } | null {
  let matched: EcoEntry | null = null;
  let lastBookPly = 0;

  for (const node of nodes) {
    if (node.ply === 0) continue;
    if (node.ply > 24) break;
    const entry = lookupOpeningByFen(node.fen);
    if (entry) {
      matched = entry;
      lastBookPly = node.ply;
    }
  }

  if (!matched) return null;
  return { eco: matched.eco, name: matched.name, lastBookPly };
}
