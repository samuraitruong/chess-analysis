import { Chess } from 'chess.js';
import type { PvLine } from './types';

const HUMAN_WDL_TEMPERATURE = 1.8;

/**
 * Converts White-normalized WDL per-mille counts into human-calibrated Expected Points [0.1..99.9].
 */
export function wdlToExpectedPointsPct(wdlWhite: {
  win: number;
  draw: number;
  loss: number;
}): number {
  const total = wdlWhite.win + wdlWhite.draw + wdlWhite.loss;
  if (!Number.isFinite(total) || total <= 0) return 50;
  const rawEp = (wdlWhite.win + 0.5 * wdlWhite.draw) / total;
  const clamped = Math.max(0.0005, Math.min(0.9995, rawEp));
  const logit = Math.log(clamped / (1 - clamped));
  const humanEp = 100 / (1 + Math.exp(-logit / HUMAN_WDL_TEMPERATURE));
  return Math.max(0.1, Math.min(99.9, humanEp));
}

/**
 * Converts a White-normalized centipawn or mate score into White's expected win percentage [0..100].
 */
export function cpOrMateToWinPct(scoreType: 'cp' | 'mate', score: number): number {
  if (scoreType === 'mate') {
    if (score === 0) return 50;
    if (score > 0) return 100 - Math.min(0.5, 0.02 * score);
    return Math.min(0.5, 0.02 * Math.abs(score));
  }
  const clampedCp = Math.max(-2500, Math.min(2500, score));
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1);
  return Math.max(0.1, Math.min(99.9, raw));
}

/**
 * Converts a sequence of UCI moves starting from `fen` into SAN notation, stopping at the first invalid move.
 */
export function uciMovesToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of uciMoves) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}

/**
 * Parses a Stockfish UCI `info` line containing a score and PV, normalizing the score to White's perspective.
 */
export function parseUciInfoLine(line: string, fen: string): PvLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) {
    return null;
  }
  // Aspiration window fail-high/fail-low bounds are intermediate estimates, not exact scores.
  if (line.includes(' upperbound') || line.includes(' lowerbound')) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let seldepth: number | undefined;
  let multipv = 1;
  let scoreType: 'cp' | 'mate' | null = null;
  let rawScore = 0;
  let rawWdl: { win: number; draw: number; loss: number } | undefined;
  let nodes = 0;
  let nps = 0;
  let pvIndex = -1;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && tokens[i + 1]) {
      depth = Number(tokens[++i]);
    } else if (tok === 'seldepth' && tokens[i + 1]) {
      seldepth = Number(tokens[++i]);
    } else if (tok === 'multipv' && tokens[i + 1]) {
      multipv = Number(tokens[++i]);
    } else if (tok === 'score' && tokens[i + 2]) {
      const kind = tokens[++i];
      if (kind === 'cp' || kind === 'mate') {
        scoreType = kind;
        rawScore = Number(tokens[++i]);
      }
    } else if (tok === 'wdl' && tokens[i + 3]) {
      const w = Number(tokens[++i]);
      const d = Number(tokens[++i]);
      const l = Number(tokens[++i]);
      if (Number.isFinite(w) && Number.isFinite(d) && Number.isFinite(l) && w + d + l > 0) {
        rawWdl = { win: w, draw: d, loss: l };
      }
    } else if (tok === 'nodes' && tokens[i + 1]) {
      nodes = Number(tokens[++i]);
    } else if (tok === 'nps' && tokens[i + 1]) {
      nps = Number(tokens[++i]);
    } else if (tok === 'pv') {
      pvIndex = i + 1;
      break;
    }
  }

  if (!scoreType || pvIndex === -1 || pvIndex >= tokens.length) {
    return null;
  }

  // Stockfish reports scores from the side-to-move's perspective; negate for Black and avoid -0.
  const sideToMove = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const flipped = sideToMove === 'b' ? -rawScore : rawScore;
  const normalizedScore = flipped === 0 ? 0 : flipped;
  const wdlWhite = rawWdl
    ? sideToMove === 'b'
      ? { win: rawWdl.loss, draw: rawWdl.draw, loss: rawWdl.win }
      : rawWdl
    : undefined;
  const uciMoves = tokens.slice(pvIndex);
  const sanMoves = uciMovesToSan(fen, uciMoves);

  return {
    multipv,
    depth,
    seldepth,
    scoreType,
    score: normalizedScore,
    winPct:
      scoreType === 'cp' && wdlWhite
        ? wdlToExpectedPointsPct(wdlWhite)
        : cpOrMateToWinPct(scoreType, normalizedScore),
    ...(wdlWhite ? { wdl: wdlWhite } : {}),
    nodes,
    nps,
    uciMoves,
    sanMoves,
  };
}

/**
 * Parses a Stockfish UCI `bestmove` line into `bestMoveUci` and optional `ponderUci`.
 */
export function parseBestMoveLine(
  line: string
): { bestMoveUci: string | null; ponderUci: string | null } | null {
  if (!line.startsWith('bestmove ')) return null;
  const tokens = line.trim().split(/\s+/);
  const best = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null;
  const ponderIdx = tokens.indexOf('ponder');
  const ponder =
    ponderIdx !== -1 && tokens[ponderIdx + 1] && tokens[ponderIdx + 1] !== '(none)'
      ? tokens[ponderIdx + 1]
      : null;
  return { bestMoveUci: best, ponderUci: ponder };
}
