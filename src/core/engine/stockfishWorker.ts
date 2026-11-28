import type { EngineThreadMode } from './types';

export interface WorkerLike {
  postMessage: (message: string) => void;
  terminate: () => void;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

/**
 * Detects whether multi-threaded WASM Stockfish is supported in the current browser context.
 */
export function detectEngineThreadMode(): EngineThreadMode {
  if (
    typeof window !== 'undefined' &&
    window.crossOriginIsolated &&
    typeof SharedArrayBuffer !== 'undefined'
  ) {
    return 'multi-thread';
  }
  return 'single-thread';
}

/**
 * Instantiates the appropriate Stockfish 19 worker asset for the detected threading mode,
 * with an optional `preferLite` fallback for constrained environments.
 */
export function createStockfishWorker(opts?: {
  preferLite?: boolean;
}): { worker: WorkerLike; mode: EngineThreadMode } {
  const mode = detectEngineThreadMode();
  const useLite = opts?.preferLite ?? false;
  const scriptPath =
    mode === 'multi-thread'
      ? useLite
        ? '/engine/stockfish-19-lite.js'
        : '/engine/stockfish-19.js'
      : useLite
        ? '/engine/stockfish-19-lite-single.js'
        : '/engine/stockfish-19-single.js';

  const worker = new Worker(scriptPath);
  return { worker: worker as unknown as WorkerLike, mode };
}
