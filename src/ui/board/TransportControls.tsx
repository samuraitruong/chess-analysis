import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { exportTreeToPgn } from '../../core/chess/variationTree';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Playback transport, board flip, and FEN/PGN clipboard copy bar. */
export function TransportControls() {
  const { t } = useTranslation();
  const jumpStart = useAnalysisStore((s) => s.jumpStart);
  const jumpEnd = useAnalysisStore((s) => s.jumpEnd);
  const stepMove = useAnalysisStore((s) => s.stepMove);
  const flipBoard = useAnalysisStore((s) => s.flipBoard);
  const resetBoard = useAnalysisStore((s) => s.resetBoard);
  const autoPlaying = useAnalysisStore((s) => s.autoPlaying);
  const toggleAutoPlay = useAnalysisStore((s) => s.toggleAutoPlay);
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const [copied, setCopied] = useState<'fen' | 'pgn' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copyText = async (type: 'fen' | 'pgn') => {
    if (!navigator.clipboard?.writeText) return;
    const text =
      type === 'fen' ? tree.nodes[currentNodeId]?.fen ?? '' : exportTreeToPgn(tree);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(null), 1500);
    } catch {
      // Ignore clipboard write errors when permissions are unavailable
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 bg-[#171A21] border border-slate-800 rounded-lg">
      <div className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1">
        <button
          type="button"
          onClick={jumpStart}
          title="First move (↑)"
          aria-label="First move"
          className="p-2.5 sm:p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronFirst className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => stepMove(-1)}
          title="Previous move (←)"
          aria-label="Previous move"
          className="p-2.5 sm:p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={toggleAutoPlay}
          title="Play / Pause (Space)"
          aria-label="Play / Pause"
          className="p-2.5 sm:p-2 rounded-md bg-slate-800 hover:bg-slate-700 text-emerald-400 transition-colors"
        >
          {autoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => stepMove(1)}
          title="Next move (→)"
          aria-label="Next move"
          className="p-2.5 sm:p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={jumpEnd}
          title="Last move (↓)"
          aria-label="Last move"
          className="p-2.5 sm:p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronLast className="w-4 h-4" />
        </button>
      </div>

      <div className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1.5">
        <button
          type="button"
          onClick={flipBoard}
          title="Flip board (F)"
          aria-label="Flip board"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <Repeat className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetBoard}
          title="Reset board to starting position"
          aria-label="Reset board"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void copyText('fen')}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied === 'fen' ? t('transport.fenCopied') : t('transport.fen')}
        </button>
        <button
          type="button"
          onClick={() => void copyText('pgn')}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied === 'pgn' ? t('transport.pgnCopied') : t('transport.pgn')}
        </button>
      </div>
    </div>
  );
}
