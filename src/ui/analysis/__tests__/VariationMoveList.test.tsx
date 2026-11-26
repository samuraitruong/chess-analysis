import { cleanup, render, screen } from '@testing-library/react';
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
});
