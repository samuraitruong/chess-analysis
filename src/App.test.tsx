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
    expect(screen.getByText(/Play vs Stockfish/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Presets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adaptive' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Adaptive' }));
    expect(screen.getByText(/Adaptive Bot Rating/i)).toBeInTheDocument();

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

    const textarea = screen.getByPlaceholderText('Paste single or multi-game PGN or FEN here...');
    const clearBtn = screen.getByRole('button', { name: /^Clear$/i });
    expect(clearBtn).toBeDisabled();

    fireEvent.change(textarea, {
      target: { value: 'not a chess game' },
    });
    expect(clearBtn).not.toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Load PGN \/ FEN/i }));
    expect(screen.getByText(/Invalid PGN/i)).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(textarea).toHaveValue('');
    expect(clearBtn).toBeDisabled();
    expect(screen.queryByText(/Invalid PGN/i)).not.toBeInTheDocument();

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
    fireEvent.click(within(modal).getByRole('button', { name: 'Place White King' }));
    const e1Square = modal.querySelector('[data-square="e1"]');
    expect(e1Square).not.toBeNull();
    fireEvent.click(e1Square!);

    fireEvent.click(within(modal).getByRole('button', { name: 'Place Black King' }));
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
    expect(screen.getByText('Game Library (1)')).toBeInTheDocument();
    expect(screen.getByText('Alice vs Bob (1-0)')).toBeInTheDocument();
    expect(screen.getByText(/Custom Endgame · Accuracy 94.2% \/ 88.5%/)).toBeInTheDocument();

    // Search library filters out non-matching games
    const searchInput = screen.getByLabelText('Search library');
    fireEvent.change(searchInput, { target: { value: 'Carlsen' } });
    expect(screen.queryByText('Alice vs Bob (1-0)')).not.toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getByText('Alice vs Bob (1-0)')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Delete saved game'));
    expect(deleteSpy).toHaveBeenCalledWith('saved-1');

    await act(async () => {
      fireEvent.click(screen.getByText('Alice vs Bob (1-0)'));
    });
    expect(screen.queryByText('Game Library (1)')).not.toBeInTheDocument();
    expect(useAnalysisStore.getState().gameId).toBe('saved-1');
  });

  it('closes ImportModal and HistoryDrawer on Escape/backdrop and clears online games on tab switch', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('archives')) {
        return new Response(JSON.stringify({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/01'] }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          games: [
            {
              url: 'https://chess.com/game/1',
              pgn: '[White "Hikaru"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 e5 1-0',
              end_time: 1700000000,
              white: { username: 'Hikaru', rating: 2800 },
              black: { username: 'Opponent', rating: 2700 },
            },
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      await act(async () => {
        render(<App />);
      });

      // TopBar accessible button names
      expect(screen.getByRole('button', { name: 'History' })).toBeInTheDocument();

      // Open ImportModal, upload .pgn file (reads text + resets value), fetch Chess.com games via Enter, switch to Lichess -> cleared
      fireEvent.click(screen.getByRole('button', { name: 'Import Game' }));
      expect(screen.getByRole('dialog', { name: 'Import or Setup Game' })).toBeInTheDocument();

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const pgnFile = new File(['1. d4 d5 2. c4'], 'sample.pgn', { type: 'text/plain' });
      Object.defineProperty(pgnFile, 'text', {
        value: vi.fn().mockResolvedValue('1. d4 d5 2. c4'),
      });
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [pgnFile] } });
      });
      expect(
        screen.getByPlaceholderText('Paste single or multi-game PGN or FEN here...')
      ).toHaveValue('1. d4 d5 2. c4');
      expect(fileInput.value).toBe('');

      fireEvent.click(screen.getByRole('button', { name: 'Chess.com' }));
      const usernameInput = screen.getByPlaceholderText('Enter Chess.com username');
      fireEvent.change(usernameInput, { target: { value: 'hikaru' } });
      await act(async () => {
        fireEvent.keyDown(usernameInput, { key: 'Enter' });
      });
      expect(screen.getByText(/Hikaru \(2800\) vs Opponent \(2700\)/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Lichess' }));
      expect(screen.queryByText(/Hikaru \(2800\) vs Opponent \(2700\)/)).not.toBeInTheDocument();

      // Escape closes ImportModal
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Import or Setup Game' })).not.toBeInTheDocument();

      // Backdrop click closes HistoryDrawer
      fireEvent.click(screen.getByRole('button', { name: 'History' }));
      const drawer = screen.getByRole('dialog', { name: 'Saved Games' });
      expect(drawer).toBeInTheDocument();
      fireEvent.click(drawer.parentElement!);
      expect(screen.queryByRole('dialog', { name: 'Saved Games' })).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('supports multi-game PGN selector, move comment editor, and HistoryDrawer collections', async () => {
    await act(async () => {
      render(<App />);
    });

    // Multi-game PGN paste shows selector
    fireEvent.click(screen.getByRole('button', { name: 'Import Game' }));
    const textarea = screen.getByPlaceholderText('Paste single or multi-game PGN or FEN here...');
    fireEvent.change(textarea, {
      target: {
        value: `[White "Player One"]
[Black "Player Two"]
[Result "1-0"]

1. e4 e5 1-0

[White "Player Three"]
[Black "Player Four"]
[Result "0-1"]

1. d4 d5 0-1`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load PGN / FEN' }));
    expect(screen.getByText(/Found 2 games in PGN/i)).toBeInTheDocument();

    // Select second game
    await act(async () => {
      fireEvent.click(screen.getByText(/#2 · Player Three/));
    });
    expect(screen.queryByRole('dialog', { name: 'Import or Setup Game' })).not.toBeInTheDocument();

    // Step to 1. d4 and add move note + Save
    fireEvent.click(screen.getByTitle('Next move (→)'));
    const commentInput = screen.getByLabelText('Move comment');
    fireEvent.change(commentInput, { target: { value: 'Solid Queen Pawn opening' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    });
    expect(screen.getByText('Solid Queen Pawn opening')).toBeInTheDocument();

    // Open HistoryDrawer and create a collection
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    const colInput = screen.getByLabelText('New collection name');
    fireEvent.change(colInput, { target: { value: 'My Prep' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create/i }));
    });
    expect(screen.getByRole('button', { name: /My Prep \(0\)/i })).toBeInTheDocument();
  });
});
