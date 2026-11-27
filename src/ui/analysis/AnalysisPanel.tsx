import { MoveAnnotationEditor } from './MoveAnnotationEditor';
import { TopLinesPanel } from './TopLinesPanel';
import { VariationMoveList } from './VariationMoveList';

/** Live analysis sidebar pairing Top-5 engine lines, move notes, and the variation move tree. */
export function AnalysisPanel() {
  return (
    <div className="flex flex-col gap-3 lg:h-full lg:overflow-hidden">
      <TopLinesPanel />
      <div className="lg:flex-1 min-h-[160px] lg:overflow-hidden">
        <VariationMoveList />
      </div>
      <MoveAnnotationEditor />
    </div>
  );
}
