import { MessageSquarePlus, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';

const NAG_BUTTONS = ['!!', '!', '!?', '?!', '?', '??'] as const;

/** Inline editor for adding move annotation symbols (NAGs) and comments on the selected move. */
export function MoveAnnotationEditor() {
  const { t } = useTranslation();
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const hasUnsavedChanges = useAnalysisStore((s) => s.hasUnsavedChanges);
  const setMoveComment = useAnalysisStore((s) => s.setMoveComment);
  const setMoveNag = useAnalysisStore((s) => s.setMoveNag);
  const saveCurrentGame = useAnalysisStore((s) => s.saveCurrentGame);

  const node = tree.nodes[currentNodeId];
  const [draft, setDraft] = useState(node?.comment ?? '');

  useEffect(() => {
    setDraft(node?.comment ?? '');
  }, [currentNodeId, node?.comment]);

  if (!node || node.id === tree.rootId) {
    return null;
  }

  const moveLabel = `${node.moveNumber}${node.turn === 'w' ? '.' : '...'} ${node.san}`;

  const commitComment = () => {
    if ((node.comment ?? '') !== draft.trim()) {
      setMoveComment(node.id, draft);
    }
  };

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-2.5 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-400" />
          <span>{t('annotation.noteOn', { move: moveLabel })}</span>
        </div>

        <div className="flex items-center gap-1">
          {NAG_BUTTONS.map((symbol) => {
            const active = node.nag === symbol;
            return (
              <button
                key={symbol}
                type="button"
                aria-label={`Mark ${symbol}`}
                aria-pressed={active}
                onClick={() => setMoveNag(node.id, active ? undefined : symbol)}
                className={`px-1.5 py-0.5 rounded font-bold transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {symbol}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitComment}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitComment();
            }
          }}
          placeholder="Add comment or idea for this move..."
          aria-label="Move comment"
          className="flex-1 rounded-lg bg-[#0F1115] border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
        />
        <button
          type="button"
          onClick={() => {
            setMoveComment(node.id, draft);
            void saveCurrentGame();
          }}
          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 shrink-0"
          title="Save note and analysis to library"
        >
          <Save className="w-3.5 h-3.5" />
          {hasUnsavedChanges || (node.comment ?? '') !== draft.trim() ? 'Save' : 'Saved'}
        </button>
      </div>
    </div>
  );
}
