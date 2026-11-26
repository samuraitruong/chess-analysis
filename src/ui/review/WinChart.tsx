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
  const isSingle = moves.length === 1;
  const stepX = isSingle ? width : width / (moves.length - 1);

  const points = moves.map((m, i) => {
    const x = isSingle ? width / 2 : i * stepX;
    const y = height - (Math.max(2, Math.min(98, m.winPctWhiteAfter)) / 100) * height;
    const sliceStart = isSingle ? 0 : i === 0 ? 0 : (i - 0.5) * stepX;
    const sliceEnd = isSingle ? width : i === moves.length - 1 ? width : (i + 0.5) * stepX;
    return { x, y, sliceStart, sliceWidth: sliceEnd - sliceStart, move: m };
  });

  const areaPath = isSingle
    ? `M 0 ${height} L 0 ${points[0].y.toFixed(1)} L ${width} ${points[0].y.toFixed(1)} L ${width} ${height} Z`
    : [
        `M 0 ${height}`,
        ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
        `L ${points[points.length - 1].x.toFixed(1)} ${height} Z`,
      ].join(' ');

  const linePath = isSingle
    ? `M 0 ${points[0].y.toFixed(1)} L ${width} ${points[0].y.toFixed(1)}`
    : points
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
          if (!isMistake && !isHighlight) return null;
          return (
            <circle
              key={`dot_${p.move.nodeId}`}
              cx={p.x}
              cy={p.y}
              r={3}
              fill={isHighlight ? '#2dd4bf' : '#ef4444'}
              pointerEvents="none"
            />
          );
        })}

        {points.map((p) => {
          const label = `${p.move.moveNumber}${p.move.turn === 'w' ? '.' : '...'} ${p.move.san} (${p.move.evalAfterDisplay}, ${p.move.classification})`;
          return (
            <rect
              key={p.move.nodeId}
              x={p.sliceStart}
              y={0}
              width={p.sliceWidth}
              height={height}
              role="button"
              tabIndex={0}
              aria-label={label}
              onClick={() => onSelectNode(p.move.nodeId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNode(p.move.nodeId);
                }
              }}
              className="fill-transparent hover:fill-white/10 focus:fill-white/15 focus:outline-none cursor-pointer"
            >
              <title>{label}</title>
            </rect>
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
            pointerEvents="none"
          />
        )}
      </svg>
    </div>
  );
}
