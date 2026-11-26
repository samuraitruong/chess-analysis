import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnalysisStore } from '../../../state/useAnalysisStore';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

function Harness({ disabled = false }: { disabled?: boolean }) {
  useKeyboardShortcuts(disabled);
  return (
    <div>
      <button type="button">Action</button>
      <a href="#test">Link</a>
    </div>
  );
}

const initialSnapshot = useAnalysisStore.getState();

describe('useKeyboardShortcuts', () => {
  beforeEach(() => {
    useAnalysisStore.setState({
      ...initialSnapshot,
      autoPlaying: false,
      engineEnabled: true,
    });
  });

  afterEach(() => {
    cleanup();
    useAnalysisStore.setState(initialSnapshot, true);
  });

  it('ignores Space when focus is on interactive controls and allows global Space otherwise', () => {
    const toggleAutoPlay = vi.fn();
    useAnalysisStore.setState({ toggleAutoPlay });

    const { getByRole } = render(<Harness />);
    const button = getByRole('button', { name: 'Action' });
    const link = getByRole('link', { name: 'Link' });

    button.focus();
    const btnSpace = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    button.dispatchEvent(btnSpace);
    expect(toggleAutoPlay).not.toHaveBeenCalled();
    expect(btnSpace.defaultPrevented).toBe(false);

    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(toggleAutoPlay).not.toHaveBeenCalled();

    document.body.focus();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(toggleAutoPlay).toHaveBeenCalledTimes(1);

    // Also works when dispatched directly on window (e.target has no .closest)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(toggleAutoPlay).toHaveBeenCalledTimes(2);
  });

  it('bails out when disabled or when a dialog is open', () => {
    const stepMove = vi.fn();
    const flipBoard = vi.fn();
    useAnalysisStore.setState({ stepMove, flipBoard });

    const { rerender } = render(<Harness disabled />);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(stepMove).not.toHaveBeenCalled();

    act(() => {
      rerender(
        <div>
          <Harness disabled={false} />
          <div role="dialog">Modal</div>
        </div>
      );
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    expect(flipBoard).not.toHaveBeenCalled();
  });
});
