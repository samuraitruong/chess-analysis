import { Chess, type Square } from 'chess.js';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { Chessboard, type Arrow, type ChessboardOptions } from 'react-chessboard';
import { computeMaterialSummary } from '../../core/chess/variationTree';
import { formatEvalDisplay } from '../../core/review/winProbability';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { BOARD_THEMES } from './boardThemes';
import { EvalBar } from './EvalBar';
import { MoveBadgeOverlay } from './MoveBadgeOverlay';
import { TransportControls } from './TransportControls';

const PIECE_UNICODE: Record<string, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
  P: '♙',
};

const ARROW_PALETTE = [
  'rgba(16, 185, 129, 0.88)', // #1 emerald
  'rgba(56, 189, 248, 0.58)', // #2 sky
  'rgba(148, 163, 184, 0.45)', // #3 slate
  'rgba(148, 163, 184, 0.35)', // #4 slate
  'rgba(148, 163, 184, 0.28)', // #5 slate
];

function uciToArrow(uci: string, color: string): Arrow | null {
  if (uci.length < 4) return null;
  return {
    startSquare: uci.slice(0, 2),
    endSquare: uci.slice(2, 4),
    color,
  };
}

/** Interactive chessboard workspace with EvalBar, top-5 arrows, threat arrow, move badges, and promotion picker. */
export function AnalysisBoard() {
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const orientation = useAnalysisStore((s) => s.boardOrientation);
  const engineSettings = useAnalysisStore((s) => s.engineSettings);
  const liveEval = useAnalysisStore((s) => s.liveEval);
  const threatEval = useAnalysisStore((s) => s.threatEval);
  const hoveredPvFirstUci = useAnalysisStore((s) => s.hoveredPvFirstUci);
  const showBestPreview = useAnalysisStore((s) => s.showBestPreview);
  const reviewSummary = useAnalysisStore((s) => s.reviewSummary);
  const mode = useAnalysisStore((s) => s.mode);
  const playBoardMove = useAnalysisStore((s) => s.playBoardMove);

  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string } | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);

  const currentNode = tree.nodes[currentNodeId] ?? tree.nodes[tree.rootId];
  const fen = currentNode.fen;
  const theme = BOARD_THEMES[engineSettings.boardTheme];
  const material = useMemo(() => computeMaterialSummary(fen), [fen]);

  useEffect(() => {
    setPendingPromo(null);
    setSelectedSquare(null);
  }, [fen]);

  const currentLiveEval = liveEval?.fen === fen ? liveEval : null;
  const currentThreatEval =
    threatEval && threatEval.fen.split(' ')[0] === fen.split(' ')[0] ? threatEval : null;
  const currentReview =
    mode === 'review' && reviewSummary
      ? reviewSummary.moves.find((m) => m.nodeId === currentNode.id)
      : undefined;

  const topLine = currentLiveEval?.lines[0];
  const winPct =
    currentNode.winPctAfter !== undefined && mode === 'review'
      ? currentNode.winPctAfter
      : (topLine?.winPct ?? 50);

  const scoreLabel = topLine
    ? formatEvalDisplay(topLine.scoreType, topLine.score)
    : (currentReview?.evalAfterDisplay ?? '0.0');

  const arrows: Arrow[] = useMemo(() => {
    if (mode === 'play') return [];
    const result: Arrow[] = [];
    const seen = new Set<string>();
    const pushUnique = (arrow: Arrow | null) => {
      if (!arrow) return;
      const key = `${arrow.startSquare}-${arrow.endSquare}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push(arrow);
    };

    if (showBestPreview && reviewSummary) {
      const rev = currentReview ?? reviewSummary.moves.find((m) => m.nodeId === currentNode.id);
      pushUnique(rev?.bestUci ? uciToArrow(rev.bestUci, 'rgba(16, 185, 129, 0.92)') : null);
    }

    if (hoveredPvFirstUci) {
      pushUnique(uciToArrow(hoveredPvFirstUci, 'rgba(250, 204, 21, 0.9)'));
    } else if (engineSettings.showArrows && currentLiveEval) {
      const count = Math.min(engineSettings.visibleArrowCount, currentLiveEval.lines.length);
      for (let i = 0; i < count; i++) {
        const uci = currentLiveEval.lines[i]?.uciMoves[0];
        pushUnique(uci ? uciToArrow(uci, ARROW_PALETTE[i] ?? ARROW_PALETTE[4]) : null);
      }
    }

    if (
      engineSettings.showThreat &&
      currentThreatEval?.lines[0]?.uciMoves[0] &&
      mode === 'analysis'
    ) {
      pushUnique(
        uciToArrow(currentThreatEval.lines[0].uciMoves[0], 'rgba(244, 63, 94, 0.78)')
      );
    }

    return result;
  }, [
    showBestPreview,
    reviewSummary,
    currentReview,
    currentNode.id,
    hoveredPvFirstUci,
    engineSettings.showArrows,
    engineSettings.visibleArrowCount,
    engineSettings.showThreat,
    currentLiveEval,
    currentThreatEval,
    mode,
  ]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    if (currentNode.uci && currentNode.uci.length >= 4) {
      const from = currentNode.uci.slice(0, 2);
      const to = currentNode.uci.slice(2, 4);
      const highlight = { backgroundColor: 'rgba(250, 204, 21, 0.25)' };
      styles[from] = highlight;
      styles[to] = highlight;
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: 'rgba(16, 185, 129, 0.48)',
        boxShadow: 'inset 0 0 0 3px rgba(52, 211, 153, 0.9)',
      };
      try {
        const chess = new Chess(fen);
        const legalMoves = chess.moves({ square: selectedSquare as Square, verbose: true });
        for (const m of legalMoves) {
          styles[m.to] = m.captured
            ? {
                background:
                  'radial-gradient(circle, transparent 60%, rgba(16, 185, 129, 0.52) 64%, rgba(16, 185, 129, 0.52) 76%, transparent 80%)',
              }
            : {
                background:
                  'radial-gradient(circle, rgba(16, 185, 129, 0.48) 22%, transparent 25%)',
              };
        }
      } catch {
        // Ignore invalid FEN edge cases
      }
    }

    return styles;
  }, [currentNode.uci, fen, selectedSquare]);

  const attemptMove = (sourceSquare: string, targetSquare: string): boolean => {
    if (!targetSquare || sourceSquare === targetSquare) return false;
    const chess = new Chess(fen);
    const piece = chess.get(sourceSquare as Square);
    const isPawn = piece?.type === 'p';
    const isPromoRank =
      (piece?.color === 'w' && targetSquare[1] === '8') ||
      (piece?.color === 'b' && targetSquare[1] === '1');

    if (isPawn && isPromoRank) {
      const legal = chess
        .moves({ verbose: true })
        .some((m) => m.from === sourceSquare && m.to === targetSquare && m.promotion);
      if (legal) {
        setPendingPromo({ from: sourceSquare, to: targetSquare });
        setSelectedSquare(null);
        return false;
      }
    }

    const moved = playBoardMove(sourceSquare, targetSquare);
    if (moved) {
      setSelectedSquare(null);
    }
    return moved;
  };

  const lastDestSquare = currentNode.uci.length >= 4 ? currentNode.uci.slice(2, 4) : null;

  const chessboardOptions: ChessboardOptions = {
    position: fen,
    boardOrientation: orientation,
    arrows,
    allowDrawingArrows: mode !== 'play',
    clearArrowsOnPositionChange: true,
    squareStyles,
    lightSquareStyle: { backgroundColor: theme.light },
    darkSquareStyle: { backgroundColor: theme.dark },
    animationDurationInMs: 140,
    onPieceDrop: ({ sourceSquare, targetSquare }) => {
      if (!targetSquare) return false;
      return attemptMove(sourceSquare, targetSquare);
    },
    onSquareClick: ({ square }) => {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      if (selectedSquare) {
        const moved = attemptMove(selectedSquare, square);
        if (moved) return;
      }

      try {
        const chess = new Chess(fen);
        const clickedPiece = chess.get(square as Square);
        if (clickedPiece && clickedPiece.color === chess.turn()) {
          setSelectedSquare(square);
        } else {
          setSelectedSquare(null);
        }
      } catch {
        setSelectedSquare(null);
      }
    },
    squareRenderer: ({ square, children }) => (
      <div className="relative w-full h-full" style={squareStyles[square]}>
        {children}
        {mode === 'review' &&
          currentNode.classification &&
          lastDestSquare === square && (
            <MoveBadgeOverlay classification={currentNode.classification} />
          )}
      </div>
    ),
  };

  const whitePlayer = {
    name: tree.headers.White ?? 'White',
    elo: tree.headers.WhiteElo,
    captured: material.capturedByWhite,
    adv: material.advantageWhite > 0 ? material.advantageWhite : 0,
  };
  const blackPlayer = {
    name: tree.headers.Black ?? 'Black',
    elo: tree.headers.BlackElo,
    captured: material.capturedByBlack,
    adv: material.advantageWhite < 0 ? Math.abs(material.advantageWhite) : 0,
  };

  const topPlayer = orientation === 'white' ? blackPlayer : whitePlayer;
  const bottomPlayer = orientation === 'white' ? whitePlayer : blackPlayer;

  return (
    <div className="flex flex-col gap-2 w-full max-w-[640px] lg:max-w-[calc(100vh-170px)] mx-auto">
      <PlayerBar player={topPlayer} />

      <div className="flex items-stretch gap-2.5">
        <EvalBar winPct={winPct} scoreLabel={scoreLabel} orientation={orientation} />

        <div className="relative flex-1 aspect-square rounded-lg overflow-hidden shadow-2xl border border-slate-800">
          <Chessboard options={chessboardOptions} />

          {pendingPromo && (
            <div
              className="absolute inset-0 z-30 bg-black/60 flex items-center justify-center"
              onClick={() => setPendingPromo(null)}
            >
              <div
                className="bg-[#171A21] border border-slate-700 rounded-2xl p-4 sm:p-5 flex flex-col items-center gap-3 shadow-2xl mx-3"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-xs sm:text-sm font-semibold text-slate-300">
                  Promote Pawn
                </span>
                <div className="flex gap-2.5 sm:gap-3">
                  {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                    <button
                      key={promo}
                      type="button"
                      aria-label={`Promote to ${promo}`}
                      onClick={() => {
                        playBoardMove(pendingPromo.from, pendingPromo.to, promo);
                        setPendingPromo(null);
                      }}
                      className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl bg-slate-800 hover:bg-emerald-600 border border-slate-700 hover:border-emerald-400 text-3xl sm:text-5xl flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {PIECE_UNICODE[promo]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PlayerBar player={bottomPlayer} />
      <TransportControls />
    </div>
  );
}

function groupCapturedPieces(pieces: string[]): { piece: string; count: number }[] {
  const groups: { piece: string; count: number }[] = [];
  for (const piece of pieces) {
    const prev = groups[groups.length - 1];
    if (prev && prev.piece === piece) {
      prev.count += 1;
    } else {
      groups.push({ piece, count: 1 });
    }
  }
  return groups;
}

function PlayerBar({
  player,
}: {
  player: { name: string; elo?: string; captured: string[]; adv: number };
}) {
  const groups = groupCapturedPieces(player.captured);
  return (
    <div className="flex items-center justify-between px-2 py-1 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-semibold text-slate-100 truncate">{player.name}</span>
        {player.elo && (
          <span className="text-xs text-slate-400 tabular-nums">({player.elo})</span>
        )}
      </div>
      <div className="flex items-center gap-2 text-slate-200">
        {groups.length > 0 && (
          <div className="flex items-center gap-1.5" aria-label="Captured material">
            {groups.map((group) => (
              <span
                key={group.piece}
                className="inline-flex items-center -space-x-2"
              >
                {Array.from({ length: group.count }).map((_, idx) => (
                  <span
                    key={`${group.piece}_${idx}`}
                    className="text-base sm:text-lg leading-none opacity-90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]"
                  >
                    {PIECE_UNICODE[group.piece] ?? group.piece}
                  </span>
                ))}
              </span>
            ))}
          </div>
        )}
        {player.adv > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-xs text-slate-200 font-semibold tabular-nums">
            +{player.adv}
          </span>
        )}
      </div>
    </div>
  );
}
