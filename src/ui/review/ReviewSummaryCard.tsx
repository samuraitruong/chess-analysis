import { Award, Info } from 'lucide-react';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { GameReviewSummary } from '../../core/review/types';
import type { MoveClassification } from '../../core/chess/types';

const SHOWN_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** Displays opening badge, side-by-side accuracy/Elo cards, and classification breakdown. */
export function ReviewSummaryCard({
  summary,
  whiteName,
  blackName,
}: {
  summary: GameReviewSummary;
  whiteName: string;
  blackName: string;
}) {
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

      <div className="space-y-1 pt-1">
        {SHOWN_CLASSES.map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const wCount = summary.white.counts[cls];
          const bCount = summary.black.counts[cls];
          return (
            <div key={cls} className="grid grid-cols-[1fr_auto_1fr] items-center text-xs py-0.5">
              <span className="text-right pr-3 font-semibold tabular-nums text-slate-200">
                {wCount}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 bg-slate-800/80 text-slate-200 min-w-[116px] justify-center"
                style={{ borderLeft: `3px solid ${meta.color}` }}
              >
                <span>{meta.symbol}</span>
                <span>{meta.label}</span>
              </span>
              <span className="text-left pl-3 font-semibold tabular-nums text-slate-200">
                {bCount}
              </span>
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
