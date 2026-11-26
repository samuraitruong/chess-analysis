import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EngineEvaluation } from '../../../core/engine/types';
import { TopLinesPanelView } from '../TopLinesPanel';

describe('TopLinesPanel', () => {
  it('renders up to 5 MultiPV lines and invokes onPlayLine when clicked', () => {
    const onPlay = vi.fn();
    const sampleLines = [
      { uciMoves: ['e2e4', 'e7e5'], sanMoves: ['e4', 'e5'] },
      { uciMoves: ['d2d4', 'd7d5'], sanMoves: ['d4', 'd5'] },
      { uciMoves: ['c2c4', 'e7e5'], sanMoves: ['c4', 'e5'] },
      { uciMoves: ['g1f3', 'd7d5'], sanMoves: ['Nf3', 'd5'] },
      { uciMoves: ['b1c3', 'd7d5'], sanMoves: ['Nc3', 'd5'] },
    ];
    const evaluation: EngineEvaluation = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      targetDepth: 18,
      currentDepth: 16,
      multiPv: 5,
      lines: sampleLines.map((sample, idx) => ({
        multipv: idx + 1,
        depth: 16,
        scoreType: 'cp',
        score: 40 - (idx + 1) * 5,
        winPct: 54 - (idx + 1),
        nodes: 100000,
        nps: 850000,
        uciMoves: sample.uciMoves,
        sanMoves: sample.sanMoves,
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
    expect(screen.getByRole('button', { name: 'Nc3' })).toBeInTheDocument();
    const e4Btn = screen.getByRole('button', { name: 'e4' });
    fireEvent.mouseEnter(e4Btn);
    expect(screen.getByRole('tooltip', { name: 'Position after 1. e4' })).toBeInTheDocument();
    fireEvent.mouseLeave(e4Btn);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.click(e4Btn);
    expect(onPlay).toHaveBeenCalledWith(['e2e4']);
  });
});
