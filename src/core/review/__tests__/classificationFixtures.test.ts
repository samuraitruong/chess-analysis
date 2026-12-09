import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../chess/pgnImport';
import type { EngineEvaluation } from '../../engine/types';
import { classifyMove } from '../classifier';
import { detectHangingPieceAfterMove, detectLineTacticalWin } from '../coachFeedback';
import { runGameReview } from '../runGameReview';

function makeEval(
  fen: string,
  depth: number,
  overrides?: Partial<EngineEvaluation>
): EngineEvaluation {
  return {
    fen,
    targetDepth: depth,
    currentDepth: depth,
    multiPv: 3,
    lines: [
      {
        multipv: 1,
        depth,
        scoreType: 'cp',
        score: 0,
        winPct: 50,
        nodes: 1000,
        nps: 50000,
        uciMoves: ['e2e4'],
        sanMoves: ['e4'],
      },
    ],
    bestMoveUci: 'e2e4',
    ponderUci: null,
    isComplete: true,
    timestamp: Date.now(),
    ...overrides,
  };
}

describe('classificationFixtures', () => {
  describe('SEE-aware tactical detectors', () => {
    it('rejects truncated odd-ply trades in detectLineTacticalWin and accepts real 3- and 5-ply wins', () => {
      // 1. Re1 Re8 2. Rxe8+ ends on ply 3 before Black recaptures Qxe8
      const tradeFen = '3q1rk1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
      expect(detectLineTacticalWin(tradeFen, ['d1e1', 'f8e8', 'e1e8'], 'w', 6)).toBe(false);

      // Real 3-ply knight fork winning a rook
      const forkFen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
      expect(detectLineTacticalWin(forkFen, ['d5c7', 'e8d8', 'c7a8'], 'w', 6)).toBe(true);

      // Real 5-ply tactical win (1. Nc7+ Ke7 2. Rd7+ Kf6 3. Nxa8)
      const fivePlyFen = 'r3k3/8/8/3N4/8/8/8/3RK3 w - - 0 1';
      expect(
        detectLineTacticalWin(fivePlyFen, ['d5c7', 'e8e7', 'd1d7', 'e7f6', 'c7a8'], 'w', 6)
      ).toBe(true);
    });

    it('does not flag a normal piece trade as a hanging piece, while catching genuinely hanging pieces', () => {
      // Normal trade: 1. Qxd8 allows 1...Rxd8 (net 0)
      const tradeBefore = '3qr1k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
      const tradeChess = new Chess(tradeBefore);
      tradeChess.move({ from: 'd1', to: 'd8' });
      expect(
        detectHangingPieceAfterMove(tradeChess.fen(), 'w', tradeBefore, 'd1d8', 'e8d8')
      ).toBeNull();

      // Genuine blunder: 1. Qd8 onto an empty square attacked by Re8
      const hangBefore = '4r1k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
      const hangChess = new Chess(hangBefore);
      hangChess.move({ from: 'd1', to: 'd8' });
      expect(
        detectHangingPieceAfterMove(hangChess.fen(), 'w', hangBefore, 'd1d8', 'e8d8')
      ).toEqual({
        pieceName: 'queen',
        square: 'd8',
      });
    });
  });

  describe('miss vs blunder and mistake vs blunder matrix', () => {
    const base = {
      isBook: false,
      playedUci: 'a2a3',
      bestUci: 'd2d4',
      turn: 'w' as const,
      secondBestWinPctWhiteBefore: 50,
      bestScoreTypeBefore: 'cp' as const,
      afterScoreType: 'cp' as const,
      isPieceSacrifice: false,
    };

    it('labels failing to punish an opponent blunder while remaining equal/better as miss', () => {
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 68,
          winPctWhiteAfter: 50,
          prevOpponentWinPctLoss: 18,
        })
      ).toBe('miss');
    });

    it('labels missing a sharp unique tactic into an equal position as miss', () => {
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 72,
          secondBestWinPctWhiteBefore: 52,
          winPctWhiteAfter: 50,
        })
      ).toBe('miss');
    });

    it('labels missing a tactic while collapsing into a lost position (+4 -> -3) as blunder', () => {
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 86,
          secondBestWinPctWhiteBefore: 55,
          winPctWhiteAfter: 20,
          missedTacticalOpportunity: true,
          gaveTacticalOpportunity: true,
        })
      ).toBe('blunder');
    });

    it('separates short mate misses (miss), mate into getting mated (blunder), and deep horizon mate drift (good)', () => {
      // Missed M2 into balanced 0.0 -> miss
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 99.9,
          winPctWhiteAfter: 50,
          bestScoreTypeBefore: 'mate',
          bestScoreBefore: 2,
        })
      ).toBe('miss');

      // Missed M2 into getting mated -> blunder
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 99.9,
          winPctWhiteAfter: 0.2,
          bestScoreTypeBefore: 'mate',
          bestScoreBefore: 2,
          afterScoreType: 'mate',
          afterScore: -1,
        })
      ).toBe('blunder');

      // Missed deep M8 into still-crushing +8.0 (96.5% EP, delta 3.4) -> good (not miss)
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 99.8,
          winPctWhiteAfter: 96.5,
          bestScoreTypeBefore: 'mate',
          bestScoreBefore: 8,
          afterScoreType: 'cp',
          afterScore: 800,
        })
      ).toBe('good');
    });

    it('labels non-tactical winning positional drift as mistake rather than miss or blunder', () => {
      // +3.5 (~78%) -> +1.8 (~64%), multiple playable lines (secondGap = 3) -> mistake
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 78,
          secondBestWinPctWhiteBefore: 75,
          winPctWhiteAfter: 64,
        })
      ).toBe('mistake');
    });

    it('cleanly separates mistake vs blunder in equal and already-lost positions', () => {
      // Equal position: 12% drop -> mistake; 22% drop -> blunder
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 52,
          winPctWhiteAfter: 40,
        })
      ).toBe('mistake');
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 52,
          winPctWhiteAfter: 30,
        })
      ).toBe('blunder');

      // Flipping +1.2 (~66%) -> -1.5 (~32%) -> blunder
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 66,
          winPctWhiteAfter: 32,
        })
      ).toBe('blunder');

      // Already lost (-4.0 ~12% -> -6.5 ~5%): delta 7 -> inaccuracy, not blunder
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 12,
          winPctWhiteAfter: 5,
        })
      ).toBe('inaccuracy');

      // Already lost (-3.5 ~15% -> -3.6 ~14.5%): delta 0.5 -> best
      expect(
        classifyMove({
          ...base,
          bestWinPctWhiteBefore: 15,
          winPctWhiteAfter: 14.5,
        })
      ).toBe('best');
    });
  });

  describe('game review integration invariants', () => {
    it('gives the exact same move classification regardless of what the opponent actually plays next', async () => {
      const punishedTree = createTreeFromPgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0');
      const sparedTree = createTreeFromPgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qe2');

      const evalForPos = (fen: string, depth: number): EngineEvaluation => {
        if (fen.includes('Qh5') || fen.includes('2B1P3/8/PPPP1PPP/RNB1K1NR b')) {
          return makeEval(fen, depth, {
            bestMoveUci: 'g7g6',
            lines: [
              {
                multipv: 1,
                depth,
                scoreType: 'cp',
                score: 0,
                winPct: 50,
                nodes: 1000,
                nps: 50000,
                uciMoves: ['g7g6'],
                sanMoves: ['g6'],
              },
            ],
          });
        }
        // Position after 3...Nf6 (before White's 4th move)
        if (fen.includes('5n2') || fen.includes('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w')) {
          return makeEval(fen, depth, {
            bestMoveUci: 'h5f7',
            lines: [
              {
                multipv: 1,
                depth,
                scoreType: 'mate',
                score: 1,
                winPct: 99.9,
                nodes: 1000,
                nps: 50000,
                uciMoves: ['h5f7'],
                sanMoves: ['Qxf7#'],
              },
            ],
          });
        }
        // After 4. Qe2 (White missed mate, game roughly equal)
        if (fen.includes('4Q2') || fen.includes('RNB1K1NR b')) {
          return makeEval(fen, depth, {
            bestMoveUci: 'f8e7',
            lines: [
              {
                multipv: 1,
                depth,
                scoreType: 'cp',
                score: 20,
                winPct: 52,
                nodes: 1000,
                nps: 50000,
                uciMoves: ['f8e7'],
                sanMoves: ['Be7'],
              },
            ],
          });
        }
        return makeEval(fen, depth);
      };

      const punishedSummary = await runGameReview({
        tree: punishedTree,
        depth: 12,
        analyzer: { analyzePosition: vi.fn(async ({ fen, depth }) => evalForPos(fen, depth)) },
      });
      const sparedSummary = await runGameReview({
        tree: sparedTree,
        depth: 12,
        analyzer: { analyzePosition: vi.fn(async ({ fen, depth }) => evalForPos(fen, depth)) },
      });

      // Ply 6 is 3...Nf6 in both games
      expect(punishedSummary.moves[5].san).toBe('Nf6');
      expect(sparedSummary.moves[5].san).toBe('Nf6');
      expect(punishedSummary.moves[5].classification).toBe('blunder');
      expect(sparedSummary.moves[5].classification).toBe('blunder');
    });

    it('bypasses FEN cache and passes full move history for repeated positions', async () => {
      const tree = createTreeFromPgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6');
      const getCached = vi.fn().mockResolvedValue(null);
      const setCached = vi.fn().mockResolvedValue(undefined);
      const analyzePosition = vi.fn(
        async ({
          fen,
          depth,
        }: {
          fen: string;
          startFen?: string;
          moves?: string[];
          depth: number;
        }) => makeEval(fen, depth)
      );

      await runGameReview({
        tree,
        depth: 12,
        analyzer: { analyzePosition },
        cache: { get: getCached, set: setCached },
      });

      // Root (ply 0), after 2...Ng8 (ply 4), after 1...Nf6 (ply 2), after 3...Nf6 (ply 6) repeat
      // Unique positions (ply 1: Nf3, ply 3: Ng1, ply 5: Nf3? Wait: ply 1 and ply 5 also repeat!)
      // Only ply 3 (2. Ng1) is unique, so getCached/setCached should be skipped for repeated plies.
      expect(getCached).toHaveBeenCalledTimes(1);
      expect(setCached).toHaveBeenCalledTimes(1);

      const lastCall = analyzePosition.mock.calls.find((c) => c[0].moves?.length === 6)?.[0];
      expect(lastCall?.startFen).toBe(tree.nodes[tree.rootId].fen);
      expect(lastCall?.moves).toEqual(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6']);
    });
  });
});
