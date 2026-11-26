import { useEffect, useState } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { AnalysisPanel } from '../analysis/AnalysisPanel';
import { AnalysisBoard } from '../board/AnalysisBoard';
import { useKeyboardShortcuts } from '../board/useKeyboardShortcuts';
import { HistoryDrawer } from '../library/HistoryDrawer';
import { ImportModal } from '../library/ImportModal';
import { PlayVsBotPanel } from '../play/PlayVsBotPanel';
import { ReviewPanel } from '../review/ReviewPanel';
import { TopBar } from './TopBar';

/** Main workspace layout combining TopBar, interactive AnalysisBoard, mode sidebar, and modals. */
export function WorkspaceShell() {
  const mode = useAnalysisStore((s) => s.mode);
  const lastError = useAnalysisStore((s) => s.lastError);
  const clearError = useAnalysisStore((s) => s.clearError);
  const initializeApp = useAnalysisStore((s) => s.initializeApp);

  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useKeyboardShortcuts(importOpen || historyOpen);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0F1115] text-slate-100">
      <TopBar
        onOpenImport={() => setImportOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {lastError && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
          <span>{lastError}</span>
          <button type="button" onClick={clearError} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 max-w-[1920px] w-full mx-auto p-2 sm:p-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] xl:grid-cols-[minmax(0,1fr)_minmax(400px,500px)] lg:grid-rows-[minmax(0,1fr)] gap-4">
        <section className="flex items-center justify-center min-h-0">
          <AnalysisBoard />
        </section>

        <aside className="min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden">
          {mode === 'review' && <ReviewPanel />}
          {mode === 'analysis' && <AnalysisPanel />}
          {mode === 'play' && <PlayVsBotPanel />}
        </aside>
      </main>

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
