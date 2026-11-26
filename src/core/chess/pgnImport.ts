import { Chess } from 'chess.js';
import type { GameHeaders, VariationTree } from './types';
import { appendOrFocusMove, createTreeFromFen, STANDARD_FEN } from './variationTree';

export interface ParsedPgnGameSummary {
  index: number;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  event?: string;
  date?: string;
  round?: string;
  eco?: string;
  opening?: string;
  pgn: string;
}

const NAG_CODE_MAP: Record<string, string> = {
  $1: '!',
  $2: '?',
  $3: '!!',
  $4: '??',
  $5: '!?',
  $6: '?!',
};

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

/**
 * Normalizes PGN move text so adjacent `{ ... } { ... }` comment blocks (common in Lichess
 * broadcast/analysis PGNs with `[%eval]`, prose, and `[%clk]`) merge into a single `{ ... }`
 * block without touching `[Header "..."]` tag values.
 */
export function normalizePgnComments(pgn: string): string {
  let out = '';
  let i = 0;
  let inHeader = false;
  let inQuote = false;
  let inComment = false;

  while (i < pgn.length) {
    const ch = pgn[i];

    if (inComment) {
      if (ch === '}') {
        // Look ahead past whitespace for another '{' to merge adjacent comment blocks
        let j = i + 1;
        while (j < pgn.length && /\s/.test(pgn[j])) {
          j += 1;
        }
        if (pgn[j] === '{') {
          out += ' ';
          i = j + 1;
          continue;
        }
        inComment = false;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (inHeader) {
      out += ch;
      if (ch === '"' && pgn[i - 1] !== '\\') {
        inQuote = !inQuote;
      } else if (ch === ']' && !inQuote) {
        inHeader = false;
      }
      i += 1;
      continue;
    }

    if (ch === '[') {
      inHeader = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '{') {
      inComment = true;
      out += ch;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/** Extracts clock metadata (`[%clk ...]`), strips machine tags, and returns clean prose comment. */
export function extractPgnAnnotations(rawComment: string): { comment?: string; clock?: string } {
  const clkMatch = rawComment.match(/\[%clk\s+([^\]]+)\]/);
  const clock = clkMatch ? clkMatch[1].trim() : undefined;
  const cleaned = rawComment
    .replace(/\[%[a-zA-Z]+\s+[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    comment: cleaned ? cleaned : undefined,
    clock,
  };
}

/** Extracts main-line NAG symbols (e.g. `?`, `?!`, `!`, `$1`) aligned by ply index. */
function extractMainLineNags(pgnBody: string): Array<string | undefined> {
  const nags: Array<string | undefined> = [];
  let i = 0;
  let inComment = false;
  let parenDepth = 0;

  while (i < pgnBody.length) {
    const ch = pgnBody[i];
    if (inComment) {
      if (ch === '}') inComment = false;
      i += 1;
      continue;
    }
    if (ch === '{') {
      inComment = true;
      i += 1;
      continue;
    }
    if (ch === '(') {
      parenDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      i += 1;
      continue;
    }
    if (parenDepth > 0 || /\s/.test(ch)) {
      i += 1;
      continue;
    }

    let end = i;
    while (end < pgnBody.length && !/[\s{}()]/.test(pgnBody[end])) {
      end += 1;
    }
    const token = pgnBody.slice(i, end);
    i = end;

    // Skip move numbers (e.g., 1., 13...) and game results
    if (/^\d+\.+$/.test(token) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) {
      continue;
    }

    // Standalone numeric NAG ($1..$6) attaches to the previous main-line move
    if (token.startsWith('$')) {
      const mapped = NAG_CODE_MAP[token];
      if (mapped && nags.length > 0 && !nags[nags.length - 1]) {
        nags[nags.length - 1] = mapped;
      }
      continue;
    }

    // Inline suffix NAG on SAN token (e.g. Bxd5?, Ra3?!)
    const suffixMatch = token.match(/^(.+?)(!!|\?\?|!\?|\?!|!|\?)$/);
    if (suffixMatch) {
      nags.push(suffixMatch[2]);
    } else {
      nags.push(undefined);
    }
  }

  return nags;
}

function stripPgnHeaderLines(pgn: string): string {
  const lines = pgn.split(/\r?\n/);
  const bodyLines: string[] = [];
  let passedHeaders = false;
  for (const line of lines) {
    if (!passedHeaders && /^\s*\[[A-Za-z0-9_]+\s+"/.test(line)) {
      continue;
    }
    if (line.trim() !== '') passedHeaders = true;
    if (passedHeaders) bodyLines.push(line);
  }
  return bodyLines.join('\n');
}

/** Splits a multi-game PGN file or paste into individual game summaries and raw PGN strings. */
export function splitPgnGames(pgnText: string): ParsedPgnGameSummary[] {
  const trimmed = pgnText.trim();
  if (!trimmed) return [];

  const chunks: string[] = [];
  const lines = trimmed.split(/\r?\n/);
  let current: string[] = [];
  let hasSeenMoveText = false;
  let inComment = false;

  for (const line of lines) {
    const isHeaderLine = !inComment && /^\s*\[[A-Za-z0-9_]+\s+"/.test(line);
    if (isHeaderLine && hasSeenMoveText) {
      const chunk = current.join('\n').trim();
      if (chunk) chunks.push(chunk);
      current = [line];
      hasSeenMoveText = false;
    } else {
      current.push(line);
      if (!isHeaderLine && line.trim() !== '') {
        hasSeenMoveText = true;
      }
    }

    // Track multiline `{ ... }` comment state outside quoted header strings
    if (!isHeaderLine) {
      for (const ch of line) {
        if (ch === '{') inComment = true;
        else if (ch === '}') inComment = false;
      }
    }
  }

  const lastChunk = current.join('\n').trim();
  if (lastChunk) chunks.push(lastChunk);

  return chunks.map((chunk, index) => {
    const getHeader = (key: string): string | undefined => {
      const m = chunk.match(new RegExp(`^\\s*\\[${key}\\s+"([^"]*)"\\]`, 'm'));
      return m?.[1];
    };
    return {
      index,
      white: getHeader('White') ?? 'White',
      black: getHeader('Black') ?? 'Black',
      whiteElo: getHeader('WhiteElo'),
      blackElo: getHeader('BlackElo'),
      result: getHeader('Result') ?? '*',
      event: getHeader('Event'),
      date: getHeader('Date'),
      round: getHeader('Round'),
      eco: getHeader('ECO'),
      opening: getHeader('Opening'),
      pgn: chunk,
    };
  });
}

/** Parses a PGN string into an immutable VariationTree, preserving headers, clocks, NAGs, and comments. */
export function createTreeFromPgn(pgn: string): VariationTree {
  const trimmed = pgn.trim();
  if (!trimmed) {
    throw new Error('Invalid PGN: input is empty.');
  }

  const normalizedPgn = normalizePgnComments(trimmed);
  const chess = new Chess();
  try {
    chess.loadPgn(normalizedPgn);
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

  const commentsByFen = new Map<string, string[]>();
  for (const entry of chess.getComments()) {
    const queue = commentsByFen.get(entry.fen) ?? [];
    queue.push(entry.comment);
    commentsByFen.set(entry.fen, queue);
  }

  const mainNags = extractMainLineNags(stripPgnHeaderLines(normalizedPgn));
  const verboseMoves = chess.history({ verbose: true });

  for (let i = 0; i < verboseMoves.length; i++) {
    const move = verboseMoves[i];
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
    const fenQueue = commentsByFen.get(node.fen);
    const rawComment = fenQueue?.shift();
    const extracted = rawComment ? extractPgnAnnotations(rawComment) : {};
    const nag = mainNags[i];

    if (extracted.comment || extracted.clock || nag) {
      tree = {
        ...tree,
        nodes: {
          ...tree.nodes,
          [cursorId]: {
            ...node,
            ...(extracted.comment ? { comment: extracted.comment } : {}),
            ...(extracted.clock ? { clock: extracted.clock } : {}),
            ...(nag ? { nag } : {}),
          },
        },
      };
    }
  }

  return tree;
}
