import { Check, Copy, Edit2, Folder, FolderPlus, History, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { exportTreeToPgn } from '../../core/chess/variationTree';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';

type SortOption = 'newest' | 'oldest' | 'accuracy' | 'players';

/** Full Game Library Manager drawer with search, result filter, sorting, collections, and bulk actions. */
export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const savedGames = useAnalysisStore((s) => s.savedGames);
  const collections = useAnalysisStore((s) => s.collections);
  const loadSavedGame = useAnalysisStore((s) => s.loadSavedGame);
  const deleteSavedGame = useAnalysisStore((s) => s.deleteSavedGame);
  const deleteSavedGamesBatch = useAnalysisStore((s) => s.deleteSavedGamesBatch);
  const assignGamesBatchToCollection = useAnalysisStore((s) => s.assignGamesBatchToCollection);
  const createCollection = useAnalysisStore((s) => s.createCollection);
  const renameCollection = useAnalysisStore((s) => s.renameCollection);
  const deleteCollection = useAnalysisStore((s) => s.deleteCollection);
  const assignGameToCollection = useAnalysisStore((s) => s.assignGameToCollection);

  const [filterColId, setFilterColId] = useState<'all' | 'none' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | '1-0' | '0-1' | '1/2-1/2'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [newColName, setNewColName] = useState('');
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColName, setEditingColName] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkColId, setBulkColId] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = savedGames.filter((g) => {
      if (filterColId === 'none' && g.collectionId) return false;
      if (filterColId !== 'all' && filterColId !== 'none' && g.collectionId !== filterColId) {
        return false;
      }
      if (resultFilter !== 'all' && g.result !== resultFilter) return false;
      if (q) {
        const hay = `${g.white} ${g.black} ${g.opening} ${g.source} ${g.tree.headers.Event ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'oldest') return a.updatedAt - b.updatedAt;
      if (sortBy === 'accuracy') {
        const accA = Math.max(a.whiteAccuracy ?? -1, a.blackAccuracy ?? -1);
        const accB = Math.max(b.whiteAccuracy ?? -1, b.blackAccuracy ?? -1);
        return accB - accA;
      }
      if (sortBy === 'players') return a.white.localeCompare(b.white);
      return b.updatedAt - a.updatedAt;
    });
  }, [savedGames, filterColId, resultFilter, searchQuery, sortBy]);

  if (!open) return null;

  const handleCreateCollection = async () => {
    if (!newColName.trim()) return;
    const created = await createCollection(newColName);
    if (created) {
      setNewColName('');
      setFilterColId(created.id);
    }
  };

  const handleRenameSubmit = async (id: string) => {
    if (editingColName.trim()) {
      await renameCollection(id, editingColName);
    }
    setEditingColId(null);
    setEditingColName('');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyGamePgn = async (id: string) => {
    const target = savedGames.find((g) => g.id === id);
    if (!target || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(exportTreeToPgn(target.tree));
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const selectedArray = Array.from(selectedIds);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Saved Games"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#171A21] border-l border-slate-800 h-full flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-100">
            <History className="w-4 h-4 text-emerald-400" />
            {t('history.libraryCount', { count: savedGames.length })}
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

        <div className="p-3 border-b border-slate-800 space-y-2.5 bg-[#13161C]">
          {/* Search + Result + Sort */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('history.searchPlaceholder')}
                aria-label="Search library"
                className="w-full rounded-lg bg-[#0F1115] border border-slate-700 pl-8 pr-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as typeof resultFilter)}
              aria-label="Filter by result"
              className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200"
            >
              <option value="all">{t('history.allResults')}</option>
              <option value="1-0">1-0</option>
              <option value="0-1">0-1</option>
              <option value="1/2-1/2">1/2-1/2</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort library"
              className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200"
            >
              <option value="newest">{t('history.sortNewest')}</option>
              <option value="oldest">{t('history.sortOldest')}</option>
              <option value="accuracy">{t('history.sortAccuracy')}</option>
              <option value="players">{t('history.sortPlayers')}</option>
            </select>
          </div>

          {/* Collection Filter Pills */}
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
              {t('history.all', { count: savedGames.length })}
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
              {t('history.uncategorized', {
                count: savedGames.filter((g) => !g.collectionId).length,
              })}
            </button>
            {collections.map((c) => {
              const count = savedGames.filter((g) => g.collectionId === c.id).length;
              if (editingColId === c.id) {
                return (
                  <input
                    key={c.id}
                    type="text"
                    value={editingColName}
                    autoFocus
                    onChange={(e) => setEditingColName(e.target.value)}
                    onBlur={() => void handleRenameSubmit(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRenameSubmit(c.id);
                      if (e.key === 'Escape') setEditingColId(null);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-emerald-500 text-slate-100 w-28"
                  />
                );
              }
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
                    aria-label={`Rename collection ${c.name}`}
                    onClick={() => {
                      setEditingColId(c.id);
                      setEditingColName(c.name);
                    }}
                    className="px-1 py-1 text-slate-400 hover:text-emerald-400"
                  >
                    <Edit2 className="w-2.5 h-2.5" />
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

          {/* Bulk Action Bar */}
          {selectedArray.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px]">
              <span className="font-semibold text-emerald-300">
                {selectedArray.length} selected
              </span>
              <div className="flex items-center gap-1.5">
                {collections.length > 0 && (
                  <>
                    <select
                      value={bulkColId}
                      onChange={(e) => setBulkColId(e.target.value)}
                      aria-label="Bulk target collection"
                      className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200"
                    >
                      <option value="">Uncategorized</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        await assignGamesBatchToCollection(selectedArray, bulkColId || undefined);
                        setSelectedIds(new Set());
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold"
                    >
                      Move
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await deleteSavedGamesBatch(selectedArray);
                    setSelectedIds(new Set());
                  }}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-slate-400 hover:text-white underline"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {filteredGames.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              No games match the current filter.
            </div>
          ) : (
            filteredGames.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-slate-800/40"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(g.id)}
                  onChange={() => toggleSelect(g.id)}
                  aria-label={`Select ${g.white} vs ${g.black}`}
                  className="accent-emerald-500 shrink-0"
                />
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
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-300 max-w-[96px]"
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
                  onClick={() => void handleCopyGamePgn(g.id)}
                  className="p-1.5 text-slate-400 hover:text-emerald-400"
                  title="Copy game PGN"
                  aria-label={`Copy PGN for ${g.white} vs ${g.black}`}
                >
                  {copiedId === g.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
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
