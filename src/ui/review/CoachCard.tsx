import { ChevronRight, Eye, Play, RotateCcw, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeLineFens } from '../../core/chess/variationTree';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { MoveReview } from '../../core/review/types';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { MiniBoardPopover, type MoveHoverPreview } from '../board/MiniBoardPopover';

/** Shows per-move coach commentary, friendly SAN best-move line with hover miniboard, auto-play View Line, and Retry drill. */
export function CoachCard({ review }: { review: MoveReview | null }) {
  const { t } = useTranslation();
  const tree = useAnalysisStore((s) => s.tree);
  const retryState = useAnalysisStore((s) => s.retryState);
  const startRetryMistake = useAnalysisStore((s) => s.startRetryMistake);
  const clearRetry = useAnalysisStore((s) => s.clearRetry);
  const showBestPreview = useAnalysisStore((s) => s.showBestPreview);
  const setShowBestPreview = useAnalysisStore((s) => s.setShowBestPreview);
  const playBestLineFromNode = useAnalysisStore((s) => s.playBestLineFromNode);
  const playReplyLineFromNode = useAnalysisStore((s) => s.playReplyLineFromNode);
  const reviewSummary = useAnalysisStore((s) => s.reviewSummary);
  const goToNode = useAnalysisStore((s) => s.goToNode);

  const [hoverPreview, setHoverPreview] = useState<MoveHoverPreview | null>(null);

  const parentFen = review
    ? (tree.nodes[tree.nodes[review.nodeId]?.parentId ?? '']?.fen ?? null)
    : null;
  const bestLineUci = review?.bestLineUci ?? (review?.bestUci ? [review.bestUci] : []);

  const bestLinePreviews = useMemo(() => {
    if (!parentFen || bestLineUci.length === 0) return [];
    return computeLineFens(parentFen, bestLineUci);
  }, [parentFen, bestLineUci]);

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
            {t('review.retryTitle')}
          </span>
          <button
            type="button"
            onClick={clearRetry}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            {t('review.exit')}
          </button>
        </div>
        <p className="text-sm text-slate-200">{retryState.message}</p>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 text-xs text-slate-400">
        {t('review.emptyHint')}
      </div>
    );
  }

  const meta = CLASSIFICATION_META[review.classification];
  const classLabel = t(`class.${review.classification}`);
  const isWeak = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(review.classification);
  const fallbackSan = review.bestLineSan ?? (review.bestSan ? [review.bestSan] : []);

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold text-white ${meta.bg}`}>
            {meta.symbol} {classLabel}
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

      {(bestLinePreviews.length > 0 || fallbackSan.length > 0) && bestLineUci.length > 0 && (
        <div className="rounded-lg bg-[#111318] border border-slate-800 px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-emerald-400">{t('review.bestLine')}</span>
            <button
              type="button"
              onClick={() => playBestLineFromNode(review.nodeId, bestLineUci, 6, true)}
              className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-semibold inline-flex items-center gap-1"
              title="Auto-play best line on board"
            >
              <Play className="w-3 h-3" />
              {t('review.viewLine')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {bestLinePreviews.length > 0
              ? bestLinePreviews.map((step, idx) => {
                  const prefix =
                    step.turn === 'w'
                      ? `${step.moveNumber}. `
                      : idx === 0
                        ? `${step.moveNumber}... `
                        : '';
                  const label = `${step.moveNumber}${step.turn === 'w' ? '.' : '...'} ${step.san}`;
                  return (
                    <button
                      key={`${review.nodeId}_best_${idx}`}
                      type="button"
                      onMouseEnter={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setHoverPreview({ fen: step.fen, label, rect: r });
                      }}
                      onMouseLeave={() => setHoverPreview(null)}
                      onClick={() => playBestLineFromNode(review.nodeId, bestLineUci, idx + 1, false)}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        idx === 0
                          ? 'bg-slate-800 text-emerald-300 font-semibold hover:bg-slate-700'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-emerald-300'
                      }`}
                    >
                      {prefix}
                      {step.san}
                    </button>
                  );
                })
              : fallbackSan.map((san, idx) => (
                  <button
                    key={`${review.nodeId}_best_${idx}`}
                    type="button"
                    onClick={() => playBestLineFromNode(review.nodeId, bestLineUci, idx + 1, false)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      idx === 0
                        ? 'bg-slate-800 text-emerald-300 font-semibold hover:bg-slate-700'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-emerald-300'
                    }`}
                  >
                    {san}
                  </button>
                ))}
          </div>
        </div>
      )}

      {(isWeak && review.bestUci) || (reviewSummary?.moves.length ?? 0) > 0 ? (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {isWeak && review.replyLineUci && review.replyLineUci.length > 0 && (
            <button
              type="button"
              onClick={() => playReplyLineFromNode(review.nodeId, review.replyLineUci ?? [], 4)}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 flex items-center gap-1.5"
              title="Play opponent's punishment line on board"
            >
              <Zap className="w-3.5 h-3.5" />
              {t('review.showWhy')}
            </button>
          )}
          {isWeak && review.bestUci && (
            <>
              <button
                type="button"
                onClick={() => setShowBestPreview(!showBestPreview)}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-emerald-400 flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                {showBestPreview
                  ? t('review.hideBest')
                  : t('review.showBest', { move: review.bestSan ?? review.bestUci })}
              </button>
              <button
                type="button"
                onClick={() => startRetryMistake(review.nodeId)}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('review.retry')}
              </button>
            </>
          )}
          {(() => {
            const keyMoments = (reviewSummary?.moves ?? []).filter((m) =>
              ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.classification)
            );
            if (keyMoments.length === 0) return null;
            const nextMoment =
              keyMoments.find((m) => m.ply > review.ply) ?? keyMoments[0];
            if (!nextMoment || nextMoment.nodeId === review.nodeId) return null;
            return (
              <button
                type="button"
                onClick={() => goToNode(nextMoment.nodeId)}
                className="ml-auto px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1"
                title="Jump to next key moment"
              >
                {t('review.nextKey')}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            );
          })()}
        </div>
      ) : null}

      <MiniBoardPopover preview={hoverPreview} />
    </div>
  );
}
