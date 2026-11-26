import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createTreeFromPgn } from '../../../core/chess/pgnImport';
import { getMainLineIds } from '../../../core/chess/variationTree';
import type { MoveReview } from '../../../core/review/types';
import { useAnalysisStore } from '../../../state/useAnalysisStore';
import { CoachCard } from '../CoachCard';

const initialSnapshot = useAnalysisStore.getState();

describe('CoachCard', () => {
  afterEach(() => {
    cleanup();
    useAnalysisStore.setState(initialSnapshot, true);
  });

  it('displays the best move line and plays it onto the board when View Line is clicked', () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Qh5');
    const ids = getMainLineIds(tree);
    const qh5Id = ids[3];

    useAnalysisStore.setState({ tree, currentNodeId: qh5Id });

    const review: MoveReview = {
      nodeId: qh5Id,
      ply: 3,
      moveNumber: 2,
      turn: 'w',
      san: 'Qh5',
      uci: 'd1h5',
      bestUci: 'g1f3',
      bestSan: 'Nf3',
      bestLineUci: ['g1f3', 'b8c6', 'f1b5'],
      bestLineSan: ['Nf3', 'Nc6', 'Bb5'],
      classification: 'inaccuracy',
      winPctWhiteBefore: 53,
      winPctWhiteAfter: 47,
      winPctLoss: 6,
      cpLoss: 55,
      accuracy: 79,
      phase: 'opening',
      coachText: 'Qh5 is a slight inaccuracy (-0.1). Nf3 was stronger.',
      evalAfterDisplay: '-0.1',
    };

    render(<CoachCard review={review} />);

    expect(screen.getByText('Best Move Line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nf3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nc6' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bb5' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /View Line/i }));

    const nextState = useAnalysisStore.getState();
    const activeNode = nextState.tree.nodes[nextState.currentNodeId];
    expect(activeNode.san).toBe('Bb5');
  });
});
