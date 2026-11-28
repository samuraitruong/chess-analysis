import { Award, Info } from 'lucide-react';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { GameReviewSummary, MoveReview } from '../../core/review/types';
import type { MoveClassification } from '../../core/chess/types';
import { useTranslation } from '../../i18n';

const SHOWN_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** Displays opening badge, side-by-side accuracy/Elo cards, and clickable classification counts. */
export function ReviewSummaryCard({
  summary,
  whiteName,
  blackName,
  moves,
  currentNodeId,
  onSelectNode,
}: {
  summary: GameReviewSummary;
  whiteName: string;
  blackName: string;
  moves?: MoveReview[];
  currentNodeId?: string;
  onSelectNode?: (nodeId: string) => void;
}) {
  const { t } = useTranslation();
  const reviewMoves = moves ?? summary.moves;

  const renderCountCell = (turn: 'w' | 'b', cls: MoveClassification, count: number) => {
    const meta = CLASSIFICATION_META[cls];
    const sideLabel = turn === 'w' ? 'White' : 'Black';
    const alignClass = turn === 'w' ? 'justify-start' : 'justify-end';
    const matching =
      count > 0 && onSelectNode
        ? reviewMoves.filter((m) => m.turn === turn && m.classification === cls)
        : [];

    if (matching.length === 0 || !onSelectNode) {
      return (
        <div className={`flex ${alignClass}`}>
          <span
            className={`px-2 py-0.5 font-semibold tabular-nums ${
              count === 0 ? 'text-slate-600' : 'text-slate-200'
            }`}
          >
            {count}
          </span>
        </div>
      );
    }

    const handleJump = () => {
      const currentIdx = currentNodeId
        ? matching.findIndex((m) => m.nodeId === currentNodeId)
        : -1;
      const nextMove =
        currentIdx >= 0 ? matching[(currentIdx + 1) % matching.length] : matching[0];
      onSelectNode(nextMove.nodeId);
    };

    return (
      <div className={`flex ${alignClass}`}>
        <button
          type="button"
          onClick={handleJump}
          aria-label={`Jump to ${sideLabel} ${meta.label} (${count})`}
          title={`Jump to ${sideLabel} ${meta.label}`}
          className="px-2 py-0.5 rounded-md font-bold tabular-nums text-slate-100 bg-slate-800/70 hover:bg-slate-700 hover:text-emerald-300 transition-colors cursor-pointer"
        >
          {count}
        </button>
      </div>
    );
  };

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-3">
      {summary.opening && (
        <div className="text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2.5 py-1.5">
          {summary.opening.eco} · {summary.opening.name}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <PlayerSummaryBox
          label="White"
          name={whiteName}
          accuracy={summary.white.accuracy}
          elo={summary.white.estimatedElo}
          acpl={summary.white.acpl}
          phases={summary.white.phases}
          light
        />
        <PlayerSummaryBox
          label="Black"
          name={blackName}
          accuracy={summary.black.accuracy}
          elo={summary.black.estimatedElo}
          acpl={summary.black.acpl}
          phases={summary.black.phases}
        />
      </div>

      <div className="divide-y divide-slate-800/60 pt-1">
        {SHOWN_CLASSES.map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const wCount = summary.white.counts[cls];
          const bCount = summary.black.counts[cls];
          return (
            <div
              key={cls}
              className="grid grid-cols-[48px_1fr_48px] items-center text-xs px-1 py-1 hover:bg-slate-800/35 rounded-md transition-colors"
            >
              {renderCountCell('w', cls, wCount)}
              <div className="flex justify-center">
                <div className="w-[108px] flex items-center justify-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-white shrink-0 shadow-sm ${meta.bg}`}
                  >
                    {meta.symbol}
                  </span>
                  <span className="font-medium text-slate-200">{t(`class.${cls}`)}</span>
                </div>
              </div>
              {renderCountCell('b', cls, bCount)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlayerSummaryBox({
  label,
  name,
  accuracy,
  elo,
  acpl,
  phases,
  light,
}: {
  label: string;
  name: string;
  accuracy: number;
  elo: number;
  acpl: number;
  phases: { opening: number | null; middlegame: number | null; endgame: number | null };
  light?: boolean;
}) {
  return (
    <div className="bg-[#111318] border border-slate-800 rounded-lg p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold truncate text-slate-200">{name}</span>
        <span
          className={`w-3 h-3 rounded-sm border border-slate-600 shrink-0 ${
            light ? 'bg-slate-100' : 'bg-slate-800'
          }`}
          title={label}
        />
      </div>

      <div className="flex items-baseline justify-between">
        <span className="text-2xl font-bold tabular-nums text-slate-100">{accuracy}%</span>
        <span
          className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded tabular-nums"
          title={`Estimated Game Rating from Accuracy (${accuracy}%) and ACPL (${acpl})`}
        >
          <Award className="w-3 h-3" />~{elo}
          <Info className="w-2.5 h-2.5 opacity-70" />
        </span>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
        <span>Op: {phases.opening !== null ? `${phases.opening}%` : '—'}</span>
        <span>Mid: {phases.middlegame !== null ? `${phases.middlegame}%` : '—'}</span>
        <span>End: {phases.endgame !== null ? `${phases.endgame}%` : '—'}</span>
      </div>
    </div>
  );
}
