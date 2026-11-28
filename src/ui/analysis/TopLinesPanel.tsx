import { Cpu, Power } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeLineFens } from '../../core/chess/variationTree';
import type { EngineEvaluation } from '../../core/engine/types';
import { formatEvalDisplay } from '../../core/review/winProbability';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { MiniBoardPopover, type MoveHoverPreview } from '../board/MiniBoardPopover';

interface TopLinesPanelViewProps {
  evaluation: EngineEvaluation | null;
  engineEnabled: boolean;
  onToggleEngine: () => void;
  onPlayLine: (uciMoves: string[]) => void;
  onHoverFirstUci: (uci: string | null) => void;
}

/** Presentational Top-N Stockfish MultiPV lines panel with SAN move previews and miniboard hover. */
export function TopLinesPanelView({
  evaluation,
  engineEnabled,
  onToggleEngine,
  onPlayLine,
  onHoverFirstUci,
}: TopLinesPanelViewProps) {
  const { t } = useTranslation();
  const [hoverPreview, setHoverPreview] = useState<MoveHoverPreview | null>(null);

  const npsK = evaluation?.lines[0]?.nps
    ? `${Math.round(evaluation.lines[0].nps / 1000)}k nps`
    : '';

  const linesWithFens = useMemo(() => {
    if (!evaluation) return [];
    return evaluation.lines.map((line) => ({
      line,
      steps: computeLineFens(evaluation.fen, line.uciMoves.slice(0, 8)),
    }));
  }, [evaluation]);

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-[#13161C]">
        <div className="flex items-center gap-2 text-xs">
          <Cpu className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-semibold text-slate-200">Stockfish 19 NNUE</span>
          {evaluation && (
            <span className="text-slate-400 tabular-nums flex items-center gap-1">
              <span>
                Depth {evaluation.currentDepth}/{evaluation.targetDepth}
              </span>
              {npsK && <span>· {npsK}</span>}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleEngine}
          title="Toggle engine (E)"
          className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 ${
            engineEnabled
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          <Power className="w-3 h-3" />
          {engineEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="divide-y divide-slate-800/70">
        {!engineEnabled ? (
          <div className="p-3 text-xs text-slate-400">
            {t('analysis.paused')}
          </div>
        ) : !evaluation || evaluation.lines.length === 0 ? (
          <div className="p-3 text-xs text-slate-400">{t('analysis.calculating')}</div>
        ) : (
          linesWithFens.map(({ line, steps }) => {
            const label = formatEvalDisplay(line.scoreType, line.score);
            const positive = line.score >= 0;
            return (
              <div
                key={line.multipv}
                onMouseEnter={() => onHoverFirstUci(line.uciMoves[0] ?? null)}
                onMouseLeave={() => {
                  onHoverFirstUci(null);
                  setHoverPreview(null);
                }}
                className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-slate-800/40 transition-colors"
              >
                <span
                  className={`w-12 text-center py-0.5 rounded font-bold tabular-nums shrink-0 ${
                    positive ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-100'
                  }`}
                >
                  {label}
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap py-0.5">
                  {steps.length > 0
                    ? steps.map((step, idx) => (
                        <button
                          key={`${line.multipv}_${idx}`}
                          type="button"
                          onMouseEnter={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setHoverPreview({
                              fen: step.fen,
                              label: `${step.moveNumber}${step.turn === 'w' ? '.' : '...'} ${step.san}`,
                              rect: r,
                            });
                          }}
                          onMouseLeave={() => setHoverPreview(null)}
                          onClick={() => onPlayLine(line.uciMoves.slice(0, idx + 1))}
                          className={`hover:text-emerald-400 transition-colors ${
                            idx === 0 ? 'font-semibold text-slate-100' : 'text-slate-300'
                          }`}
                        >
                          {step.san}
                        </button>
                      ))
                    : line.sanMoves.slice(0, 8).map((san, idx) => (
                        <button
                          key={`${line.multipv}_${idx}`}
                          type="button"
                          onClick={() => onPlayLine(line.uciMoves.slice(0, idx + 1))}
                          className={`hover:text-emerald-400 transition-colors ${
                            idx === 0 ? 'font-semibold text-slate-100' : 'text-slate-300'
                          }`}
                        >
                          {san}
                        </button>
                      ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      <MiniBoardPopover preview={hoverPreview} />
    </div>
  );
}

/** Store-connected Top-N Stockfish lines panel for Analysis mode. */
export function TopLinesPanel() {
  const liveEval = useAnalysisStore((s) => s.liveEval);
  const engineEnabled = useAnalysisStore((s) => s.engineEnabled);
  const toggleEngine = useAnalysisStore((s) => s.toggleEngine);
  const playPvLineMoves = useAnalysisStore((s) => s.playPvLineMoves);
  const setHoveredPvFirstUci = useAnalysisStore((s) => s.setHoveredPvFirstUci);

  return (
    <TopLinesPanelView
      evaluation={liveEval}
      engineEnabled={engineEnabled}
      onToggleEngine={toggleEngine}
      onPlayLine={playPvLineMoves}
      onHoverFirstUci={setHoveredPvFirstUci}
    />
  );
}
