import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createTreeFromPgn } from '../../../core/chess/pgnImport';
import { appendOrFocusMove } from '../../../core/chess/variationTree';
import { useAnalysisStore } from '../../../state/useAnalysisStore';
import { VariationMoveList } from '../VariationMoveList';

const initialSnapshot = useAnalysisStore.getState();

describe('VariationMoveList', () => {
  afterEach(() => {
    cleanup();
    useAnalysisStore.setState(initialSnapshot, true);
  });

  it('renders N... prefix for Black-starting sidelines and shows inline comments', () => {
    let tree = createTreeFromPgn('1. e4 e5 2. Nf3 Nc6');
    const root = tree.nodes[tree.rootId];
    const e4Id = root.childrenIds[0];
    // Branch 1...c5 as a Black sideline after 1. e4
    const sicilian = appendOrFocusMove(tree, e4Id, 'c5')!;
    tree = sicilian.tree;
    const whiteReply = appendOrFocusMove(tree, sicilian.nodeId, 'Nf3')!;
    tree = {
      ...whiteReply.tree,
      nodes: {
        ...whiteReply.tree.nodes,
        [sicilian.nodeId]: {
          ...whiteReply.tree.nodes[sicilian.nodeId],
          comment: 'Sicilian Defense',
        },
      },
    };

    useAnalysisStore.setState({ tree, currentNodeId: e4Id });
    render(<VariationMoveList />);

    expect(screen.getByRole('button', { name: '1... c5' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2.Nf3' })).toBeInTheDocument();
    expect(screen.getByText('Sicilian Defense')).toBeInTheDocument();
  });

  it('renders main-line comments, NAGs, and clock annotations', () => {
    const tree = createTreeFromPgn(
      '1. e4? { [%eval -0.5] } { Dubious opening choice. } { [%clk 0:59:10] } 1... e5'
    );
    const e4Id = tree.nodes[tree.rootId].childrenIds[0];
    useAnalysisStore.setState({ tree, currentNodeId: e4Id });
    render(<VariationMoveList />);

    expect(screen.getByText('Dubious opening choice.')).toBeInTheDocument();
    expect(screen.getByText('59:10')).toBeInTheDocument();
    expect(screen.getByText('?')).toBeInTheDocument();
  });

  it('formats Chess.com day.hh:mm:ss and hh:mm:ss clocks concisely', () => {
    const tree = createTreeFromPgn(
      '1. e4 { [%clk 0.00:33:33] } 1... e5 { [%clk 1:05:09] } 2. Nf3 { [%clk 2.03:04:05] }'
    );
    useAnalysisStore.setState({ tree, currentNodeId: tree.rootId });
    render(<VariationMoveList />);

    expect(screen.getByText('33:33')).toBeInTheDocument();
    expect(screen.getByText('1:05:09')).toBeInTheDocument();
    expect(screen.getByText('2d 03:04:05')).toBeInTheDocument();
  });

  it('shows mini-board popover when hovering a move', () => {
    const tree = createTreeFromPgn('1. e4 e5');
    const e4Id = tree.nodes[tree.rootId].childrenIds[0];
    useAnalysisStore.setState({ tree, currentNodeId: e4Id });
    render(<VariationMoveList />);

    const e5Btn = screen.getByRole('button', { name: 'e5' });
    fireEvent.mouseEnter(e5Btn);
    expect(screen.getByRole('tooltip', { name: 'Position after 1... e5' })).toBeInTheDocument();
    fireEvent.mouseLeave(e5Btn);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('colors reviewed move names with their classification color', () => {
    const tree = createTreeFromPgn('1. e4 e5');
    const e4Id = tree.nodes[tree.rootId].childrenIds[0];
    const e5Id = tree.nodes[e4Id].childrenIds[0];
    tree.nodes[e4Id] = { ...tree.nodes[e4Id], classification: 'blunder' };
    tree.nodes[e5Id] = { ...tree.nodes[e5Id], classification: 'brilliant' };

    useAnalysisStore.setState({ tree, currentNodeId: tree.rootId });
    render(<VariationMoveList />);

    expect(screen.getByText('e4')).toHaveStyle({ color: '#ef4444' });
    expect(screen.getByText('e5')).toHaveStyle({ color: '#2dd4bf' });
  });
});
