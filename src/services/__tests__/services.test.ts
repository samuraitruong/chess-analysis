import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../core/chess/pgnImport';
import { DEFAULT_ENGINE_SETTINGS } from '../../core/engine/types';
import { SAMPLE_GAMES } from '../sampleGames';
import { playChessSound } from '../sound';
import { evalCacheAdapter, gameStorage, settingsStorage } from '../storage';

describe('sample games, sound cues, and storage fallbacks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses all SAMPLE_GAMES cleanly into variation trees', () => {
    expect(SAMPLE_GAMES).toHaveLength(2);
    for (const game of SAMPLE_GAMES) {
      const tree = createTreeFromPgn(game.pgn);
      expect(Object.keys(tree.nodes).length).toBeGreaterThan(10);
      expect(tree.headers.White).toBeTruthy();
      expect(tree.headers.Black).toBeTruthy();
      expect(tree.headers.Result).toBe('1-0');
    }
  });

  it('plays Web Audio cue when enabled, resumes suspended context, and is a no-op when disabled', () => {
    const start = vi.fn();
    const stop = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();
    const resume = vi.fn().mockResolvedValue(undefined);

    class MockAudioContext {
      currentTime = 1;
      state = 'suspended';
      destination = {};
      resume = resume;
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime, exponentialRampToValueAtTime },
          connect,
          start,
          stop,
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime, exponentialRampToValueAtTime },
          connect,
        };
      }
    }

    vi.stubGlobal('AudioContext', MockAudioContext);

    playChessSound('move', false);
    expect(start).not.toHaveBeenCalled();
    expect(resume).not.toHaveBeenCalled();

    playChessSound('check', true);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(setValueAtTime).toHaveBeenCalledWith(620, 1);
  });

  it('falls back gracefully when IndexedDB is unavailable', async () => {
    await expect(gameStorage.list()).resolves.toEqual([]);
    await expect(settingsStorage.load()).resolves.toEqual(DEFAULT_ENGINE_SETTINGS);
    await expect(evalCacheAdapter.get('8/8/8/8/8/8/8/8 w - - 0 1', 12, 1)).resolves.toBeNull();
  });
});
