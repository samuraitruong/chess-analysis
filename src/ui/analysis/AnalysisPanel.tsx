import { TopLinesPanel } from './TopLinesPanel';
import { VariationMoveList } from './VariationMoveList';

/** Live analysis sidebar pairing Top-5 engine lines with the variation move tree. */
export function AnalysisPanel() {
  return (
    <div className="flex flex-col gap-3 h-full overflow-hidden">
      <TopLinesPanel />
      <div className="flex-1 min-h-[200px] overflow-hidden">
        <VariationMoveList />
      </div>
    </div>
  );
}
