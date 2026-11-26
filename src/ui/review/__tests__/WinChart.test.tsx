import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MoveReview } from '../../../core/review/types';
import { WinChart } from '../WinChart';

function makeMove(nodeId: string, winPctWhiteAfter: number, moveNumber = 1): MoveReview {
  return {
    nodeId,
    ply: moveNumber * 2 - 1,
    moveNumber,
    turn: 'w',
    san: 'e4',
    uci: 'e2e4',
    bestUci: 'e2e4',
    bestSan: 'e4',
    classification: 'best',
    winPctWhiteBefore: 52,
    winPctWhiteAfter,
    winPctLoss: 0,
    cpLoss: 0,
    accuracy: 99,
    phase: 'opening',
    coachText: 'Good',
    evalAfterDisplay: '+0.4',
  };
}

describe('WinChart', () => {
  it('renders a non-zero-width band and full-width hit slice when there is only 1 move', () => {
    const onSelectNode = vi.fn();
    const { container } = render(
      <WinChart
        moves={[makeMove('only-node', 60)]}
        currentNodeId="only-node"
        onSelectNode={onSelectNode}
      />
    );

    const areaPath = container.querySelector('path');
    expect(areaPath?.getAttribute('d')).toContain('L 400');

    const slice = screen.getByRole('button');
    expect(slice.tagName.toLowerCase()).toBe('rect');
    expect(slice.getAttribute('width')).toBe('400');
    expect(slice.getAttribute('height')).toBe('96');

    fireEvent.click(slice);
    expect(onSelectNode).toHaveBeenCalledWith('only-node');
  });

  it('renders full-height clickable and keyboard-accessible slice targets for multiple moves', () => {
    const onSelectNode = vi.fn();
    const moves = [
      makeMove('n1', 55, 1),
      makeMove('n2', 70, 2),
      makeMove('n3', 40, 3),
    ];
    render(<WinChart moves={moves} currentNodeId="n2" onSelectNode={onSelectNode} />);

    const slices = screen.getAllByRole('button');
    expect(slices).toHaveLength(3);
    for (const slice of slices) {
      expect(slice.tagName.toLowerCase()).toBe('rect');
      expect(slice.getAttribute('height')).toBe('96');
      expect(slice.getAttribute('tabindex')).toBe('0');
    }

    fireEvent.click(slices[0]);
    expect(onSelectNode).toHaveBeenCalledWith('n1');

    fireEvent.keyDown(slices[2], { key: 'Enter' });
    expect(onSelectNode).toHaveBeenCalledWith('n3');

    fireEvent.keyDown(slices[1], { key: ' ' });
    expect(onSelectNode).toHaveBeenCalledWith('n2');
  });
});
