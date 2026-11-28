import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const srcDir = resolve(rootDir, 'node_modules/stockfish/bin');
const outDir = resolve(rootDir, 'public/engine');

const files = [
  'stockfish-19.js',
  'stockfish-19.wasm',
  'stockfish-19-single.js',
  'stockfish-19-single.wasm',
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
];

if (!existsSync(srcDir)) {
  console.warn('[copy-stockfish] node_modules/stockfish/bin not found; skipping.');
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const from = resolve(srcDir, file);
  const to = resolve(outDir, file);
  if (existsSync(from)) {
    copyFileSync(from, to);
  }
}
console.log('[copy-stockfish] Copied Stockfish 19 (full + lite) WASM assets to public/engine/');
