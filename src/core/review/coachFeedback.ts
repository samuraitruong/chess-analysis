import { Chess } from 'chess.js';
import type { MoveClassification } from '../chess/types';

export interface MoveMotifs {
  isCheckmate: boolean;
  isCheck: boolean;
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
  winsMaterial: boolean;
  isFork: boolean;
  isTacticalWin: boolean;
}

export interface CoachInput {
  classification: MoveClassification;
  san: string;
  bestSan: string | null;
  bestReplySan: string | null;
  evalAfterDisplay: string;
  openingName: string | null;
  bestScoreTypeBefore: 'cp' | 'mate';
  bestScoreBefore: number;
  playedMotifs?: MoveMotifs;
  bestMotifs?: MoveMotifs;
  replyMotifs?: MoveMotifs;
}

const PIECE_WORTH: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/** Inspect a UCI move from `fenBefore` to detect tactical motifs (fork, material win, check, etc.). */
export function detectMoveMotifs(fenBefore: string, uciMove: string | null): MoveMotifs {
  const empty: MoveMotifs = {
    isCheckmate: false,
    isCheck: false,
    isCapture: false,
    isPromotion: false,
    isCastle: false,
    winsMaterial: false,
    isFork: false,
    isTacticalWin: false,
  };
  if (!uciMove || uciMove.length < 4) return empty;

  try {
    const chess = new Chess(fenBefore);
    const moverColor = chess.turn();
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved) return empty;

    const isCheckmate = chess.isCheckmate();
    const isCheck = chess.inCheck();
    const isCapture = Boolean(moved.captured);
    const isPromotion = Boolean(moved.promotion);
    const isCastle = moved.flags.includes('k') || moved.flags.includes('q');

    const capturedWorth = moved.captured ? PIECE_WORTH[moved.captured] ?? 0 : 0;
    const movedWorth = PIECE_WORTH[moved.piece] ?? 0;

    // Check if destination square is defended by opponent
    const oppRecaptures = chess.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    const winsMaterial =
      isCapture &&
      (capturedWorth > movedWorth || (capturedWorth >= 1 && oppRecaptures.length === 0));

    // Detect fork: flip turn back to mover to see which valuable pieces `to` now attacks
    let isFork = false;
    const fenParts = chess.fen().split(' ');
    fenParts[1] = moverColor;
    // Clear en-passant square to keep FEN valid when flipping turn
    fenParts[3] = '-';
    try {
      const probe = new Chess(fenParts.join(' '));
      const attackedValuableTargets = probe
        .moves({ square: to as Parameters<Chess['moves']>[0]['square'], verbose: true })
        .filter((m) => m.captured && (PIECE_WORTH[m.captured] ?? 0) >= 3);
      const uniqueTargets = new Set(attackedValuableTargets.map((m) => m.to));
      isFork = uniqueTargets.size >= 2 || (isCheck && uniqueTargets.size >= 1);
    } catch {
      isFork = false;
    }

    const isTacticalWin = isCheckmate || isFork || isPromotion || winsMaterial;
    return {
      isCheckmate,
      isCheck,
      isCapture,
      isPromotion,
      isCastle,
      winsMaterial,
      isFork,
      isTacticalWin,
    };
  } catch {
    return empty;
  }
}

function describePlayedHighlight(motifs?: MoveMotifs): string | null {
  if (!motifs) return null;
  if (motifs.isCheckmate) return 'delivers checkmate';
  if (motifs.isFork) return 'creates a decisive fork';
  if (motifs.winsMaterial) return 'scores a tactical material win';
  if (motifs.isPromotion) return 'promotes a pawn decisively';
  if (motifs.isCastle) return 'castles the king to safety';
  if (motifs.isCheck) return 'seizes the initiative with check';
  return null;
}

function describeMissedChance(bestSan: string | null, motifs?: MoveMotifs): string {
  if (!bestSan) return 'a winning chance';
  if (motifs?.isCheckmate) return `a forced checkmate with ${bestSan}`;
  if (motifs?.isFork) return `a tactical fork with ${bestSan}`;
  if (motifs?.winsMaterial) return `a tactical win with ${bestSan}`;
  if (motifs?.isPromotion) return `a winning promotion with ${bestSan}`;
  return `a winning chance with ${bestSan}`;
}

function describeAllowedReply(replySan: string, motifs?: MoveMotifs): string {
  if (motifs?.isCheckmate) return `allows checkmate with ${replySan}`;
  if (motifs?.isFork) return `allows a tactical fork with ${replySan}`;
  if (motifs?.winsMaterial) return `drops material to ${replySan}`;
  if (motifs?.isTacticalWin) return `runs into a tactical reply with ${replySan}`;
  if (motifs?.isCheck) return `allows ${replySan} with check`;
  return `runs into ${replySan}`;
}

/** Generate a human-readable coach commentary line for a classified move. */
export function generateCoachFeedback(input: CoachInput): string {
  const {
    classification,
    san,
    bestSan,
    bestReplySan,
    evalAfterDisplay,
    openingName,
    playedMotifs,
    bestMotifs,
    replyMotifs,
  } = input;

  const highlight = describePlayedHighlight(playedMotifs);

  switch (classification) {
    case 'book':
      return openingName
        ? `${san} is a standard book move in the ${openingName}.`
        : `${san} follows established opening theory.`;
    case 'brilliant':
      return `${san} is a brilliant sacrifice (${evalAfterDisplay}) that ${highlight ?? 'creates decisive initiative'}.`;
    case 'great':
      return `${san} is the only move that preserves the advantage (${evalAfterDisplay})${highlight ? ` and ${highlight}` : ''}.`;
    case 'best':
      return highlight
        ? `${san} is the engine's top choice (${evalAfterDisplay}) — ${highlight}.`
        : `${san} is the engine's top choice (${evalAfterDisplay}).`;
    case 'excellent':
      return `${san} is a strong move${highlight ? ` that ${highlight}` : ''}, nearly matching ${bestSan ?? 'the top line'} (${evalAfterDisplay}).`;
    case 'good':
      return `${san} is a playable move (${evalAfterDisplay})${bestSan ? `, though ${bestSan} was sharper` : ''}.`;
    case 'inaccuracy':
      return `${san} is an inaccuracy (${evalAfterDisplay}). ${bestSan ? (bestMotifs?.isTacticalWin ? `${bestSan} offered a stronger tactical chance.` : `${bestSan} kept a tighter grip.`) : ''}`.trim();
    case 'mistake':
      return `${san} is a mistake (${evalAfterDisplay}). ${
        bestSan
          ? bestMotifs?.isTacticalWin
            ? `It misses ${describeMissedChance(bestSan, bestMotifs)}`
            : `Playing ${bestSan} kept better control`
          : ''
      }${bestReplySan ? `, whereas ${san} ${describeAllowedReply(bestReplySan, replyMotifs)}` : ''}.`.trim();
    case 'miss':
      return input.bestScoreTypeBefore === 'mate'
        ? `${san} misses a forced checkmate! ${bestSan ? `${bestSan} was winning on the spot.` : ''}`.trim()
        : `${san} misses ${describeMissedChance(bestSan, bestMotifs)} (${evalAfterDisplay}).`.trim();
    case 'blunder':
      return `${san} is a serious blunder (${evalAfterDisplay}). ${
        bestSan
          ? bestMotifs?.isTacticalWin
            ? `It misses ${describeMissedChance(bestSan, bestMotifs)}`
            : `${bestSan} was needed`
          : ''
      }${bestReplySan ? ` — ${san} ${describeAllowedReply(bestReplySan, replyMotifs)}` : ''}.`.trim();
  }
}
