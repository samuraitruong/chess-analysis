import { History, Trash2, X } from 'lucide-react';
import { useEffect } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Slide-over drawer listing IndexedDB-persisted games with load and delete actions. */
export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const savedGames = useAnalysisStore((s) => s.savedGames);
  const loadSavedGame = useAnalysisStore((s) => s.loadSavedGame);
  const deleteSavedGame = useAnalysisStore((s) => s.deleteSavedGame);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Saved Games"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#171A21] border-l border-slate-800 h-full flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-100">
            <History className="w-4 h-4 text-emerald-400" />
            Saved Games ({savedGames.length})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history drawer"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {savedGames.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Imported and analyzed games will appear here automatically.
            </div>
          ) : (
            savedGames.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-800/40"
              >
                <button
                  type="button"
                  onClick={() => {
                    loadSavedGame(g);
                    onClose();
                  }}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {g.white} vs {g.black} ({g.result})
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {g.opening || g.source.toUpperCase()}
                    {g.whiteAccuracy !== undefined
                      ? ` · Accuracy ${g.whiteAccuracy}% / ${g.blackAccuracy}%`
                      : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteSavedGame(g.id)}
                  className="p-1.5 text-slate-500 hover:text-rose-400"
                  title="Delete saved game"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
