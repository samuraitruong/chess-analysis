import { Eye, RotateCcw } from 'lucide-react';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { MoveReview } from '../../core/review/types';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Shows per-move coach commentary, best-move preview toggle, and Retry Mistake drill UI. */
export function CoachCard({ review }: { review: MoveReview | null }) {
  const retryState = useAnalysisStore((s) => s.retryState);
  const startRetryMistake = useAnalysisStore((s) => s.startRetryMistake);
  const clearRetry = useAnalysisStore((s) => s.clearRetry);
  const showBestPreview = useAnalysisStore((s) => s.showBestPreview);
  const setShowBestPreview = useAnalysisStore((s) => s.setShowBestPreview);

  if (retryState.active) {
    return (
      <div
        className={`border rounded-xl p-3 space-y-2 ${
          retryState.status === 'solved'
            ? 'bg-emerald-500/10 border-emerald-500/40'
            : retryState.status === 'wrong'
              ? 'bg-orange-500/10 border-orange-500/40'
              : 'bg-sky-500/10 border-sky-500/30'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-200">
            Retry Mistake Drill
          </span>
          <button
            type="button"
            onClick={clearRetry}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Exit
          </button>
        </div>
        <p className="text-sm text-slate-200">{retryState.message}</p>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 text-xs text-slate-400">
        Step through the game moves to see per-move coach explanations.
      </div>
    );
  }

  const meta = CLASSIFICATION_META[review.classification];
  const isWeak = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(review.classification);

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold text-white ${meta.bg}`}>
            {meta.symbol} {meta.label}
          </span>
          <span className="font-semibold text-sm text-slate-100">
            {review.moveNumber}
            {review.turn === 'w' ? '.' : '...'} {review.san}
          </span>
        </div>
        <span className="text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-slate-800 text-slate-200">
          {review.evalAfterDisplay}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-slate-300">{review.coachText}</p>

      {isWeak && review.bestUci && (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowBestPreview(!showBestPreview)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-emerald-400 flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" />
            {showBestPreview ? 'Hide Best' : `Show Best (${review.bestSan ?? review.bestUci})`}
          </button>
          <button
            type="button"
            onClick={() => startRetryMistake(review.nodeId)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
