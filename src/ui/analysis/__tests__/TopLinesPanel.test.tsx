import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EngineEvaluation } from '../../../core/engine/types';
import { TopLinesPanelView } from '../TopLinesPanel';

describe('TopLinesPanel', () => {
  it('renders up to 5 MultiPV lines and invokes onPlayLine when clicked', () => {
    const onPlay = vi.fn();
    const evaluation: EngineEvaluation = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      targetDepth: 18,
      currentDepth: 16,
      multiPv: 5,
      lines: [1, 2, 3, 4, 5].map((n) => ({
        multipv: n,
        depth: 16,
        scoreType: 'cp',
        score: 40 - n * 5,
        winPct: 54 - n,
        nodes: 100000,
        nps: 850000,
        uciMoves: ['e2e4', 'e7e5'],
        sanMoves: [`Move${n}`, 'e5'],
      })),
      bestMoveUci: 'e2e4',
      ponderUci: null,
      isComplete: false,
      timestamp: Date.now(),
    };

    render(
      <TopLinesPanelView
        evaluation={evaluation}
        engineEnabled={true}
        onToggleEngine={vi.fn()}
        onPlayLine={onPlay}
        onHoverFirstUci={vi.fn()}
      />
    );

    expect(screen.getByText('Depth 16/18')).toBeInTheDocument();
    expect(screen.getByText(/Move5/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Move1/));
    expect(onPlay).toHaveBeenCalledWith(['e2e4']);
  });
});
