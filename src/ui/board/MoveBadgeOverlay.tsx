import type { MoveClassification } from '../../core/chess/types';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';

/** Corner badge overlay showing the move classification symbol on the destination square. */
export function MoveBadgeOverlay({ classification }: { classification: MoveClassification }) {
  const meta = CLASSIFICATION_META[classification];
  return (
    <span
      title={meta.label}
      className={`absolute -top-1 -right-1 z-20 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-white shadow-md ring-2 ring-[#0F1115] pointer-events-none ${meta.bg}`}
    >
      {meta.symbol}
    </span>
  );
}
