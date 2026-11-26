import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTreeFromFen } from './core/chess/variationTree';
import type { SavedGameRecord } from './services/storage';
import { useAnalysisStore } from './state/useAnalysisStore';
import App from './App';

const initialSnapshot = useAnalysisStore.getState();

describe('App workspace integration', () => {
  let initSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;

  beforeEach(() => {
    initSpy = vi.fn(async () => {});
    useAnalysisStore.setState({
      ...initialSnapshot,
      engineEnabled: false,
      initializeApp: initSpy,
    });
  });

  afterEach(() => {
    cleanup();
    useAnalysisStore.setState(initialSnapshot, true);
  });

  it('renders mode switcher, import trigger, and top lines panel cleanly', async () => {
    await act(async () => {
      render(<App />);
    });

    expect(initSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Grandmaster Studio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Game Review/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analysis/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play vs Bot/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import Game/i })).toBeInTheDocument();
    expect(screen.getByText('Stockfish 19 NNUE')).toBeInTheDocument();
  });

  it('switches workspace modes between Analysis, Game Review, and Play vs Bot', async () => {
    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('button', { name: /Game Review/i }));
    expect(screen.getByRole('button', { name: /Start Game Review/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Play vs Bot/i }));
    expect(screen.getByText(/Play vs Stockfish from Current Position/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Analysis$/i }));
    expect(screen.getByText('Stockfish 19 NNUE')).toBeInTheDocument();
  });

  it('opens ImportModal, imports FEN and Famous Games, and handles BoardSetupEditor', async () => {
    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('button', { name: /Import Game/i }));
    expect(screen.getByText('Import or Setup Game')).toBeInTheDocument();

    // Empty PGN input displays an error
    fireEvent.click(screen.getByRole('button', { name: /Load PGN \/ FEN/i }));
    expect(screen.getByText(/Invalid PGN/i)).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText('Paste PGN or FEN here...');
    fireEvent.change(textarea, {
      target: { value: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Load PGN \/ FEN/i }));
    });

    expect(screen.queryByText('Import or Setup Game')).not.toBeInTheDocument();
    expect(useAnalysisStore.getState().source).toBe('fen');

    // Famous Games tab
    fireEvent.click(screen.getByRole('button', { name: /Import Game/i }));
    fireEvent.click(screen.getByRole('button', { name: /Famous Games/i }));
    await act(async () => {
      fireEvent.click(screen.getByText(/Kasparov vs Topalov/i));
    });
    expect(screen.queryByText('Import or Setup Game')).not.toBeInTheDocument();
    expect(useAnalysisStore.getState().source).toBe('sample');

    // Board Setup tab: Clear Board validation, click squares to place kings, Black to move, and load
    fireEvent.click(screen.getByRole('button', { name: /Import Game/i }));
    fireEvent.click(screen.getByRole('button', { name: /Board Setup/i }));
    expect(screen.getByRole('button', { name: /Analyze Position/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear Board/i }));
    fireEvent.click(screen.getByRole('button', { name: /Analyze Position/i }));
    expect(screen.getByText(/Invalid FEN|king/i)).toBeInTheDocument();

    const modal = screen.getByText('Import or Setup Game').closest('div')!.parentElement!;
    fireEvent.click(within(modal).getByRole('button', { name: '♔' }));
    const e1Square = modal.querySelector('[data-square="e1"]');
    expect(e1Square).not.toBeNull();
    fireEvent.click(e1Square!);

    fireEvent.click(within(modal).getByRole('button', { name: '♚' }));
    const e8Square = modal.querySelector('[data-square="e8"]');
    expect(e8Square).not.toBeNull();
    fireEvent.click(e8Square!);

    fireEvent.click(within(modal).getByRole('button', { name: /Black to move/i }));
    await act(async () => {
      fireEvent.click(within(modal).getByRole('button', { name: /Analyze Position/i }));
    });

    expect(screen.queryByText('Import or Setup Game')).not.toBeInTheDocument();
    expect(useAnalysisStore.getState().source).toBe('setup');
    expect(
      useAnalysisStore.getState().tree.nodes[useAnalysisStore.getState().currentNodeId].fen
    ).toBe('4k3/8/8/8/8/8/8/4K3 b - - 0 1');
  });

  it('opens HistoryDrawer, loads a saved game, and deletes a saved game', async () => {
    const deleteSpy = vi.fn(async () => {});
    const savedTree = createTreeFromFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', {
      White: 'Alice',
      Black: 'Bob',
      Result: '1-0',
    });
    const record: SavedGameRecord = {
      id: 'saved-1',
      createdAt: 1000,
      updatedAt: 2000,
      source: 'pgn',
      white: 'Alice',
      black: 'Bob',
      result: '1-0',
      opening: 'Custom Endgame',
      whiteAccuracy: 94.2,
      blackAccuracy: 88.5,
      tree: savedTree,
    };

    useAnalysisStore.setState({
      savedGames: [record],
      deleteSavedGame: deleteSpy,
    });

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole('button', { name: /History/i }));
    expect(screen.getByText('Saved Games (1)')).toBeInTheDocument();
    expect(screen.getByText('Alice vs Bob (1-0)')).toBeInTheDocument();
    expect(screen.getByText(/Custom Endgame · Accuracy 94.2% \/ 88.5%/)).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Delete saved game'));
    expect(deleteSpy).toHaveBeenCalledWith('saved-1');

    await act(async () => {
      fireEvent.click(screen.getByText('Alice vs Bob (1-0)'));
    });
    expect(screen.queryByText('Saved Games (1)')).not.toBeInTheDocument();
    expect(useAnalysisStore.getState().gameId).toBe('saved-1');
  });
});
