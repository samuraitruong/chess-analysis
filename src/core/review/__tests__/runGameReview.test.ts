import { describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../chess/pgnImport';
import { appendOrFocusMove, createTreeFromFen } from '../../chess/variationTree';
import type { EngineEvaluation } from '../../engine/types';
import { runGameReview } from '../runGameReview';

function makeEval(fen: string, depth: number, overrides?: Partial<EngineEvaluation>): EngineEvaluation {
  return {
    fen,
    targetDepth: depth,
    currentDepth: depth,
    multiPv: 2,
    lines: [
      {
        multipv: 1,
        depth,
        scoreType: fen.includes('Q') && fen.includes('f7') ? 'mate' : 'cp',
        score: fen.includes('b') ? 30 : 25,
        winPct: 53,
        nodes: 1000,
        nps: 50000,
        uciMoves: ['e2e4'],
        sanMoves: ['e4'],
      },
      {
        multipv: 2,
        depth,
        scoreType: 'cp',
        score: 10,
        winPct: 51,
        nodes: 1000,
        nps: 50000,
        uciMoves: ['d2d4'],
        sanMoves: ['d4'],
      },
    ],
    bestMoveUci: 'e2e4',
    ponderUci: null,
    isComplete: true,
    timestamp: Date.now(),
    ...overrides,
  };
}

describe('runGameReview', () => {
  it('analyzes main line plies, uses eval cache hits, and computes GameReviewSummary', async () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    const getCached = vi.fn().mockResolvedValue(null);
    const setCached = vi.fn().mockResolvedValue(undefined);
    const progressCalls: number[] = [];

    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }): Promise<EngineEvaluation> => {
      return makeEval(fen, depth);
    });

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition },
      cache: { get: getCached, set: setCached },
      onProgress: (done) => progressCalls.push(done),
    });

    expect(summary.moves).toHaveLength(7);
    expect(summary.white.accuracy).toBeGreaterThan(0);
    expect(summary.black.estimatedElo).toBeGreaterThanOrEqual(400);
    expect(progressCalls[progressCalls.length - 1]).toBe(8); // root + 7 plies
    expect(setCached).toHaveBeenCalled();
  });

  it('skips engine analysis and cache writes on cache hits', async () => {
    const tree = createTreeFromPgn('1. e4 e5 1-0');
    const cachedMap = new Map<string, EngineEvaluation>();
    const rootFen = tree.nodes[tree.rootId].fen;
    cachedMap.set(rootFen, makeEval(rootFen, 16));

    const getCached = vi.fn(async (fen: string) => cachedMap.get(fen) ?? null);
    const setCached = vi.fn().mockResolvedValue(undefined);
    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) => makeEval(fen, depth));

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition },
      cache: { get: getCached, set: setCached },
    });

    expect(summary.moves).toHaveLength(2);
    expect(getCached).toHaveBeenCalledTimes(3);
    expect(getCached).toHaveBeenCalledWith(rootFen, 10, 3);
    expect(analyzePosition).toHaveBeenCalledTimes(2);
    expect(setCached).toHaveBeenCalledTimes(2);
  });

  it('aborts review when AbortSignal is already aborted or triggered mid-run', async () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Nf3 Nc6');
    const controller = new AbortController();
    let callCount = 0;

    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) => {
      callCount += 1;
      if (callCount === 2) {
        controller.abort();
      }
      return makeEval(fen, depth);
    });

    await expect(
      runGameReview({
        tree,
        depth: 12,
        analyzer: { analyzePosition },
        signal: controller.signal,
      })
    ).rejects.toThrow('Game review cancelled');

    expect(analyzePosition).toHaveBeenCalledTimes(2);
  });

  it('marks opening book moves with book classification and 100 accuracy, and handles empty tree', async () => {
    const emptyTree = createTreeFromFen();
    const emptySummary = await runGameReview({
      tree: emptyTree,
      depth: 12,
      analyzer: {
        analyzePosition: vi.fn(async ({ fen, depth }) => makeEval(fen, depth)),
      },
    });

    expect(emptySummary.moves).toHaveLength(0);
    expect(emptySummary.opening).toBeNull();
    expect(emptySummary.analyzedDepth).toBe(12);

    const bookTree = createTreeFromPgn('[WhiteElo "1500"]\n[BlackElo "1550"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
    const bookSummary = await runGameReview({
      tree: bookTree,
      depth: 12,
      analyzer: {
        analyzePosition: vi.fn(async ({ fen, depth }) => makeEval(fen, depth)),
      },
    });

    expect(bookSummary.opening).not.toBeNull();
    expect(bookSummary.moves[0].classification).toBe('book');
    expect(bookSummary.moves[0].accuracy).toBe(100);
    expect(bookSummary.moves[0].phase).toBe('opening');
  });

  it('treats terminal mate score=0 with winPct=100 as winning mate without penalizing cpLoss', async () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }): Promise<EngineEvaluation> => {
      const isCheckmatePos = fen.includes('1Qpp');
      return makeEval(fen, depth, {
        bestMoveUci: isCheckmatePos ? null : 'h5f7',
        lines: [
          {
            multipv: 1,
            depth,
            scoreType: isCheckmatePos ? 'mate' : 'cp',
            score: isCheckmatePos ? 0 : 1200,
            winPct: isCheckmatePos ? 100 : 99,
            nodes: isCheckmatePos ? 0 : 1000,
            nps: isCheckmatePos ? 0 : 50000,
            uciMoves: isCheckmatePos ? [] : ['h5f7'],
            sanMoves: isCheckmatePos ? [] : ['Qxf7#'],
          },
        ],
      });
    });

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition },
    });

    const mateMove = summary.moves[summary.moves.length - 1];
    expect(mateMove.san).toBe('Qxf7#');
    expect(mateMove.cpLoss).toBe(0);
    expect(mateMove.evalAfterDisplay).toBe('#');
  });

  it('grades an alternative as best only when post-move outcome matches or stays within tolerance, not when refuted', async () => {
    const tree = createTreeFromPgn('1. a3');
    const rootFen = tree.nodes[tree.rootId].fen;
    const makeBefore = (fen: string, depth: number) =>
      makeEval(fen, depth, {
        lines: [
          {
            multipv: 1,
            depth,
            scoreType: 'cp',
            score: 100,
            winPct: 60,
            nodes: 1000,
            nps: 50000,
            uciMoves: ['e2e4'],
            sanMoves: ['e4'],
          },
          {
            multipv: 2,
            depth,
            scoreType: 'cp',
            score: 100,
            winPct: 60,
            nodes: 1000,
            nps: 50000,
            uciMoves: ['a2a3'],
            sanMoves: ['a3'],
          },
        ],
      });

    // 1. Resulting position confirms equal cp outcome even if winPct differs slightly
    const matchedSummary = await runGameReview({
      tree,
      depth: 12,
      analyzer: {
        analyzePosition: vi.fn(async ({ fen, depth }) =>
          fen === rootFen
            ? makeBefore(fen, depth)
            : makeEval(fen, depth, {
                lines: [
                  {
                    multipv: 1,
                    depth,
                    scoreType: 'cp',
                    score: 100,
                    winPct: 58,
                    nodes: 1000,
                    nps: 50000,
                    uciMoves: ['d7d5'],
                    sanMoves: ['d5'],
                  },
                ],
              })
        ),
      },
    });
    expect(matchedSummary.moves[0].classification).toBe('best');
    expect(matchedSummary.moves[0].winPctLoss).toBe(0);
    expect(matchedSummary.moves[0].cpLoss).toBe(0);
    expect(matchedSummary.moves[0].accuracy).toBe(100);

    // 2. If deeper post-move analysis refutes the move (-200 cp / 30%), do NOT override it to best
    const refutedSummary = await runGameReview({
      tree,
      depth: 12,
      analyzer: {
        analyzePosition: vi.fn(async ({ fen, depth }) =>
          fen === rootFen
            ? makeBefore(fen, depth)
            : makeEval(fen, depth, {
                lines: [
                  {
                    multipv: 1,
                    depth,
                    scoreType: 'cp',
                    score: -200,
                    winPct: 30,
                    nodes: 1000,
                    nps: 50000,
                    uciMoves: ['d7d5'],
                    sanMoves: ['d5'],
                  },
                ],
              })
        ),
      },
    });
    expect(refutedSummary.moves[0].classification).toBe('blunder');
  });

  it.each([55, 30])(
    'does not label an evaluation-only win-chance drop as a miss (%s%% after the reply)',
    async (replyWinPct) => {
      const tree = createTreeFromPgn('1. a3 a6');
      const rootFen = tree.nodes[tree.rootId].fen;
      const whiteMoveId = tree.nodes[tree.rootId].childrenIds[0];
      const blackReplyId = tree.nodes[whiteMoveId].childrenIds[0];
      const afterWhiteMoveFen = tree.nodes[whiteMoveId].fen;
      const afterBlackReplyFen = tree.nodes[blackReplyId].fen;
      const makeLine = (
        fen: string,
        depth: number,
        score: number,
        winPct: number,
        uci: string,
        san: string
      ): EngineEvaluation =>
        makeEval(fen, depth, {
          bestMoveUci: uci,
          lines: [
            {
              multipv: 1,
              depth,
              scoreType: 'cp',
              score,
              winPct,
              nodes: 1000,
              nps: 50000,
              uciMoves: [uci],
              sanMoves: [san],
            },
          ],
        });
      const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) => {
        if (fen === rootFen) return makeLine(fen, depth, 500, 88, 'e2e4', 'e4');
        if (fen === afterWhiteMoveFen) return makeLine(fen, depth, -200, 30, 'a7a6', 'a6');
        if (fen === afterBlackReplyFen) {
          return makeLine(fen, depth, replyWinPct === 55 ? 20 : -200, replyWinPct, 'g1f3', 'Nf3');
        }
        return makeEval(fen, depth);
      });

      const summary = await runGameReview({
        tree,
        depth: 12,
        analyzer: { analyzePosition },
      });

      expect(summary.moves[0].classification).toBe('blunder');
    }
  );

  it.each([
    { bestCp: 50, afterCp: 0, bestWinPct: 56, afterWinPct: 50, expected: 'inaccuracy' },
    { bestCp: 100, afterCp: -200, bestWinPct: 60, afterWinPct: 48, expected: 'miss' },
  ] as const)(
    'uses the evaluation loss to classify a missed material-winning tactic as $expected',
    async ({ bestCp, afterCp, bestWinPct, afterWinPct, expected }) => {
      const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
      const emptyTree = createTreeFromFen(fen);
      const appended = appendOrFocusMove(emptyTree, emptyTree.rootId, {
        from: 'e1',
        to: 'f1',
      });
      if (!appended) throw new Error('Failed to create the test move');
      const tree = appended.tree;
      const rootFen = tree.nodes[tree.rootId].fen;
      const analyzePosition = vi.fn(
        async ({ fen: positionFen, depth }: { fen: string; depth: number }) => {
          if (positionFen === rootFen) {
            return makeEval(positionFen, depth, {
              bestMoveUci: 'd5c7',
              lines: [
                {
                  multipv: 1,
                  depth,
                  scoreType: 'cp',
                  score: bestCp,
                  winPct: bestWinPct,
                  nodes: 1000,
                  nps: 50000,
                  uciMoves: ['d5c7', 'e8d8', 'c7a8'],
                  sanMoves: ['Nc7+', 'Kd8', 'Nxa8'],
                },
              ],
            });
          }

          return makeEval(positionFen, depth, {
            lines: [
              {
                multipv: 1,
                depth,
                scoreType: 'cp',
                score: afterCp,
                winPct: afterWinPct,
                nodes: 1000,
                nps: 50000,
                uciMoves: ['a8a1'],
                sanMoves: ['Ra1'],
              },
            ],
          });
        }
      );

      const summary = await runGameReview({
        tree,
        depth: 12,
        analyzer: { analyzePosition },
      });

      expect(summary.moves[0].classification).toBe(expected);
    }
  );

  it('naturally compresses evaluation loss in an already-lost position without false blunder escalation', async () => {
    const tree = createTreeFromPgn('1. a3');
    const rootFen = tree.nodes[tree.rootId].fen;
    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) =>
      makeEval(fen, depth, {
        bestMoveUci: fen === rootFen ? 'e2e4' : 'd7d5',
        lines: [
          {
            multipv: 1,
            depth,
            scoreType: 'cp',
            score: fen === rootFen ? -360 : -450,
            winPct: fen === rootFen ? 14 : 8,
            nodes: 1000,
            nps: 50000,
            uciMoves: [fen === rootFen ? 'e2e4' : 'd7d5'],
            sanMoves: [fen === rootFen ? 'e4' : 'd5'],
          },
        ],
      })
    );

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition },
    });

    expect(summary.moves[0].classification).toBe('inaccuracy');
    expect(summary.moves[0].cpLoss).toBe(90);
  });

  it('distributes review positions across multiple parallel analyzers', async () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
    const workerA = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) =>
      makeEval(fen, depth)
    );
    const workerB = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) =>
      makeEval(fen, depth)
    );

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition: workerA },
      analyzers: [{ analyzePosition: workerA }, { analyzePosition: workerB }],
    });

    expect(summary.moves).toHaveLength(6);
    expect(workerA.mock.calls.length).toBeGreaterThan(0);
    expect(workerB.mock.calls.length).toBeGreaterThan(0);
    expect(workerA.mock.calls.length + workerB.mock.calls.length).toBe(7);
  });
});
