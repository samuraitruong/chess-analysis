import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../chess/pgnImport';
import type { EngineEvaluation } from '../../engine/types';
import { wdlToExpectedPointsPct } from '../../engine/uciParser';
import { classifyMove, detectPieceSacrifice } from '../classifier';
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

  describe('brilliant and great sacrifices (including mating queen sacs)', () => {
    it('classifies a forced-mate queen sacrifice as brilliant when no trivial mate/win existed without it', () => {
      // 1. Qxf7+ forces 1...Rxf7 2. Re8# (or 1...Kh8 2. Qxf8#)
      const queenSacMateFen = '5rk1/5ppp/q7/8/8/8/Q4PPP/4R1K1 w - - 0 1';
      const isSac = detectPieceSacrifice(queenSacMateFen, 'a2f7', 'w');
      expect(isSac).toBe(true);

      expect(
        classifyMove({
          isBook: false,
          playedUci: 'a2f7',
          bestUci: 'a2f7',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 60,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          bestScoreBefore: 2,
          afterScore: -1,
          isPieceSacrifice: isSac,
          legalMoveCount: 28,
        })
      ).toBe('brilliant');

      // Even from an already-better (+85%) attacking position, finding a forced-mate queen sac is brilliant
      expect(
        classifyMove({
          isBook: false,
          playedUci: 'a2f7',
          bestUci: 'a2f7',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 85,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          bestScoreBefore: 2,
          afterScore: -1,
          isPieceSacrifice: isSac,
          legalMoveCount: 28,
        })
      ).toBe('brilliant');

      // If another forced mate already existed (>= 92% second best), keep it as best rather than brilliant
      expect(
        classifyMove({
          isBook: false,
          playedUci: 'a2f7',
          bestUci: 'a2f7',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 99.8,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          bestScoreBefore: 2,
          afterScore: -1,
          isPieceSacrifice: isSac,
          legalMoveCount: 28,
        })
      ).toBe('best');
    });

    it('detects indirect sacrifices where another piece (e.g. queen) is intentionally left en prise', () => {
      // Qd4 is attacked by Nc6; playing 1. Rg3 leaves the queen en prise
      const indirectSacFen = '5rk1/5ppp/2n5/8/3Q4/4R3/1B3PPP/6K1 w - - 0 1';
      const isSac = detectPieceSacrifice(indirectSacFen, 'e3g3', 'w');
      expect(isSac).toBe(true);

      expect(
        classifyMove({
          isBook: false,
          playedUci: 'e3g3',
          bestUci: 'e3g3',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 55,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          bestScoreBefore: 3,
          afterScore: -2,
          isPieceSacrifice: isSac,
          legalMoveCount: 30,
        })
      ).toBe('brilliant');
    });

    it('does not award brilliant on a forced single legal move and awards great for unique non-sacrifice mates', () => {
      expect(
        classifyMove({
          isBook: false,
          playedUci: 'a2f7',
          bestUci: 'a2f7',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: null,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          isPieceSacrifice: true,
          legalMoveCount: 1,
        })
      ).toBe('best');

      expect(
        classifyMove({
          isBook: false,
          playedUci: 'e1e8',
          bestUci: 'e1e8',
          turn: 'w',
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 50,
          winPctWhiteAfter: 99.9,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          isPieceSacrifice: false,
          legalMoveCount: 25,
        })
      ).toBe('great');
    });

    it('classifies the real-game 33...Qe2+ knockout queen sacrifice as brilliant via WDL and knockout jump', async () => {
      const pgn =
        '1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. Nc3 Nxc3 6. dxc3 Nc6 7. Be3 Bf5 ' +
        '8. Qd5 Qd7 9. O-O-O Be7 10. h4 a6 11. Kb1 h6 12. Re1 Be6 13. Qd2 O-O-O 14. Nd4 Nxd4 ' +
        '15. Bxd4 Rhg8 16. c4 h5 17. b3 g6 18. f3 Rde8 19. Qf2 Kb8 20. Be2 Qd8 21. g4 Bf6 ' +
        '22. Bd3 Bd7 23. Reg1 Bc6 24. Rh3 Qe7 25. Kc1 Qe6 26. Kd2 Be5 27. c3 Bf4+ 28. Kc2 Re7 ' +
        '29. Rhh1 Rge8 30. gxh5 gxh5 31. Rg7 Bd7 32. Qg2 c5 33. Bf2 Qe2+';
      const tree = createTreeFromPgn(pgn);
      const fenBefore = '1k2r3/1p1brpR1/p2pq3/2p4p/2P2b1P/1PPB1P2/P1K2BQ1/7R b - - 1 33';
      const fenAfter = '1k2r3/1p1brpR1/p2p4/2p4p/2P2b1P/1PPB1P2/P1K1qBQ1/7R w - - 2 34';

      expect(detectPieceSacrifice(fenBefore, 'e6e2', 'b')).toBe(true);

      // Stockfish 19 WDL calibration keeps 33...Qf6 (+1.55) below 82% for Black
      const bestEpWhite = wdlToExpectedPointsPct({ win: 0, draw: 0, loss: 1000 });
      const secondEpWhite = wdlToExpectedPointsPct({ win: 0, draw: 65, loss: 935 });
      expect(100 - secondEpWhite).toBeLessThan(82);

      // Even if a steeper Win% curve gives 86% to 33...Qf6, the knockout jump (+1.55 -> +5.21) earns brilliant
      expect(
        classifyMove({
          isBook: false,
          playedUci: 'e6e2',
          bestUci: 'e6e2',
          turn: 'b',
          bestWinPctWhiteBefore: bestEpWhite,
          secondBestWinPctWhiteBefore: 14, // 86% for Black
          winPctWhiteAfter: bestEpWhite,
          bestScoreTypeBefore: 'cp',
          secondBestScoreTypeBefore: 'cp',
          afterScoreType: 'cp',
          bestScoreBefore: -521,
          secondBestScoreBefore: -155,
          afterScore: -565,
          isPieceSacrifice: true,
        })
      ).toBe('brilliant');

      // Counterexample: already up +5.0 -> +7.0 is trivially winning, so keep as best
      expect(
        classifyMove({
          isBook: false,
          playedUci: 'e6e2',
          bestUci: 'e6e2',
          turn: 'b',
          bestWinPctWhiteBefore: 2,
          secondBestWinPctWhiteBefore: 5, // 95% for Black
          winPctWhiteAfter: 2,
          bestScoreTypeBefore: 'cp',
          secondBestScoreTypeBefore: 'cp',
          afterScoreType: 'cp',
          bestScoreBefore: -700,
          secondBestScoreBefore: -500,
          afterScore: -700,
          isPieceSacrifice: true,
        })
      ).toBe('best');

      // End-to-end runGameReview on the full game
      const summary = await runGameReview({
        tree,
        depth: 16,
        analyzer: {
          analyzePosition: vi.fn(async ({ fen, depth }) => {
            if (fen === fenBefore) {
              return makeEval(fen, depth, {
                bestMoveUci: 'e6e2',
                lines: [
                  {
                    multipv: 1,
                    depth,
                    scoreType: 'cp',
                    score: -521,
                    winPct: bestEpWhite,
                    wdl: { win: 0, draw: 0, loss: 1000 },
                    nodes: 317819,
                    nps: 120000,
                    uciMoves: ['e6e2', 'd3e2', 'e7e2'],
                    sanMoves: ['Qe2+', 'Bxe2', 'Rxe2+'],
                  },
                  {
                    multipv: 2,
                    depth,
                    scoreType: 'cp',
                    score: -155,
                    winPct: secondEpWhite,
                    wdl: { win: 0, draw: 65, loss: 935 },
                    nodes: 317819,
                    nps: 120000,
                    uciMoves: ['e6f6'],
                    sanMoves: ['Qf6'],
                  },
                ],
              });
            }
            if (fen === fenAfter) {
              return makeEval(fen, depth, {
                bestMoveUci: 'd3e2',
                lines: [
                  {
                    multipv: 1,
                    depth,
                    scoreType: 'cp',
                    score: -565,
                    winPct: bestEpWhite,
                    wdl: { win: 0, draw: 0, loss: 1000 },
                    nodes: 77477,
                    nps: 151000,
                    uciMoves: ['d3e2', 'e7e2'],
                    sanMoves: ['Bxe2', 'Rxe2+'],
                  },
                ],
              });
            }
            return makeEval(fen, depth);
          }),
        },
      });

      const lastMove = summary.moves[summary.moves.length - 1];
      expect(lastMove.san).toBe('Qe2+');
      expect(lastMove.classification).toBe('brilliant');
    });

    it('does not treat counter-attacking a queen or knight while a piece is attacked by a pawn as a brilliant sacrifice', () => {
      // Rook on a4 attacked by pawn b5; White plays defended Bg5 counter-attacking Qd8 (both defended and undefended)
      const counterDefendedQueenFen = '3q1rk1/5ppp/8/1p6/R7/5N2/5PPP/2B3K1 w - - 0 1';
      expect(detectPieceSacrifice(counterDefendedQueenFen, 'c1g5', 'w')).toBe(false);

      const counterUndefendedQueenFen = '3q2k1/5ppp/8/1p6/R7/5N2/5PPP/2B3K1 w - - 0 1';
      expect(detectPieceSacrifice(counterUndefendedQueenFen, 'c1g5', 'w')).toBe(false);

      // Rook on a4 attacked by pawn b5; White plays c5 counter-attacking Qd6
      const pawnCounterQueenFen = '5k2/5ppp/3q4/1p6/R1P5/8/5PPP/6K1 w - - 0 1';
      expect(detectPieceSacrifice(pawnCounterQueenFen, 'c4c5', 'w')).toBe(false);

      // Knight on f3 attacked by pawn g4; White plays d5 counter-attacking Nc6
      const counterKnightFen =
        'r1bqkbnr/pppp1ppp/2n5/8/3P2p1/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 1';
      expect(detectPieceSacrifice(counterKnightFen, 'd4d5', 'w')).toBe(false);

      expect(
        classifyMove({
          isBook: false,
          playedUci: 'c1g5',
          bestUci: 'c1g5',
          turn: 'w',
          bestWinPctWhiteBefore: 60,
          secondBestWinPctWhiteBefore: 52,
          winPctWhiteAfter: 60,
          bestScoreTypeBefore: 'cp',
          afterScoreType: 'cp',
          isPieceSacrifice: detectPieceSacrifice(counterDefendedQueenFen, 'c1g5', 'w'),
        })
      ).toBe('best');
    });
  });

  describe('great move tightening', () => {
    const baseGreat = {
      isBook: false,
      playedUci: 'd1h5',
      bestUci: 'd1h5',
      turn: 'w' as const,
      bestWinPctWhiteBefore: 78,
      secondBestWinPctWhiteBefore: 48,
      winPctWhiteAfter: 78,
      bestScoreTypeBefore: 'cp' as const,
      afterScoreType: 'cp' as const,
      isPieceSacrifice: false,
      legalMoveCount: 25,
    };

    it('rejects routine recaptures, check evasions, tap-in mates, promotions, and already-winning gaps', () => {
      // Routine recapture / capturing a piece just dropped on prevTo
      expect(classifyMove({ ...baseGreat, isCaptureOnPrevSquare: true })).toBe('best');

      // Forced check evasion (<= 5 legal moves while in check)
      expect(classifyMove({ ...baseGreat, inCheckBefore: true, legalMoveCount: 5 })).toBe('best');

      // Tap-in checkmate on the board
      expect(
        classifyMove({
          ...baseGreat,
          bestWinPctWhiteBefore: 99.9,
          secondBestWinPctWhiteBefore: 50,
          winPctWhiteAfter: 100,
          bestScoreTypeBefore: 'mate',
          afterScoreType: 'mate',
          afterScore: 0,
        })
      ).toBe('best');

      // Obvious pawn promotion
      expect(classifyMove({ ...baseGreat, playedUci: 'e7e8q', bestUci: 'e7e8q', isPromotion: true })).toBe('best');

      // Already winning even on 2nd-best line (88 vs 62 -> gap 26, but secondBest > 52)
      expect(
        classifyMove({
          ...baseGreat,
          bestWinPctWhiteBefore: 88,
          secondBestWinPctWhiteBefore: 62,
          winPctWhiteAfter: 88,
        })
      ).toBe('best');
    });

    it('awards great for genuine only-winning and only-saving moves', () => {
      // Only winning move (best 78%, second-best 48% -> gap 30)
      expect(classifyMove(baseGreat)).toBe('great');

      // Only saving move from a losing alternative (best 52%, second-best 22% -> gap 30)
      expect(
        classifyMove({
          ...baseGreat,
          bestWinPctWhiteBefore: 52,
          secondBestWinPctWhiteBefore: 22,
          winPctWhiteAfter: 52,
        })
      ).toBe('great');
    });

    it('does not classify an obvious recapture in a real game (1. e4 d5 2. exd5 Qxd5) as great', async () => {
      const tree = createTreeFromPgn('1. e4 d5 2. exd5 Qxd5');
      const afterExd5Fen = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';

      const summary = await runGameReview({
        tree,
        depth: 12,
        analyzer: {
          analyzePosition: vi.fn(async ({ fen, depth }) => {
            if (fen === afterExd5Fen) {
              return makeEval(fen, depth, {
                bestMoveUci: 'd8d5',
                lines: [
                  {
                    multipv: 1,
                    depth,
                    scoreType: 'cp',
                    score: 0,
                    winPct: 50,
                    nodes: 1000,
                    nps: 50000,
                    uciMoves: ['d8d5'],
                    sanMoves: ['Qxd5'],
                  },
                  {
                    multipv: 2,
                    depth,
                    scoreType: 'cp',
                    score: 220,
                    winPct: 78, // huge gap (28%) for Black if not recapturing
                    nodes: 1000,
                    nps: 50000,
                    uciMoves: ['g8f6'],
                    sanMoves: ['Nf6'],
                  },
                ],
              });
            }
            return makeEval(fen, depth);
          }),
        },
      });

      const qxd5Review = summary.moves[3];
      expect(qxd5Review.san).toBe('Qxd5');
      expect(qxd5Review.classification).toBe('best');
    });
  });
});
