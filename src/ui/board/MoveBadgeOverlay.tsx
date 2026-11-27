import type { MoveClassification } from '../../core/chess/types';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';

/** Corner badge overlay showing the move classification symbol on the destination square. */
export function MoveBadgeOverlay({ classification }: { classification: MoveClassification }) {
  const meta = CLASSIFICATION_META[classification];
  return (
    <span
      title={meta.label}
      className={`absolute top-0.5 right-0.5 z-20 w-4 h-4 sm:w-6 sm:h-6 lg:w-7 lg:h-7 rounded-full flex items-center justify-center text-[9px] sm:text-xs lg:text-sm font-black tracking-tight leading-none text-white shadow-md pointer-events-none ${meta.bg}`}
    >
      {meta.symbol}
    </span>
  );
}
