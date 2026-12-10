import { describe, expect, it } from 'vitest';
import { computeWinPctLoss, formatEvalDisplay, getMoverWinPct } from '../winProbability';
import { classifyMove, detectPieceSacrifice } from '../classifier';
import {
  CLASSIFICATION_META,
  computeMoveAccuracy,
  computeSideStats,
  detectGamePhase,
  estimatePerformanceElo,
} from '../accuracyAndElo';
import {
  detectHangingPieceAfterMove,
  detectLineTacticalWin,
  detectMoveMotifs,
  detectWeakenedKingShield,
  generateCoachFeedback,
} from '../coachFeedback';
import type { MoveReview } from '../types';

describe('reviewMath', () => {
  it('calculates mover win% and loss symmetrically for White and Black', () => {
    expect(getMoverWinPct(70, 'w')).toBe(70);
    expect(getMoverWinPct(70, 'b')).toBe(30);
    // Black had best at 40% White (60% Black), played move giving 55% White (45% Black) -> 15% loss
    expect(computeWinPctLoss(40, 55, 'b')).toBeCloseTo(15, 5);
    // Improving win% clamps loss at 0
    expect(computeWinPctLoss(50, 60, 'w')).toBe(0);
  });

  it('formats cp and mate evaluations without -0.0 artifacts', () => {
    expect(formatEvalDisplay('cp', 146)).toBe('+1.5');
    expect(formatEvalDisplay('cp', 5)).toBe('+0.1');
    expect(formatEvalDisplay('cp', 4)).toBe('0.0');
    expect(formatEvalDisplay('cp', 0)).toBe('0.0');
    expect(formatEvalDisplay('cp', -1)).toBe('0.0');
    expect(formatEvalDisplay('cp', -4)).toBe('0.0');
    expect(formatEvalDisplay('cp', -5)).toBe('-0.1');
    expect(formatEvalDisplay('cp', -234)).toBe('-2.3');
    expect(formatEvalDisplay('mate', 3)).toBe('M3');
    expect(formatEvalDisplay('mate', -2)).toBe('-M2');
    expect(formatEvalDisplay('mate', 0)).toBe('#');
  });

  it('classifies book, great, brilliant, miss, and blunder accurately', () => {
    expect(
      classifyMove({
        isBook: true,
        playedUci: 'e2e4',
        bestUci: 'e2e4',
        turn: 'w',
        bestWinPctWhiteBefore: 53,
        secondBestWinPctWhiteBefore: 51,
        winPctWhiteAfter: 53,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('book');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd1h5',
        bestUci: 'd1h5',
        turn: 'w',
        bestWinPctWhiteBefore: 78,
        secondBestWinPctWhiteBefore: 50,
        winPctWhiteAfter: 78,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('great');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'f7e6',
        bestUci: 'f7e6',
        turn: 'w',
        bestWinPctWhiteBefore: 65,
        secondBestWinPctWhiteBefore: 58,
        winPctWhiteAfter: 65,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: true,
      })
    ).toBe('brilliant');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'a2a3',
        bestUci: 'd1h7',
        turn: 'w',
        bestWinPctWhiteBefore: 88,
        secondBestWinPctWhiteBefore: 55,
        winPctWhiteAfter: 54,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        missedTacticalOpportunity: true,
        isPieceSacrifice: false,
      })
    ).toBe('miss');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'g2g4',
        bestUci: 'e2e4',
        turn: 'w',
        bestWinPctWhiteBefore: 52,
        secondBestWinPctWhiteBefore: 50,
        winPctWhiteAfter: 18,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('blunder');
  });

  it('classifies best, excellent, good, inaccuracy, mistake, and mate misses at boundaries', () => {
    const base = {
      isBook: false,
      playedUci: 'a2a3',
      bestUci: 'e2e4',
      turn: 'w' as const,
      bestWinPctWhiteBefore: 60,
      secondBestWinPctWhiteBefore: 58,
      bestScoreTypeBefore: 'cp' as const,
      afterScoreType: 'cp' as const,
      isPieceSacrifice: false,
    };

    expect(classifyMove({ ...base, playedUci: 'e2e4', winPctWhiteAfter: 60 })).toBe('best');
    expect(classifyMove({ ...base, winPctWhiteAfter: 59.5 })).toBe('best'); // delta 0.5
    expect(
      classifyMove({
        ...base,
        winPctWhiteAfter: 59.8,
        hasEquivalentOutcome: true,
      })
    ).toBe('best');
    expect(classifyMove({ ...base, topMovesUci: ['e2e4', 'a2a3'], winPctWhiteAfter: 59 })).toBe('excellent'); // delta 1.0 (< 2) in top 3
    expect(classifyMove({ ...base, topMovesUci: ['e2e4', 'a2a3'], winPctWhiteAfter: 57.5 })).toBe('good'); // delta 2.5 in top 3
    expect(classifyMove({ ...base, topMovesUci: ['e2e4', 'd2d4', 'c2c4'], winPctWhiteAfter: 56.5 })).toBe('inaccuracy'); // delta 3.5 outside top 3
    expect(classifyMove({ ...base, winPctWhiteAfter: 53 })).toBe('inaccuracy'); // delta 7 (< 10)
    expect(classifyMove({ ...base, winPctWhiteAfter: 50 })).toBe('mistake'); // delta 10 (>= 10)
    expect(classifyMove({ ...base, winPctWhiteAfter: 40.1 })).toBe('mistake'); // delta 19.9 (< 20)
    expect(classifyMove({ ...base, winPctWhiteAfter: 40 })).toBe('blunder'); // delta 20 (>= 20)
    expect(classifyMove({ ...base, winPctWhiteAfter: 40, legalMoveCount: 1 })).toBe('best'); // forced single move

    // Mate missed into balanced position -> miss
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 99,
        winPctWhiteAfter: 50,
        bestScoreTypeBefore: 'mate',
        bestScoreBefore: 2,
      })
    ).toBe('miss');

    // Breaking a forced mate into a lost position or getting mated is a blunder
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 99,
        winPctWhiteAfter: 15,
        bestScoreTypeBefore: 'mate',
        bestScoreBefore: 2,
        afterScoreType: 'cp',
      })
    ).toBe('blunder');
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 99,
        winPctWhiteAfter: 1,
        bestScoreTypeBefore: 'mate',
        bestScoreBefore: 2,
        afterScoreType: 'mate',
      })
    ).toBe('blunder');

    // A large evaluation drop without a concrete missed tactic or unique-move gap remains a blunder
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 95,
        secondBestWinPctWhiteBefore: 92,
        winPctWhiteAfter: 69,
      })
    ).toBe('blunder');
    // Missing a unique winning shot (secondGap >= 15) while staying winning is a miss
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 95,
        secondBestWinPctWhiteBefore: 58,
        winPctWhiteAfter: 69,
      })
    ).toBe('miss');

    // Dropping from winning (+5 -> ~88%) into a losing position (-2 -> ~30%) is a blunder
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 88,
        winPctWhiteAfter: 30,
      })
    ).toBe('blunder');
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 60,
        winPctWhiteAfter: 54,
        missedTacticalOpportunity: true,
      })
    ).toBe('inaccuracy');
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 60,
        winPctWhiteAfter: 48,
        missedTacticalOpportunity: true,
      })
    ).toBe('miss');
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 88,
        winPctWhiteAfter: 30,
        missedTacticalOpportunity: true,
        gaveTacticalOpportunity: true,
      })
    ).toBe('blunder'); // Self-destruction into losing position outranks a missed chance

    // Already-lost position naturally compresses EP loss
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 14,
        winPctWhiteAfter: 8,
      })
    ).toBe('inaccuracy'); // delta 6
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 20,
        winPctWhiteAfter: 19.6,
      })
    ).toBe('best'); // delta 0.4

    // Tactical refutation escalates a 15-19% drop only when position actually falls below 38%
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 60,
        winPctWhiteAfter: 44,
        gaveTacticalOpportunity: true,
      })
    ).toBe('mistake');
    expect(
      classifyMove({
        ...base,
        bestWinPctWhiteBefore: 52,
        winPctWhiteAfter: 36,
        gaveTacticalOpportunity: true,
      })
    ).toBe('blunder');

    // Brilliant rejects moves when the position was already trivially winning without the sacrifice
    expect(
      classifyMove({
        ...base,
        playedUci: 'e2e4',
        bestWinPctWhiteBefore: 92,
        secondBestWinPctWhiteBefore: 88,
        winPctWhiteAfter: 92,
        isPieceSacrifice: true,
      })
    ).toBe('best');
  });

  it('detects piece sacrifices and ignores pawn moves or safe captures', () => {
    // Greek gift-style Bxh7+ where king can recapture on h7 (knight/bishop value 3 >= 2)
    const greekGiftFen = 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8';
    expect(detectPieceSacrifice(greekGiftFen, 'd3h7', 'w')).toBe(true);
    // Defended piece moving to a square attacked by equal/higher piece is NOT a sacrifice
    const defendedRookFen = '4r1k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
    expect(detectPieceSacrifice(defendedRookFen, 'e1e8', 'w')).toBe(false);
    // Pawn move e3e4 is not a piece sacrifice
    expect(detectPieceSacrifice(greekGiftFen, 'e3e4', 'w')).toBe(false);
    // Invalid move returns false cleanly
    expect(detectPieceSacrifice(greekGiftFen, 'a1a8', 'w')).toBe(false);

    // Brilliant rejects already-trivially-winning (>82% second best) moves even with sacrifice flag,
    // but rewards sacrifices that create a winning advantage from a competitive second-best line.
    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd3h7',
        bestUci: 'd3h7',
        turn: 'w',
        bestWinPctWhiteBefore: 86,
        secondBestWinPctWhiteBefore: 84,
        winPctWhiteAfter: 86,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: true,
      })
    ).toBe('best');
    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd3h7',
        bestUci: 'd3h7',
        turn: 'w',
        bestWinPctWhiteBefore: 86,
        secondBestWinPctWhiteBefore: 70,
        winPctWhiteAfter: 86,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: true,
      })
    ).toBe('brilliant');

    // Great requires exact best move, secondGap >= 25, non-forced, and critical winning/saving swing
    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd1h5',
        bestUci: 'd1h5',
        turn: 'w',
        bestWinPctWhiteBefore: 72,
        secondBestWinPctWhiteBefore: 50, // gap 22 < 25 -> not great
        winPctWhiteAfter: 72,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
        legalMoveCount: 25,
      })
    ).toBe('best');
    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd1h5',
        bestUci: 'd1h5',
        turn: 'w',
        bestWinPctWhiteBefore: 78,
        secondBestWinPctWhiteBefore: 48, // gap 30 >= 25, but forced (<= 3 legal moves)
        winPctWhiteAfter: 78,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
        legalMoveCount: 3,
      })
    ).toBe('best');
  });

  it('produces monotonic accuracy and higher Elo for cleaner play', () => {
    expect(computeMoveAccuracy(0)).toBe(100);
    expect(computeMoveAccuracy(30)).toBeLessThan(30);

    const makeReview = (loss: number, cpLoss: number): MoveReview => ({
      nodeId: `n_${Math.random()}`,
      ply: 10,
      moveNumber: 5,
      turn: 'w',
      san: 'Nf3',
      uci: 'g1f3',
      bestUci: 'g1f3',
      bestSan: 'Nf3',
      classification: loss > 20 ? 'blunder' : 'best',
      winPctWhiteBefore: 55,
      winPctWhiteAfter: 55 - loss,
      winPctLoss: loss,
      cpLoss,
      accuracy: computeMoveAccuracy(loss),
      phase: 'middlegame',
      coachText: '',
      evalAfterDisplay: '+0.4',
    });

    const strongStats = computeSideStats([makeReview(0.2, 5), makeReview(0.5, 8)], 'w');
    const weakStats = computeSideStats([makeReview(22, 240), makeReview(18, 170)], 'w');

    expect(strongStats.accuracy).toBeGreaterThan(95);
    expect(weakStats.accuracy).toBeLessThan(55);
    expect(strongStats.estimatedElo).toBeGreaterThan(weakStats.estimatedElo + 700);
    expect(strongStats.phases.middlegame).toBeGreaterThan(95);
    expect(strongStats.phases.opening).toBeNull();
    expect(strongStats.phases.endgame).toBeNull();
  });

  it('detects game phases and clamps Elo estimates', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const endgameFen = '4k3/8/8/8/8/8/4P3/4K2R w - - 0 40';
    expect(detectGamePhase(startFen, 2, false)).toBe('opening');
    expect(detectGamePhase(startFen, 20, true)).toBe('opening');
    expect(detectGamePhase(startFen, 20, false)).toBe('middlegame');
    expect(detectGamePhase(endgameFen, 40, false)).toBe('endgame');

    expect(estimatePerformanceElo(100, 0, 0)).toBeGreaterThanOrEqual(2600);
    expect(estimatePerformanceElo(10, 500, 1)).toBeGreaterThanOrEqual(400);
    expect(estimatePerformanceElo(95, 10, 0, 2200)).toBeLessThanOrEqual(2900);
    expect(CLASSIFICATION_META.brilliant.symbol).toBe('!!');
  });

  it('calibrates estimatePerformanceElo to Spec §5.4 tiers and preserves monotonicity', () => {
    // Spec §5.4 targets
    const beginner = estimatePerformanceElo(50, 120, 0.15);
    expect(beginner).toBeGreaterThanOrEqual(600);
    expect(beginner).toBeLessThanOrEqual(800);

    const intermediate = estimatePerformanceElo(70, 55, 0.05);
    expect(intermediate).toBeGreaterThanOrEqual(1200);
    expect(intermediate).toBeLessThanOrEqual(1400);

    const club = estimatePerformanceElo(80, 35, 0.02);
    expect(club).toBeGreaterThanOrEqual(1650);
    expect(club).toBeLessThanOrEqual(1850);

    const master = estimatePerformanceElo(90, 18, 0);
    expect(master).toBeGreaterThanOrEqual(2200);
    expect(master).toBeLessThanOrEqual(2400);

    const gm = estimatePerformanceElo(96, 7, 0);
    expect(gm).toBeGreaterThanOrEqual(2600);
    expect(gm).toBeLessThanOrEqual(2850);

    // Monotonicity across accuracy
    const accSamples = [20, 40, 50, 65, 70, 80, 88, 90, 95, 99];
    for (let i = 1; i < accSamples.length; i++) {
      expect(estimatePerformanceElo(accSamples[i], 30, 0)).toBeGreaterThanOrEqual(
        estimatePerformanceElo(accSamples[i - 1], 30, 0)
      );
    }

    // Monotonicity across ACPL (lower ACPL => higher or equal Elo)
    const acplSamples = [200, 120, 80, 55, 35, 18, 10, 0];
    for (let i = 1; i < acplSamples.length; i++) {
      expect(estimatePerformanceElo(82, acplSamples[i], 0)).toBeGreaterThanOrEqual(
        estimatePerformanceElo(82, acplSamples[i - 1], 0)
      );
    }

    // Blunder rate penalty reduces Elo
    expect(estimatePerformanceElo(75, 45, 0.3)).toBeLessThan(
      estimatePerformanceElo(75, 45, 0)
    );
  });

  it('generates readable coach feedback referencing best move on mistakes', () => {
    const closeTacticalFeedback = generateCoachFeedback({
      classification: 'inaccuracy',
      san: 'Bf4',
      bestSan: 'Nc3',
      bestReplySan: null,
      evalAfterDisplay: '0.0',
      openingName: null,
      bestScoreTypeBefore: 'cp',
      bestScoreBefore: 20,
      bestLineTacticalWin: true,
    });
    expect(closeTacticalFeedback).toContain('inaccuracy');
    expect(closeTacticalFeedback).toContain('Nc3');
    expect(closeTacticalFeedback).not.toContain('misses a tactical win');

    const text = generateCoachFeedback({
      classification: 'blunder',
      san: 'Qh5',
      bestSan: 'Be2',
      bestReplySan: 'Nf6',
      evalAfterDisplay: '-2.8',
      openingName: null,
      bestScoreTypeBefore: 'cp',
      bestScoreBefore: 35,
    });
    expect(text).toContain('Be2');
    expect(text).toContain('Qh5');
    expect(text).toContain('Nf6');

    expect(
      generateCoachFeedback({
        classification: 'book',
        san: 'Bb5',
        bestSan: 'Bb5',
        bestReplySan: null,
        evalAfterDisplay: '+0.3',
        openingName: 'Ruy Lopez',
        bestScoreTypeBefore: 'cp',
        bestScoreBefore: 30,
      })
    ).toContain('Ruy Lopez');

    expect(
      generateCoachFeedback({
        classification: 'miss',
        san: 'Kh1',
        bestSan: 'Qh7#',
        bestReplySan: null,
        evalAfterDisplay: '+1.2',
        openingName: null,
        bestScoreTypeBefore: 'mate',
        bestScoreBefore: 1,
      })
    ).toContain('mate chance');

    // Tactical motif detection: knight fork on c7+ attacking king and rook
    const forkFen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    const forkMotifs = detectMoveMotifs(forkFen, 'd5c7');
    expect(forkMotifs.isFork).toBe(true);
    expect(forkMotifs.isTacticalWin).toBe(true);
    expect(
      generateCoachFeedback({
        classification: 'miss',
        san: 'Be2',
        bestSan: 'Nc7+',
        bestReplySan: null,
        evalAfterDisplay: '+0.4',
        openingName: null,
        bestScoreTypeBefore: 'cp',
        bestScoreBefore: 450,
        bestMotifs: forkMotifs,
      })
    ).toContain('tactical fork with Nc7+');

    // Hanging piece detection: queen on d4 attacked by knight on c6
    const hangingQueenFen = 'rnb1kbnr/pppp1ppp/2n5/8/3Q4/8/PPPPPPPP/RNB1KBNR b KQkq - 0 4';
    const hanging = detectHangingPieceAfterMove(hangingQueenFen, 'w');
    expect(hanging).toEqual({ pieceName: 'queen', square: 'd4' });
    expect(
      generateCoachFeedback({
        classification: 'blunder',
        san: 'Qd4',
        bestSan: 'Nf3',
        bestReplySan: 'Nxd4',
        evalAfterDisplay: '-8.5',
        openingName: null,
        bestScoreTypeBefore: 'cp',
        bestScoreBefore: 20,
        hangingPiece: hanging,
      })
    ).toContain('queen on d4 hanging');

    // Stockfish PV multi-ply tactical swing
    expect(detectLineTacticalWin(forkFen, ['d5c7', 'e8d8', 'c7a8'], 'w', 3)).toBe(true);

    // Weakened king shield detection
    const castledFen = 'r1bq1rk1/ppp2ppp/2n2n2/3p4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 8';
    expect(detectWeakenedKingShield(castledFen, 'g2g4', 'w', 'middlegame')).toBe(true);

    // Stage 2: actual played punishment vs missed/conditional wording
    expect(
      generateCoachFeedback({
        classification: 'blunder',
        san: 'Nf6',
        bestSan: 'g6',
        bestReplySan: 'Qxf7#',
        evalAfterDisplay: '#',
        openingName: null,
        bestScoreTypeBefore: 'cp',
        bestScoreBefore: 0,
        afterScoreType: 'mate',
        afterScore: 1,
        actualReplyUci: 'h5f7',
        bestReplyUci: 'h5f7',
      })
    ).toContain('your opponent punished it with Qxf7#');

    expect(
      generateCoachFeedback({
        classification: 'blunder',
        san: 'Nf6',
        bestSan: 'g6',
        bestReplySan: 'Qxf7#',
        evalAfterDisplay: '+M1',
        openingName: null,
        bestScoreTypeBefore: 'cp',
        bestScoreBefore: 0,
        afterScoreType: 'mate',
        afterScore: 1,
        actualReplyUci: 'h5e2',
        bestReplyUci: 'h5f7',
      })
    ).toContain('could have played Qxf7#');
  });
});
