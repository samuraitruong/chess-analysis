import { Chess } from 'chess.js';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { createTreeFromFen, STANDARD_FEN } from '../../core/chess/variationTree';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';

const PALETTE = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const;

const GLYPH: Record<string, string> = {
  wP: '♙',
  wN: '♘',
  wB: '♗',
  wR: '♖',
  wQ: '♕',
  wK: '♔',
  bP: '♟',
  bN: '♞',
  bB: '♝',
  bR: '♜',
  bQ: '♛',
  bK: '♚',
};

const PIECE_NAMES: Record<(typeof PALETTE)[number], string> = {
  wP: 'White Pawn',
  wN: 'White Knight',
  wB: 'White Bishop',
  wR: 'White Rook',
  wQ: 'White Queen',
  wK: 'White King',
  bP: 'Black Pawn',
  bN: 'Black Knight',
  bB: 'Black Bishop',
  bR: 'Black Rook',
  bQ: 'Black Queen',
  bK: 'Black King',
};

function boardFromFen(fen: string): Record<string, string> {
  const chess = new Chess(fen);
  const map: Record<string, string> = {};
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) {
        map[cell.square] = `${cell.color}${cell.type.toUpperCase()}`;
      }
    }
  }
  return map;
}

function buildFen(pieces: Record<string, string>, turn: 'w' | 'b', castling: string): string {
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const placement = ranks
    .map((r) => {
      let empty = 0;
      let out = '';
      for (const f of files) {
        const code = pieces[`${f}${r}`];
        if (!code) {
          empty += 1;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          const letter = code[1];
          out += code[0] === 'w' ? letter.toUpperCase() : letter.toLowerCase();
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join('/');
  const validCastling = [
    castling.includes('K') && pieces.e1 === 'wK' && pieces.h1 === 'wR' ? 'K' : '',
    castling.includes('Q') && pieces.e1 === 'wK' && pieces.a1 === 'wR' ? 'Q' : '',
    castling.includes('k') && pieces.e8 === 'bK' && pieces.h8 === 'bR' ? 'k' : '',
    castling.includes('q') && pieces.e8 === 'bK' && pieces.a8 === 'bR' ? 'q' : '',
  ].join('');
  return `${placement} ${turn} ${validCastling || '-'} - 0 1`;
}

/** Interactive click-to-place/erase and drag-to-move board position editor that loads custom FENs into analysis. */
export function BoardSetupEditor({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const loadTree = useAnalysisStore((s) => s.loadTree);
  const setMode = useAnalysisStore((s) => s.setMode);
  const [pieces, setPieces] = useState<Record<string, string>>(() => boardFromFen(STANDARD_FEN));
  const [selectedTool, setSelectedTool] = useState<string>('erase');
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [error, setError] = useState<string | null>(null);

  const previewFen = buildFen(pieces, turn, 'KQkq');

  const handleLoad = () => {
    try {
      const tree = createTreeFromFen(previewFen, { Event: 'Custom Position' });
      loadTree(tree, 'setup');
      setMode('analysis');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Position is not a legal chess FEN.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-[240px_1fr] gap-3 items-start">
        <div className="w-full max-w-[280px] mx-auto sm:mx-0 sm:w-60 aspect-square rounded-lg overflow-hidden border border-slate-700">
          <Chessboard
            options={{
              position: previewFen,
              allowDragging: true,
              onPieceDrop: ({ sourceSquare, targetSquare }) => {
                setError(null);
                setPieces((prev) => {
                  const moving = prev[sourceSquare];
                  if (!moving) return prev;
                  const next = { ...prev };
                  delete next[sourceSquare];
                  if (targetSquare) {
                    next[targetSquare] = moving;
                  }
                  return next;
                });
                return true;
              },
              onSquareClick: ({ square }) => {
                setError(null);
                setPieces((prev) => {
                  const next = { ...prev };
                  if (selectedTool === 'erase') {
                    delete next[square];
                  } else {
                    next[square] = selectedTool;
                  }
                  return next;
                });
              },
            }}
          />
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap gap-1">
            {PALETTE.map((code) => (
              <button
                key={code}
                type="button"
                aria-label={`Place ${PIECE_NAMES[code]}`}
                title={`Place ${PIECE_NAMES[code]}`}
                onClick={() => setSelectedTool(code)}
                className={`w-8 h-8 rounded text-lg border ${
                  selectedTool === code
                    ? 'border-emerald-400 bg-emerald-500/20'
                    : 'border-slate-700 bg-slate-900'
                }`}
              >
                {GLYPH[code]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedTool('erase')}
              className={`px-2 h-8 rounded border ${
                selectedTool === 'erase'
                  ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              {t('setup.erase')}
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTurn('w')}
              className={`px-2.5 py-1 rounded ${
                turn === 'w' ? 'bg-slate-100 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {t('setup.whiteToMove')}
            </button>
            <button
              type="button"
              onClick={() => setTurn('b')}
              className={`px-2.5 py-1 rounded ${
                turn === 'b' ? 'bg-slate-600 text-white font-semibold' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {t('setup.blackToMove')}
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPieces({})}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              {t('setup.clearBoard')}
            </button>
            <button
              type="button"
              onClick={() => {
                setPieces(boardFromFen(STANDARD_FEN));
              }}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              {t('setup.resetStart')}
            </button>
          </div>

          {error && <p className="text-rose-400">{error}</p>}

          <button
            type="button"
            onClick={handleLoad}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            {t('import.analyzePosition')}
          </button>
        </div>
      </div>
    </div>
  );
}
