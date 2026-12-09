import { describe, expect, it } from 'vitest';
import {
  cpOrMateToWinPct,
  parseBestMoveLine,
  parseUciInfoLine,
  uciMovesToSan,
  wdlToExpectedPointsPct,
} from '../uciParser';

describe('uciParser', () => {
  it('parses MultiPV info line for White to move', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const line =
      'info depth 14 seldepth 20 multipv 1 score cp 32 nodes 125000 nps 950000 time 131 pv e2e4 e7e5 g1f3';
    const parsed = parseUciInfoLine(line, startFen)!;
    expect(parsed.multipv).toBe(1);
    expect(parsed.depth).toBe(14);
    expect(parsed.seldepth).toBe(20);
    expect(parsed.scoreType).toBe('cp');
    expect(parsed.score).toBe(32);
    expect(parsed.nodes).toBe(125000);
    expect(parsed.nps).toBe(950000);
    expect(parsed.uciMoves).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(parsed.sanMoves).toEqual(['e4', 'e5', 'Nf3']);
    expect(parsed.winPct).toBeGreaterThan(50);
  });

  it('flips centipawn and mate scores to White perspective when Black is to move', () => {
    const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const cpLine =
      'info depth 12 multipv 2 score cp 45 nodes 50000 nps 800000 pv c7c5 g1f3';
    const parsedCp = parseUciInfoLine(cpLine, blackTurnFen)!;
    // +45 for Black means -45 from White perspective
    expect(parsedCp.score).toBe(-45);
    expect(parsedCp.winPct).toBeLessThan(50);

    const mateLine = 'info depth 10 multipv 1 score mate 2 nodes 1000 nps 100000 pv d8h4';
    const parsedMate = parseUciInfoLine(mateLine, blackTurnFen)!;
    expect(parsedMate.scoreType).toBe('mate');
    expect(parsedMate.score).toBe(-2);
    expect(parsedMate.winPct).toBeLessThan(1);
  });

  it('ignores non-pv info lines like currmove and parses bestmove', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(parseUciInfoLine('info depth 12 currmove e2e4 currmovenumber 1', startFen)).toBeNull();
    expect(parseBestMoveLine('bestmove e2e4 ponder e7e5')).toEqual({
      bestMoveUci: 'e2e4',
      ponderUci: 'e7e5',
    });
    expect(uciMovesToSan(startFen, ['e2e4', 'e7e5'])).toEqual(['e4', 'e5']);
  });

  it('ignores upperbound/lowerbound info lines and handles missing multipv', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(
      parseUciInfoLine(
        'info depth 15 score cp 25 upperbound nodes 1000 nps 50000 pv e2e4',
        startFen
      )
    ).toBeNull();
    expect(
      parseUciInfoLine(
        'info depth 15 score cp 25 lowerbound nodes 1000 nps 50000 pv e2e4',
        startFen
      )
    ).toBeNull();

    const parsed = parseUciInfoLine('info depth 8 score cp 0 pv e2e4', startFen)!;
    expect(parsed.multipv).toBe(1);
    expect(parsed.score).toBe(0);
    expect(parsed.winPct).toBeCloseTo(50, 5);
  });

  it('normalizes zero cp for Black without negative zero', () => {
    const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const parsed = parseUciInfoLine('info depth 10 score cp 0 pv c7c5', blackTurnFen)!;
    expect(Object.is(parsed.score, 0)).toBe(true);
  });

  it('parses bestmove edge cases including no ponder and (none)', () => {
    expect(parseBestMoveLine('info depth 10 score cp 12 pv e2e4')).toBeNull();
    expect(parseBestMoveLine('bestmove e2e4')).toEqual({
      bestMoveUci: 'e2e4',
      ponderUci: null,
    });
    expect(parseBestMoveLine('bestmove (none)')).toEqual({
      bestMoveUci: null,
      ponderUci: null,
    });
    expect(parseBestMoveLine('bestmove e2e4 ponder (none)')).toEqual({
      bestMoveUci: 'e2e4',
      ponderUci: null,
    });
  });

  it('converts promotion UCI moves to SAN and stops cleanly on invalid moves', () => {
    const promoFen = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1';
    expect(uciMovesToSan(promoFen, ['e7e8q', 'a8b7'])).toEqual(['e8=Q+', 'Kb7']);
    expect(uciMovesToSan(promoFen, ['e7e8q', 'invalid', 'e1e2'])).toEqual(['e8=Q+']);
  });

  it('computes cpOrMateToWinPct across cp and mate ranges', () => {
    expect(cpOrMateToWinPct('cp', 0)).toBeCloseTo(50, 5);
    expect(cpOrMateToWinPct('cp', 5000)).toBeLessThanOrEqual(99.9);
    expect(cpOrMateToWinPct('cp', -5000)).toBeGreaterThanOrEqual(0.1);
    expect(cpOrMateToWinPct('mate', 0)).toBe(50);
    expect(cpOrMateToWinPct('mate', 1)).toBeGreaterThan(99.5);
    expect(cpOrMateToWinPct('mate', -1)).toBeLessThan(0.5);
  });

  it('parses WDL into White-normalized probabilities and symmetric human-calibrated Expected Points', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

    const whiteInfo = parseUciInfoLine(
      'info depth 16 multipv 1 score cp 60 wdl 400 500 100 nodes 1000 nps 10000 pv e2e4',
      startFen
    )!;
    expect(whiteInfo.wdl).toEqual({ win: 400, draw: 500, loss: 100 });
    expect(whiteInfo.winPct).toBeCloseTo(wdlToExpectedPointsPct({ win: 400, draw: 500, loss: 100 }), 6);
    expect(whiteInfo.winPct).toBeGreaterThan(50);

    // For Black to move, wdl w/d/l must flip to White's perspective (loss/draw/win)
    const blackInfo = parseUciInfoLine(
      'info depth 16 multipv 1 score cp 60 wdl 400 500 100 nodes 1000 nps 10000 pv c7c5',
      blackTurnFen
    )!;
    expect(blackInfo.wdl).toEqual({ win: 100, draw: 500, loss: 400 });
    expect(whiteInfo.winPct + blackInfo.winPct).toBeCloseTo(100, 6);

    // Symmetry, draw midpoint, and monotonicity
    expect(wdlToExpectedPointsPct({ win: 0, draw: 1000, loss: 0 })).toBeCloseTo(50, 6);
    expect(wdlToExpectedPointsPct({ win: 250, draw: 500, loss: 250 })).toBeCloseTo(50, 6);
    expect(
      wdlToExpectedPointsPct({ win: 600, draw: 300, loss: 100 })
    ).toBeGreaterThan(wdlToExpectedPointsPct({ win: 400, draw: 500, loss: 100 }));

    // Mate scores keep extreme >99.5 / <0.5 winPct even if wdl is included
    const mateWithWdl = parseUciInfoLine(
      'info depth 16 multipv 1 score mate 2 wdl 990 10 0 nodes 1000 nps 10000 pv d1h5',
      startFen
    )!;
    expect(mateWithWdl.scoreType).toBe('mate');
    expect(mateWithWdl.winPct).toBeGreaterThan(99.5);
  });
});
