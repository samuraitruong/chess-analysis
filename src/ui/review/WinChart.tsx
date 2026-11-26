import type { MoveReview } from '../../core/review/types';

interface WinChartProps {
  moves: MoveReview[];
  currentNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

/** Interactive SVG advantage graph plotting White's win percentage over the game. */
export function WinChart({ moves, currentNodeId, onSelectNode }: WinChartProps) {
  if (moves.length === 0) return null;

  const width = 400;
  const height = 96;
  const stepX = moves.length > 1 ? width / (moves.length - 1) : width;

  const points = moves.map((m, i) => {
    const x = i * stepX;
    const y = height - (Math.max(2, Math.min(98, m.winPctWhiteAfter)) / 100) * height;
    return { x, y, move: m };
  });

  const areaPath = [
    `M 0 ${height}`,
    ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
    `L ${points[points.length - 1].x.toFixed(1)} ${height} Z`,
  ].join(' ');

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const activePoint = points.find((p) => p.move.nodeId === currentNodeId);

  return (
    <div className="bg-[#111318] border border-slate-800 rounded-lg p-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
        <span>Advantage Graph</span>
        <span>Click any point to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 rounded overflow-hidden bg-[#1D2029] cursor-pointer"
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#475569"
          strokeDasharray="3 3"
          strokeWidth={1}
        />
        <path d={areaPath} fill="rgba(241, 245, 249, 0.85)" />
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth={1.6} />

        {points.map((p) => {
          const isMistake =
            p.move.classification === 'blunder' ||
            p.move.classification === 'mistake' ||
            p.move.classification === 'miss';
          const isHighlight =
            p.move.classification === 'brilliant' || p.move.classification === 'great';
          return (
            <g key={p.move.nodeId} onClick={() => onSelectNode(p.move.nodeId)}>
              <circle cx={p.x} cy={p.y} r={8} fill="transparent" />
              {(isMistake || isHighlight) && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill={isHighlight ? '#2dd4bf' : '#ef4444'}
                />
              )}
            </g>
          );
        })}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={0}
            x2={activePoint.x}
            y2={height}
            stroke="#facc15"
            strokeWidth={2}
          />
        )}
      </svg>
    </div>
  );
}
