import { Sparkles, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { MoveAnnotationEditor } from '../analysis/MoveAnnotationEditor';
import { VariationMoveList } from '../analysis/VariationMoveList';
import { CoachCard } from './CoachCard';
import { ReviewSummaryCard } from './ReviewSummaryCard';
import { WinChart } from './WinChart';

/** Game Review sidebar combining review trigger/progress, summary card, Win% chart, Coach card, and move list. */
export function ReviewPanel() {
  const { t } = useTranslation();
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const reviewSummary = useAnalysisStore((s) => s.reviewSummary);
  const reviewProgress = useAnalysisStore((s) => s.reviewProgress);
  const engineSettings = useAnalysisStore((s) => s.engineSettings);
  const runReview = useAnalysisStore((s) => s.runReview);
  const cancelReview = useAnalysisStore((s) => s.cancelReview);
  const goToNode = useAnalysisStore((s) => s.goToNode);

  const activeReview =
    reviewSummary?.moves.find((m) => m.nodeId === currentNodeId) ?? null;

  const pct =
    reviewProgress.total > 0
      ? Math.round((reviewProgress.completed / reviewProgress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:overflow-y-auto lg:pr-1">
      {reviewProgress.running ? (
        <div className="bg-[#171A21] border border-emerald-500/30 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-emerald-300">
              {t('review.running', {
                done: reviewProgress.completed,
                total: reviewProgress.total,
              })}
            </span>
            <button
              type="button"
              onClick={cancelReview}
              className="text-slate-400 hover:text-white flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> {t('review.cancel')}
            </button>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void runReview()}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors"
        >
          <Sparkles className="w-4 h-4" />
          {reviewSummary
            ? `${t('review.rerun')} (${engineSettings.reviewDepth})`
            : `${t('review.runFull')} (${engineSettings.reviewDepth})`}
        </button>
      )}

      {reviewSummary && (
        <>
          <ReviewSummaryCard
            summary={reviewSummary}
            whiteName={tree.headers.White ?? 'White'}
            blackName={tree.headers.Black ?? 'Black'}
            moves={reviewSummary.moves}
            currentNodeId={currentNodeId}
            onSelectNode={goToNode}
          />
          <WinChart
            moves={reviewSummary.moves}
            currentNodeId={currentNodeId}
            onSelectNode={goToNode}
          />
          <CoachCard review={activeReview} />
        </>
      )}

      <div className="flex-1 min-h-[180px]">
        <VariationMoveList />
      </div>
      <MoveAnnotationEditor />
    </div>
  );
}
