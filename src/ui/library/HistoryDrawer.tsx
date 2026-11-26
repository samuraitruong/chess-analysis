import { Folder, FolderPlus, History, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Slide-over drawer listing IndexedDB-persisted games and collections with filter, create, assign, load, and delete actions. */
export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const savedGames = useAnalysisStore((s) => s.savedGames);
  const collections = useAnalysisStore((s) => s.collections);
  const loadSavedGame = useAnalysisStore((s) => s.loadSavedGame);
  const deleteSavedGame = useAnalysisStore((s) => s.deleteSavedGame);
  const createCollection = useAnalysisStore((s) => s.createCollection);
  const deleteCollection = useAnalysisStore((s) => s.deleteCollection);
  const assignGameToCollection = useAnalysisStore((s) => s.assignGameToCollection);

  const [filterColId, setFilterColId] = useState<'all' | 'none' | string>('all');
  const [newColName, setNewColName] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filteredGames = savedGames.filter((g) => {
    if (filterColId === 'all') return true;
    if (filterColId === 'none') return !g.collectionId;
    return g.collectionId === filterColId;
  });

  const handleCreateCollection = async () => {
    if (!newColName.trim()) return;
    const created = await createCollection(newColName);
    if (created) {
      setNewColName('');
      setFilterColId(created.id);
    }
  };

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

        <div className="p-3 border-b border-slate-800 space-y-2 bg-[#13161C]">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFilterColId('all')}
              className={`px-2 py-1 rounded-md font-medium ${
                filterColId === 'all'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              All ({savedGames.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterColId('none')}
              className={`px-2 py-1 rounded-md font-medium ${
                filterColId === 'none'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Uncategorized ({savedGames.filter((g) => !g.collectionId).length})
            </button>
            {collections.map((c) => {
              const count = savedGames.filter((g) => g.collectionId === c.id).length;
              return (
                <div key={c.id} className="inline-flex items-center bg-slate-800 rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setFilterColId(c.id)}
                    className={`px-2 py-1 font-medium inline-flex items-center gap-1 ${
                      filterColId === c.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <Folder className="w-3 h-3" />
                    {c.name} ({count})
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete collection ${c.name}`}
                    onClick={() => {
                      if (filterColId === c.id) setFilterColId('all');
                      void deleteCollection(c.id);
                    }}
                    className="px-1 py-1 text-slate-400 hover:text-rose-400"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex gap-1.5 text-xs">
            <input
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreateCollection();
                }
              }}
              placeholder="New collection name..."
              aria-label="New collection name"
              className="flex-1 rounded-lg bg-[#0F1115] border border-slate-700 px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => void handleCreateCollection()}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-medium inline-flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Create
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {filteredGames.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              No games in this view.
            </div>
          ) : (
            filteredGames.map((g) => (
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
                {collections.length > 0 && (
                  <select
                    value={g.collectionId ?? ''}
                    aria-label={`Assign collection for ${g.white} vs ${g.black}`}
                    onChange={(e) =>
                      void assignGameToCollection(g.id, e.target.value || undefined)
                    }
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-300 max-w-[110px]"
                  >
                    <option value="">None</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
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
