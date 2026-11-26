import { useEffect } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';

/** Registers global keyboard navigation, board flip, engine toggle, and autoplay timer. */
export function useKeyboardShortcuts() {
  const stepMove = useAnalysisStore((s) => s.stepMove);
  const jumpStart = useAnalysisStore((s) => s.jumpStart);
  const jumpEnd = useAnalysisStore((s) => s.jumpEnd);
  const flipBoard = useAnalysisStore((s) => s.flipBoard);
  const toggleAutoPlay = useAnalysisStore((s) => s.toggleAutoPlay);
  const toggleEngine = useAnalysisStore((s) => s.toggleEngine);
  const autoPlaying = useAnalysisStore((s) => s.autoPlaying);

  useEffect(() => {
    if (!autoPlaying) return;
    const id = setInterval(() => stepMove(1), 900);
    return () => clearInterval(id);
  }, [autoPlaying, stepMove]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepMove(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepMove(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpStart();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        jumpEnd();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        flipBoard();
      } else if (e.key === ' ') {
        e.preventDefault();
        toggleAutoPlay();
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleEngine();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepMove, jumpStart, jumpEnd, flipBoard, toggleAutoPlay, toggleEngine]);
}
