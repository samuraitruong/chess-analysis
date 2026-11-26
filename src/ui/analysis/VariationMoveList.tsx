import { ArrowUpCircle, Trash2 } from 'lucide-react';
import { Fragment } from 'react';
import type { MoveNode } from '../../core/chess/types';
import { getMainLineIds } from '../../core/chess/variationTree';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Interactive variation-tree move list supporting main line, inline sidelines, promotion, and deletion. */
export function VariationMoveList() {
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const goToNode = useAnalysisStore((s) => s.goToNode);
  const promoteNodeVariation = useAnalysisStore((s) => s.promoteNodeVariation);
  const deleteNodeVariation = useAnalysisStore((s) => s.deleteNodeVariation);

  const mainIds = getMainLineIds(tree).slice(1); // skip root
  const rows: Array<{ moveNumber: number; whiteId?: string; blackId?: string }> = [];

  for (const id of mainIds) {
    const node = tree.nodes[id];
    if (!node) continue;
    if (node.turn === 'w') {
      rows.push({ moveNumber: node.moveNumber, whiteId: id });
    } else {
      const last = rows[rows.length - 1];
      if (last && !last.blackId && last.moveNumber === node.moveNumber) {
        last.blackId = id;
      } else {
        rows.push({ moveNumber: node.moveNumber, blackId: id });
      }
    }
  }

  const renderMoveChip = (nodeId?: string) => {
    if (!nodeId) return <span className="text-slate-600">—</span>;
    const node = tree.nodes[nodeId];
    if (!node) return null;
    const isActive = nodeId === currentNodeId;
    const meta = node.classification ? CLASSIFICATION_META[node.classification] : null;

    return (
      <button
        type="button"
        onClick={() => goToNode(nodeId)}
        className={`w-full text-left px-2 py-1 rounded text-xs font-medium flex items-center justify-between gap-1 transition-colors ${
          isActive
            ? 'bg-emerald-600 text-white'
            : 'text-slate-200 hover:bg-slate-800'
        }`}
      >
        <span>{node.san}</span>
        {meta && (
          <span
            className="text-[10px] font-bold"
            style={{ color: isActive ? '#fff' : meta.color }}
          >
            {meta.symbol}
          </span>
        )}
      </button>
    );
  };

  const renderSidelines = (nodeId?: string) => {
    if (!nodeId) return null;
    const node = tree.nodes[nodeId];
    const parent = node?.parentId ? tree.nodes[node.parentId] : null;
    if (!parent || parent.childrenIds[0] !== nodeId || parent.childrenIds.length <= 1) {
      return null;
    }

    return (
      <div className="col-span-3 pl-6 py-1 flex flex-wrap items-center gap-1 text-[11px] bg-slate-900/50 rounded my-0.5">
        {parent.childrenIds.slice(1).map((altId) => {
          const chain: string[] = [];
          let cur: MoveNode | undefined = tree.nodes[altId];
          while (cur) {
            chain.push(cur.id);
            const nextId: string | undefined = cur.childrenIds[0];
            cur = nextId ? tree.nodes[nextId] : undefined;
          }
          return (
            <div key={altId} className="inline-flex flex-wrap items-center gap-1 bg-slate-800/80 px-1.5 py-0.5 rounded">
              <span className="text-slate-500">(</span>
              {chain.map((cid, idx) => {
                const cn = tree.nodes[cid];
                if (!cn) return null;
                const prevNode = idx > 0 ? tree.nodes[chain[idx - 1]] : null;
                const prefix =
                  cn.turn === 'w'
                    ? `${cn.moveNumber}.`
                    : idx === 0 || prevNode?.comment
                      ? `${cn.moveNumber}... `
                      : '';
                return (
                  <Fragment key={cid}>
                    <button
                      type="button"
                      onClick={() => goToNode(cid)}
                      className={`px-1 rounded ${
                        cid === currentNodeId
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-emerald-400'
                      }`}
                    >
                      {prefix}
                      {cn.san}
                    </button>
                    {cn.comment && (
                      <span className="text-slate-400 italic px-0.5">{cn.comment}</span>
                    )}
                  </Fragment>
                );
              })}
              <span className="text-slate-500">)</span>
              <button
                type="button"
                title="Promote variation to main line"
                onClick={() => promoteNodeVariation(altId)}
                className="text-slate-400 hover:text-emerald-400 ml-0.5"
              >
                <ArrowUpCircle className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete variation"
                onClick={() => deleteNodeVariation(altId)}
                className="text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-2 h-full overflow-y-auto">
      {rows.length === 0 ? (
        <div className="p-4 text-xs text-slate-400 text-center">
          No moves yet. Drag pieces on the board or import a PGN to begin analysis.
        </div>
      ) : (
        <div className="grid grid-cols-[36px_1fr_1fr] gap-x-1 gap-y-0.5 items-center">
          {rows.map((row) => (
            <div key={`${row.moveNumber}_${row.whiteId ?? row.blackId}`} className="contents">
              <span className="text-xs text-slate-500 tabular-nums text-right pr-1.5">
                {row.moveNumber}.
              </span>
              <div>{renderMoveChip(row.whiteId)}</div>
              <div>{renderMoveChip(row.blackId)}</div>
              {renderSidelines(row.whiteId)}
              {renderSidelines(row.blackId)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
