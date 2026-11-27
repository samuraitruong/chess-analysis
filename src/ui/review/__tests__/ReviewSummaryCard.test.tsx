import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { emptyClassificationCounts } from '../../../core/review/accuracyAndElo';
import type { GameReviewSummary, MoveReview } from '../../../core/review/types';
import { ReviewSummaryCard } from '../ReviewSummaryCard';

function makeMove(
  nodeId: string,
  turn: 'w' | 'b',
  classification: MoveReview['classification'],
  moveNumber = 1
): MoveReview {
  return {
    nodeId,
    ply: moveNumber * 2 - (turn === 'w' ? 1 : 0),
    moveNumber,
    turn,
    san: turn === 'w' ? 'e4' : 'e5',
    uci: turn === 'w' ? 'e2e4' : 'e7e5',
    bestUci: 'd2d4',
    bestSan: 'd4',
    classification,
    winPctWhiteBefore: 50,
    winPctWhiteAfter: 30,
    winPctLoss: 20,
    cpLoss: 200,
    accuracy: 40,
    phase: 'middlegame',
    coachText: 'Test',
    evalAfterDisplay: '-1.5',
  };
}

describe('ReviewSummaryCard', () => {
  it('displays White & Black accuracy, estimated Elo, and opening badge', () => {
    const summary: GameReviewSummary = {
      white: {
        accuracy: 91.4,
        acpl: 14,
        estimatedElo: 2350,
        counts: { ...emptyClassificationCounts(), best: 12, brilliant: 1 },
        phases: { opening: 96, middlegame: 90, endgame: null },
      },
      black: {
        accuracy: 74.2,
        acpl: 48,
        estimatedElo: 1425,
        counts: { ...emptyClassificationCounts(), blunder: 2 },
        phases: { opening: 85, middlegame: 70, endgame: null },
      },
      opening: { eco: 'C50', name: 'Italian Game' },
      moves: [],
      analyzedDepth: 16,
      completedAt: Date.now(),
    };

    render(<ReviewSummaryCard summary={summary} whiteName="Morphy" blackName="Duke" />);
    expect(screen.getByText('91.4%')).toBeInTheDocument();
    expect(screen.getByText('74.2%')).toBeInTheDocument();
    expect(screen.getByText('~2350')).toBeInTheDocument();
    expect(screen.getByText('~1425')).toBeInTheDocument();
    expect(screen.getByText(/C50.*Italian Game/)).toBeInTheDocument();
    expect(screen.getByText('Book')).toBeInTheDocument();
    expect(screen.getByText('Excellent')).toBeInTheDocument();
    expect(screen.getByText('Good')).toBeInTheDocument();
  });

  it('jumps and cycles through matching moves when clicking a classification count', () => {
    const moves: MoveReview[] = [
      makeMove('w1', 'w', 'best', 1),
      makeMove('b1', 'b', 'blunder', 1),
      makeMove('w2', 'w', 'mistake', 2),
      makeMove('b2', 'b', 'blunder', 2),
    ];
    const summary: GameReviewSummary = {
      white: {
        accuracy: 85,
        acpl: 25,
        estimatedElo: 1900,
        counts: { ...emptyClassificationCounts(), best: 1, mistake: 1 },
        phases: { opening: 85, middlegame: null, endgame: null },
      },
      black: {
        accuracy: 50,
        acpl: 120,
        estimatedElo: 700,
        counts: { ...emptyClassificationCounts(), blunder: 2 },
        phases: { opening: 50, middlegame: null, endgame: null },
      },
      opening: null,
      moves,
      analyzedDepth: 16,
      completedAt: Date.now(),
    };

    const onSelectNode = vi.fn();
    const { rerender } = render(
      <ReviewSummaryCard
        summary={summary}
        whiteName="White"
        blackName="Black"
        moves={moves}
        currentNodeId="w1"
        onSelectNode={onSelectNode}
      />
    );

    const blackBlunderBtn = screen.getByRole('button', { name: /Black.*Blunder/i });
    fireEvent.click(blackBlunderBtn);
    expect(onSelectNode).toHaveBeenCalledWith('b1');

    // Already on first Black blunder -> cycles to second Black blunder
    rerender(
      <ReviewSummaryCard
        summary={summary}
        whiteName="White"
        blackName="Black"
        moves={moves}
        currentNodeId="b1"
        onSelectNode={onSelectNode}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Black.*Blunder/i }));
    expect(onSelectNode).toHaveBeenCalledWith('b2');

    // Already on last Black blunder -> wraps back to first Black blunder
    rerender(
      <ReviewSummaryCard
        summary={summary}
        whiteName="White"
        blackName="Black"
        moves={moves}
        currentNodeId="b2"
        onSelectNode={onSelectNode}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Black.*Blunder/i }));
    expect(onSelectNode).toHaveBeenLastCalledWith('b1');

    // White mistake count jumps to w2
    fireEvent.click(screen.getByRole('button', { name: /White.*Mistake/i }));
    expect(onSelectNode).toHaveBeenLastCalledWith('w2');
  });
});
