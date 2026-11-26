import { createPortal } from 'react-dom';
import { Chessboard } from 'react-chessboard';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { BOARD_THEMES } from './boardThemes';

export interface MoveHoverPreview {
  fen: string;
  label: string;
  rect: { left: number; top: number; bottom: number; width: number };
}

/** Floating mini chessboard popover showing the resulting position when hovering any move. */
export function MiniBoardPopover({ preview }: { preview: MoveHoverPreview | null }) {
  const boardTheme = useAnalysisStore((s) => s.engineSettings.boardTheme);
  const orientation = useAnalysisStore((s) => s.boardOrientation);

  if (!preview || typeof document === 'undefined') return null;

  const theme = BOARD_THEMES[boardTheme];
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const boxW = 176;
  const boxH = 202;

  const preferLeft = preview.rect.left - boxW - 12;
  const left =
    preferLeft >= 8
      ? preferLeft
      : Math.min(winW - boxW - 8, Math.max(8, preview.rect.left));
  const top =
    preview.rect.top >= boxH + 12
      ? preview.rect.top - boxH + 24
      : Math.min(
          (typeof window !== 'undefined' ? window.innerHeight : 800) - boxH - 8,
          preview.rect.bottom + 8
        );

  return createPortal(
    <div
      role="tooltip"
      aria-label={`Position after ${preview.label}`}
      style={{ position: 'fixed', left, top, width: boxW, zIndex: 60 }}
      className="pointer-events-none bg-[#171A21] border border-slate-600 rounded-xl p-1.5 shadow-2xl"
    >
      <div className="text-[11px] font-semibold text-emerald-300 text-center pb-1 truncate">
        {preview.label}
      </div>
      <div className="w-[162px] h-[162px] rounded overflow-hidden border border-slate-700">
        <Chessboard
          options={{
            position: preview.fen,
            boardOrientation: orientation,
            allowDragging: false,
            showNotation: false,
            animationDurationInMs: 0,
            lightSquareStyle: { backgroundColor: theme.light },
            darkSquareStyle: { backgroundColor: theme.dark },
          }}
        />
      </div>
    </div>,
    document.body
  );
}
