import type { MoveClassification } from '../chess/types';

export interface CoachInput {
  classification: MoveClassification;
  san: string;
  bestSan: string | null;
  bestReplySan: string | null;
  evalAfterDisplay: string;
  openingName: string | null;
  bestScoreTypeBefore: 'cp' | 'mate';
  bestScoreBefore: number;
}

/** Generate a human-readable coach commentary line for a classified move. */
export function generateCoachFeedback(input: CoachInput): string {
  const { classification, san, bestSan, bestReplySan, evalAfterDisplay, openingName } = input;

  switch (classification) {
    case 'book':
      return openingName
        ? `${san} is a standard book move in the ${openingName}.`
        : `${san} follows established opening theory.`;
    case 'brilliant':
      return `${san} is a brilliant sacrifice (${evalAfterDisplay}) that creates decisive initiative.`;
    case 'great':
      return `${san} is the only move that preserves the advantage (${evalAfterDisplay}).`;
    case 'best':
      return `${san} is the engine's top choice (${evalAfterDisplay}).`;
    case 'excellent':
      return `${san} is a very strong move, nearly matching ${bestSan ?? 'the top line'} (${evalAfterDisplay}).`;
    case 'good':
      return `${san} is a solid playable move (${evalAfterDisplay})${bestSan ? `, though ${bestSan} was slightly sharper` : ''}.`;
    case 'inaccuracy':
      return `${san} is a slight inaccuracy (${evalAfterDisplay}). ${bestSan ? `${bestSan} was stronger.` : ''}`.trim();
    case 'mistake':
      return `${san} is a mistake (${evalAfterDisplay}). ${bestSan ? `Playing ${bestSan} kept better control` : ''}${bestReplySan ? `, whereas ${san} allows ${bestReplySan}` : ''}.`.trim();
    case 'miss':
      return input.bestScoreTypeBefore === 'mate'
        ? `${san} misses a forced checkmate! ${bestSan ? `${bestSan} was winning on the spot.` : ''}`.trim()
        : `${san} misses a winning opportunity (${evalAfterDisplay}). ${bestSan ? `${bestSan} would have pressed a decisive edge.` : ''}`.trim();
    case 'blunder':
      return `${san} is a serious blunder (${evalAfterDisplay}). ${bestSan ? `${bestSan} was needed` : ''}${bestReplySan ? ` — ${san} runs into ${bestReplySan}` : ''}.`.trim();
  }
}
