import { FileUp, FolderPlus, Globe, Loader2, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createTreeFromPgn,
  parseFenStrict,
  splitPgnGames,
  type ParsedPgnGameSummary,
} from '../../core/chess/pgnImport';
import { createTreeFromFen } from '../../core/chess/variationTree';
import {
  fetchChessComArchives,
  fetchChessComMonthGames,
  fetchChessComRecentGames,
  formatChessComArchiveLabel,
  type ImportedGameSummary,
} from '../../services/chessComApi';
import { fetchLichessUserGames } from '../../services/lichessApi';
import { SAMPLE_GAMES } from '../../services/sampleGames';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { useTranslation } from '../../i18n';
import { BoardSetupEditor } from './BoardSetupEditor';

type Tab = 'pgn' | 'chesscom' | 'lichess' | 'setup' | 'samples';
type OnlinePlatform = 'chesscom' | 'lichess';

const USERNAME_STORAGE_KEYS: Record<OnlinePlatform, string> = {
  chesscom: 'chess-analysis:username:chesscom',
  lichess: 'chess-analysis:username:lichess',
};

function readStoredUsername(platform: OnlinePlatform): string {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(USERNAME_STORAGE_KEYS[platform]) ?? ''
      : '';
  } catch {
    return '';
  }
}

function writeStoredUsername(platform: OnlinePlatform, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(USERNAME_STORAGE_KEYS[platform], value);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/** Modal dialog for importing PGN/FEN (single or multi-game), fetching Chess.com/Lichess games, setting up boards, or loading sample games. */
export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const loadTree = useAnalysisStore((s) => s.loadTree);
  const collections = useAnalysisStore((s) => s.collections);
  const createCollection = useAnalysisStore((s) => s.createCollection);
  const saveGamesBatch = useAnalysisStore((s) => s.saveGamesBatch);

  const [tab, setTab] = useState<Tab>('pgn');
  const [textInput, setTextInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [pgnGames, setPgnGames] = useState<ParsedPgnGameSummary[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [usernames, setUsernames] = useState<Record<OnlinePlatform, string>>(() => ({
    chesscom: readStoredUsername('chesscom'),
    lichess: readStoredUsername('lichess'),
  }));
  const [games, setGames] = useState<ImportedGameSummary[]>([]);
  const [chessComArchives, setChessComArchives] = useState<string[]>([]);
  const [selectedArchiveUrl, setSelectedArchiveUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleClearText = () => {
    setTextInput('');
    setPgnGames([]);
    setError(null);
    textareaRef.current?.focus();
  };

  const handleLoadText = () => {
    setError(null);
    const trimmed = textInput.trim();
    try {
      // Heuristic: FEN has 4-6 space-separated fields starting with piece placement slashes
      if (/^[pnbrqkPNBRQK1-8/]+\s+[wb]\s+/.test(trimmed)) {
        const validFen = parseFenStrict(trimmed);
        loadTree(createTreeFromFen(validFen, { Event: 'FEN Analysis' }), 'fen');
        onClose();
        return;
      }

      const parsedList = splitPgnGames(trimmed);
      if (parsedList.length > 1) {
        setPgnGames(parsedList);
        return;
      }

      loadTree(createTreeFromPgn(trimmed), 'pgn');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse PGN or FEN.');
    }
  };

  const handleSelectPgnGame = (game: ParsedPgnGameSummary) => {
    setError(null);
    try {
      loadTree(createTreeFromPgn(game.pgn), 'pgn');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse selected game.');
    }
  };

  const handleSaveAllToCollection = async () => {
    setError(null);
    try {
      let targetColId = selectedCollectionId || undefined;
      if (newCollectionName.trim()) {
        const created = await createCollection(newCollectionName);
        if (created) targetColId = created.id;
      }
      const items = pgnGames.map((g) => ({
        tree: createTreeFromPgn(g.pgn),
        source: 'pgn' as const,
      }));
      await saveGamesBatch(items, targetColId);
      setNewCollectionName('');
      loadTree(items[0].tree, 'pgn', undefined, undefined, targetColId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed saving games to collection.');
    }
  };

  const handleFetchOnline = async (platform: OnlinePlatform) => {
    const targetUser = usernames[platform].trim();
    writeStoredUsername(platform, targetUser);
    setError(null);
    setLoading(true);
    setGames([]);
    setChessComArchives([]);
    setSelectedArchiveUrl('');
    try {
      if (platform === 'chesscom') {
        const archives = await fetchChessComArchives(targetUser);
        if (archives.length === 0) throw new Error('No game archives found for this user.');
        setChessComArchives(archives);
        const { games: fetched, activeArchiveUrl } = await fetchChessComRecentGames(archives, 30);
        setSelectedArchiveUrl(activeArchiveUrl ?? archives[0]);
        setGames(fetched);
      } else {
        const fetched = await fetchLichessUserGames(targetUser, 25);
        setGames(fetched);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch games.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectChessComMonth = async (archiveUrl: string) => {
    setSelectedArchiveUrl(archiveUrl);
    setError(null);
    setLoading(true);
    try {
      const fetched = await fetchChessComMonthGames(archiveUrl);
      setGames(fetched.slice(0, 50));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch games.');
    } finally {
      setLoading(false);
    }
  };

  const importSummaryGame = (g: ImportedGameSummary) => {
    try {
      const tree = createTreeFromPgn(g.pgn);
      loadTree(tree, g.source);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse selected game PGN.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import or Setup Game"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#171A21] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <h2 className="font-semibold text-base text-slate-100">{t('import.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1 px-4 pt-3 border-b border-slate-800 text-xs overflow-x-auto">
          {(
            [
              ['pgn', t('import.pgnTab')],
              ['chesscom', t('import.chesscomTab')],
              ['lichess', t('import.lichessTab')],
              ['setup', t('import.setupTab')],
              ['samples', t('import.samplesTab')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
                setGames([]);
                setChessComArchives([]);
                setSelectedArchiveUrl('');
              }}
              className={`px-3 py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === id
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 overflow-y-auto space-y-3 text-sm">
          {tab === 'pgn' && pgnGames.length > 1 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-400">
                  {t('import.foundGames', { count: pgnGames.length })}
                </span>
                <button
                  type="button"
                  onClick={() => setPgnGames([])}
                  className="text-slate-400 hover:text-slate-200 underline"
                >
                  {t('import.backToPgn')}
                </button>
              </div>

              <div className="divide-y divide-slate-800 max-h-60 overflow-y-auto border border-slate-800 rounded-lg">
                {pgnGames.map((g) => (
                  <button
                    key={g.index}
                    type="button"
                    onClick={() => handleSelectPgnGame(g)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">
                        #{g.index + 1} · {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs{' '}
                        {g.black} {g.blackElo ? `(${g.blackElo})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {[g.event, g.round ? `Rd ${g.round}` : '', g.date, g.eco]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold shrink-0">
                      {g.result}
                    </span>
                  </button>
                ))}
              </div>

              <div className="p-2.5 rounded-xl bg-[#111318] border border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={selectedCollectionId}
                  onChange={(e) => setSelectedCollectionId(e.target.value)}
                  aria-label="Select collection for batch save"
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="">Uncategorized</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Or new collection name..."
                  className="flex-1 min-w-[140px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveAllToCollection()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Save All ({pgnGames.length})
                </button>
              </div>
            </div>
          ) : (
            tab === 'pgn' && (
              <>
                <textarea
                  ref={textareaRef}
                  rows={7}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={t('import.pgnPlaceholder')}
                  className="w-full rounded-lg bg-[#0F1115] border border-slate-700 p-3 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer inline-flex items-center gap-1.5">
                    <FileUp className="w-3.5 h-3.5" />
                    Upload .pgn file
                    <input
                      type="file"
                      accept=".pgn,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const input = e.currentTarget;
                        const file = input.files?.[0];
                        if (!file) return;
                        try {
                          setError(null);
                          const content = await file.text();
                          setTextInput(content);
                          const multi = splitPgnGames(content);
                          if (multi.length > 1) {
                            setPgnGames(multi);
                          }
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Unable to read PGN file.');
                        } finally {
                          input.value = '';
                        }
                      }}
                    />
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearText}
                      disabled={textInput.length === 0}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('import.clear')}
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadText}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                    >
                      {t('import.loadPgnFen')}
                    </button>
                  </div>
                </div>
              </>
            )
          )}

          {(tab === 'chesscom' || tab === 'lichess') && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={usernames[tab]}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setUsernames((prev) => ({ ...prev, [tab]: nextVal }));
                    writeStoredUsername(tab, nextVal);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !loading) {
                      e.preventDefault();
                      void handleFetchOnline(tab);
                    }
                  }}
                  placeholder={t('import.enterUsername', {
                    platform: tab === 'chesscom' ? 'Chess.com' : 'Lichess',
                  })}
                  className="flex-1 rounded-lg bg-[#0F1115] border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleFetchOnline(tab)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {loading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  {t('import.fetchGames')}
                </button>
              </div>

              {tab === 'chesscom' && chessComArchives.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="chesscom-month-select" className="text-slate-400">
                    {t('import.monthLabel')}
                  </label>
                  <select
                    id="chesscom-month-select"
                    value={selectedArchiveUrl}
                    disabled={loading}
                    onChange={(e) => void handleSelectChessComMonth(e.target.value)}
                    className="rounded-lg bg-[#0F1115] border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    {chessComArchives.map((url) => (
                      <option key={url} value={url}>
                        {formatChessComArchiveLabel(url)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="divide-y divide-slate-800 max-h-64 overflow-y-auto border border-slate-800 rounded-lg">
                {games.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => importSummaryGame(g)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">
                        {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                        {g.blackElo ? `(${g.blackElo})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {g.date} {g.opening ? `· ${g.opening}` : ''}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold shrink-0">
                      {g.result}
                    </span>
                  </button>
                ))}
                {!loading && games.length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-500">
                    {t('import.searchHint')}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'setup' && <BoardSetupEditor onClose={onClose} />}

          {tab === 'samples' && (
            <div className="space-y-2">
              {SAMPLE_GAMES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    loadTree(createTreeFromPgn(sample.pgn), 'sample');
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl bg-[#111318] border border-slate-800 hover:border-emerald-500/50 transition-colors"
                >
                  <div className="font-semibold text-sm text-slate-100">{sample.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{sample.subtitle}</div>
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
