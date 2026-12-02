import { act, cleanup, render, screen } from '@testing-library/react';
import type { ChessboardOptions } from 'react-chessboard';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTreeFromFen, appendOrFocusMove } from '../../../core/chess/variationTree';
import { DEFAULT_ENGINE_SETTINGS, type EngineEvaluation } from '../../../core/engine/types';
import { emptyClassificationCounts } from '../../../core/review/accuracyAndElo';
import type { GameReviewSummary } from '../../../core/review/types';
import { useAnalysisStore } from '../../../state/useAnalysisStore';
import { AnalysisBoard } from '../AnalysisBoard';

let latestChessboardOptions: ChessboardOptions | undefined;

vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: ChessboardOptions }) => {
    latestChessboardOptions = options;
    return <div data-testid="mock-chessboard" data-position={String(options.position ?? '')} />;
  },
}));

function makeEval(fen: string, scoreCp: number, winPct: number, uci: string): EngineEvaluation {
  return {
    fen,
    targetDepth: 18,
    currentDepth: 18,
    multiPv: 5,
    lines: [
      {
        multipv: 1,
        depth: 18,
        scoreType: 'cp',
        score: scoreCp,
        winPct,
        nodes: 1000,
        nps: 10000,
        uciMoves: [uci],
        sanMoves: [uci],
      },
    ],
    bestMoveUci: uci,
    ponderUci: null,
    isComplete: true,
    timestamp: Date.now(),
  };
}

const initialSnapshot = useAnalysisStore.getState();

afterEach(() => {
  cleanup();
  latestChessboardOptions = undefined;
  useAnalysisStore.setState(initialSnapshot, true);
});

describe('AnalysisBoard', () => {
  it('ignores stale liveEval and stale threatEval whose FEN does not match the current board', () => {
    const base = createTreeFromFen();
    const afterE4 = appendOrFocusMove(base, base.rootId, 'e4')!;
    const currentFen = afterE4.tree.nodes[afterE4.nodeId].fen;
    const staleFen = base.nodes[base.rootId].fen;

    useAnalysisStore.setState({
      tree: afterE4.tree,
      currentNodeId: afterE4.nodeId,
      mode: 'analysis',
      engineSettings: { ...DEFAULT_ENGINE_SETTINGS, showArrows: true, showThreat: true },
      liveEval: makeEval(staleFen, 190, 72, 'd2d4'),
      threatEval: makeEval(staleFen, -150, 35, 'c7c5'),
      hoveredPvFirstUci: null,
      showBestPreview: false,
      reviewSummary: null,
    });

    const { rerender } = render(<AnalysisBoard />);
    expect(screen.getByText('0.0')).toBeInTheDocument();
    expect(latestChessboardOptions?.arrows).toEqual([]);

    const threatFlipFen = `${currentFen.split(' ')[0]} w - - 0 1`;
    act(() => {
      useAnalysisStore.setState({
        liveEval: makeEval(currentFen, 45, 56, 'e7e5'),
        threatEval: makeEval(threatFlipFen, 80, 60, 'g1f3'),
      });
    });
    rerender(<AnalysisBoard />);

    expect(screen.getByText('+0.5')).toBeInTheDocument();
    expect(latestChessboardOptions?.arrows).toHaveLength(2);
    expect(latestChessboardOptions?.arrows?.[0]).toMatchObject({
      startSquare: 'e7',
      endSquare: 'e5',
    });
    expect(latestChessboardOptions?.arrows?.[1]).toMatchObject({
      startSquare: 'g1',
      endSquare: 'f3',
    });
  });

  it('falls back to reviewed evalAfterDisplay in review mode when liveEval is absent or stale', () => {
    const base = createTreeFromFen();
    const afterE4 = appendOrFocusMove(base, base.rootId, 'e4')!;
    const node = afterE4.tree.nodes[afterE4.nodeId];
    const reviewedTree = {
      ...afterE4.tree,
      nodes: {
        ...afterE4.tree.nodes,
        [node.id]: {
          ...node,
          classification: 'best' as const,
          winPctAfter: 58,
        },
      },
    };

    const sideStats = {
      accuracy: 95,
      acpl: 10,
      estimatedElo: 2000,
      counts: emptyClassificationCounts(),
      phases: { opening: 95, middlegame: null, endgame: null },
    };

    const reviewSummary: GameReviewSummary = {
      white: sideStats,
      black: sideStats,
      opening: null,
      analyzedDepth: 16,
      completedAt: Date.now(),
      moves: [
        {
          nodeId: node.id,
          ply: 1,
          moveNumber: 1,
          turn: 'w',
          san: 'e4',
          uci: 'e2e4',
          bestUci: 'e2e4',
          bestSan: 'e4',
          classification: 'best',
          winPctWhiteBefore: 53,
          winPctWhiteAfter: 58,
          winPctLoss: 0,
          cpLoss: 0,
          accuracy: 99,
          phase: 'opening',
          coachText: 'Best move.',
          evalAfterDisplay: '+0.4',
        },
      ],
    };

    useAnalysisStore.setState({
      tree: reviewedTree,
      currentNodeId: node.id,
      mode: 'review',
      liveEval: makeEval(base.nodes[base.rootId].fen, 220, 77, 'd2d4'),
      reviewSummary,
    });

    render(<AnalysisBoard />);
    expect(screen.getByText('+0.4')).toBeInTheDocument();
  });

  it('clears pending promotion modal when the board FEN changes', () => {
    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const tree = createTreeFromFen(promoFen);
    const otherTree = createTreeFromFen();

    useAnalysisStore.setState({
      tree,
      currentNodeId: tree.rootId,
      mode: 'analysis',
      liveEval: null,
      threatEval: null,
    });

    render(<AnalysisBoard />);

    act(() => {
      latestChessboardOptions?.onPieceDrop?.({
        piece: { isSparePiece: false, position: 'a7', pieceType: 'wP' },
        sourceSquare: 'a7',
        targetSquare: 'a8',
      });
    });

    expect(screen.getByRole('button', { name: 'Promote to q' })).toBeInTheDocument();

    act(() => {
      useAnalysisStore.setState({
        tree: otherTree,
        currentNodeId: otherTree.rootId,
      });
    });

    expect(screen.queryByRole('button', { name: 'Promote to q' })).not.toBeInTheDocument();
  });

  it('bounds desktop board width by viewport height and guards clipboard errors in TransportControls', async () => {
    const tree = createTreeFromFen();
    useAnalysisStore.setState({
      tree,
      currentNodeId: tree.rootId,
      mode: 'analysis',
      liveEval: null,
      threatEval: null,
    });

    const { container } = render(<AnalysisBoard />);
    expect(container.firstElementChild?.className).toContain('lg:max-w-[calc(100vh-170px)]');

    // Clipboard rejection does not set "FEN Copied" or throw unhandled rejection
    const writeText = vi.fn().mockRejectedValue(new Error('Clipboard denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const fenBtn = screen.getByRole('button', { name: 'FEN' });
    await act(async () => {
      fenBtn.click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('FEN Copied')).not.toBeInTheDocument();
  });

  it('removes all analysis arrows when mode is play', () => {
    const tree = createTreeFromFen();
    const startFen = tree.nodes[tree.rootId].fen;
    useAnalysisStore.setState({
      tree,
      currentNodeId: tree.rootId,
      mode: 'play',
      hoveredPvFirstUci: 'e2e4',
      showBestPreview: true,
      liveEval: makeEval(startFen, 35, 54, 'd2d4'),
      threatEval: makeEval(startFen, -40, 45, 'e7e5'),
    });

    render(<AnalysisBoard />);
    expect(latestChessboardOptions?.arrows).toEqual([]);
    expect(latestChessboardOptions?.clearArrowsOnPositionChange).toBe(true);
  });

  it('deduplicates arrows sharing the same startSquare and endSquare', () => {
    const tree = createTreeFromFen();
    const startFen = tree.nodes[tree.rootId].fen;
    const dupEval = makeEval(startFen, 35, 54, 'd2d4');
    dupEval.lines.push({ ...dupEval.lines[0], multipv: 2, uciMoves: ['d2d4', 'd7d5'] });

    useAnalysisStore.setState({
      tree,
      currentNodeId: tree.rootId,
      mode: 'analysis',
      hoveredPvFirstUci: null,
      showBestPreview: false,
      liveEval: dupEval,
      threatEval: makeEval(startFen, -40, 45, 'd2d4'),
      engineSettings: { ...DEFAULT_ENGINE_SETTINGS, showThreat: true },
    });

    render(<AnalysisBoard />);
    expect(latestChessboardOptions?.arrows).toHaveLength(1);
    expect(latestChessboardOptions?.arrows?.[0]).toMatchObject({
      startSquare: 'd2',
      endSquare: 'd4',
    });
  });

  it('supports click-to-move, selection highlight, and promotion via onSquareClick', () => {
    const tree = createTreeFromFen();
    useAnalysisStore.setState({
      tree,
      currentNodeId: tree.rootId,
      mode: 'analysis',
      liveEval: null,
      threatEval: null,
    });

    render(<AnalysisBoard />);

    // Click e2 pawn -> selects e2 and highlights legal destinations e3, e4
    act(() => {
      latestChessboardOptions?.onSquareClick?.({
        piece: { pieceType: 'wP' },
        square: 'e2',
      });
    });
    expect(latestChessboardOptions?.squareStyles?.e2).toMatchObject({
      backgroundColor: expect.stringContaining('16, 185, 129'),
      boxShadow: expect.stringContaining('inset'),
    });
    expect(latestChessboardOptions?.squareStyles?.e4).toBeDefined();

    // squareRenderer applies squareStyles directly so custom squareRenderer preserves highlights
    const renderedSquare = latestChessboardOptions?.squareRenderer?.({
      piece: { pieceType: 'wP' },
      square: 'e2',
      children: null,
    });
    expect(renderedSquare).toBeTruthy();
    expect((renderedSquare as { props?: { style?: { backgroundColor?: string } } })?.props?.style?.backgroundColor).toContain('16, 185, 129');

    // Clicking another white piece (d2) switches selection instead of failing
    act(() => {
      latestChessboardOptions?.onSquareClick?.({
        piece: { pieceType: 'wP' },
        square: 'd2',
      });
    });
    expect(latestChessboardOptions?.squareStyles?.d4).toBeDefined();

    // Clicking d4 executes the move and advances the board
    act(() => {
      latestChessboardOptions?.onSquareClick?.({
        piece: null,
        square: 'd4',
      });
    });
    const nextNode = useAnalysisStore.getState().tree.nodes[useAnalysisStore.getState().currentNodeId];
    expect(nextNode.san).toBe('d4');
  });
});
