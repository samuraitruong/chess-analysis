import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyClassificationCounts } from '../../../core/review/accuracyAndElo';
import type { GameReviewSummary } from '../../../core/review/types';
import { ReviewSummaryCard } from '../ReviewSummaryCard';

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
  });
});
