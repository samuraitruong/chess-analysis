import type { MoveClassification } from '../../core/chess/types';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';

/** Corner badge overlay showing the move classification symbol on the destination square. */
export function MoveBadgeOverlay({ classification }: { classification: MoveClassification }) {
  const meta = CLASSIFICATION_META[classification];
  return (
    <span
      title={meta.label}
      className={`absolute top-0.5 right-0.5 z-20 w-7 h-7 sm:w-8 sm:h-8 lg:w-9 lg:h-9 rounded-full flex items-center justify-center text-xs sm:text-sm lg:text-base font-black tracking-tight leading-none text-white shadow-lg ring-2 ring-[#0F1115] pointer-events-none ${meta.bg}`}
    >
      {meta.symbol}
    </span>
  );
}
