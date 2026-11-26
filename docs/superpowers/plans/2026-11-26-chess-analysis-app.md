# Chess Analysis & Game Review Web App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a browser-only React 19 + TypeScript chess analysis and game review web app powered by Stockfish 19 WASM with Chess.com-style Game Review (Accuracy %, Estimated Elo, 10 move classifications, Win% graph, Coach feedback, Retry Mistake), Live Analysis (Top 5 MultiPV lines, Depth/Threads/Hash settings, ranked board arrows, Variation Tree), Play vs Engine, and PGN/FEN/Chess.com/Lichess import with IndexedDB persistence.

**Architecture:** Pure TypeScript domain modules in `src/core/` (`chess`, `engine`, `review`) are kept completely decoupled from React and DOM APIs so all tree manipulation, UCI parsing, Win% math, move classification, Accuracy %, and Estimated Elo are deterministic and unit-tested directly with Vitest. A cancellable `EngineClient` coordinates a dedicated Stockfish v19 Lite NNUE Web Worker (multi-threaded when `crossOriginIsolated`, automatic `-single` fallback), while `Dexie` caches evaluations and games in IndexedDB and `Zustand` binds state cleanly to the `react-chessboard` v5 UI.

**Tech Stack:** React `19.3.1`, TypeScript, Vite `8.3.8`, Tailwind CSS `4.3.5`, `react-chessboard` `5.12.4`, `chess.js` `1.4.0`, `stockfish` `19.0.1`, `zustand` `5.1.0`, `dexie` `4.4.7`, `lucide-react` `1.81.0`, `vitest` `5.1.2`, `@testing-library/react` `16.3.3`

**Spec:** [2026-11-26-chess-analysis-app-design.md](file:///Users/truongnguyen/source/chess-analysis/docs/superpowers/specs/2026-11-26-chess-analysis-app-design.md)

## Global Constraints

- React 19 (`^19.3.1`), Vite (`^8.3.8`), Tailwind CSS v4 (`^4.3.5`), TypeScript strict mode (`"strict": true`).
- Zero backend dependencies; all analysis, review, and storage run client-side in the browser.
- Pure `src/core/chess/` and `src/core/review/` modules must never import React, DOM APIs, or IndexedDB.
- Every Stockfish `PvLine` and `EngineEvaluation` score is normalized to **White's perspective** (`+` favors White, `-` favors Black).
- Hybrid Stockfish v19 Lite NNUE worker assets (`stockfish-19-lite.*` and `stockfish-19-lite-single.*`) served from `public/engine/`; Vite dev & preview configure COOP/COEP headers (`same-origin` / `require-corp`) with automatic single-threaded fallback when `!window.crossOriginIsolated`.
- Configurable Engine Depth (`10`–`26`, default `18`), MultiPV (`1`–`5`, default `5`), Threads (`1`–`hardwareConcurrency`), Hash (`16`–`256 MB`), and Review Depth (`12` | `16` | `18` | `20`, default `16`).
- Every task ends with `vitest` passing for its scope and a clean git commit.

---

### Task 1: Project Scaffolding, Vite COOP/COEP Headers, Tailwind v4 & Stockfish Worker Assets

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `scripts/copy-stockfish.mjs`
- Create: `public/_headers`
- Create: `vercel.json`
- Create: `src/index.css`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Create: `src/test/setup.ts`
- Test: `src/App.test.tsx`

**Interfaces:**
- Produces: Working Vite + React 19 + Tailwind v4 + Vitest workspace, COOP/COEP dev/preview headers, and copied Stockfish v19 Lite NNUE binaries in `public/engine/`.

- [ ] **Step 1: Initialize `package.json` and TypeScript/Vite config files**

Create `package.json`:
```json
{
  "name": "chess-analysis",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "postinstall": "node scripts/copy-stockfish.mjs",
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "chess.js": "^1.4.0",
    "dexie": "^4.4.7",
    "lucide-react": "^1.81.0",
    "react": "^19.3.1",
    "react-chessboard": "^5.12.4",
    "react-dom": "^19.3.1",
    "stockfish": "^19.0.1",
    "zustand": "^5.1.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.3.3",
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "@vitejs/plugin-react": "^4.5.0",
    "jsdom": "^26.1.0",
    "tailwindcss": "^4.3.5",
    "typescript": "^5.8.3",
    "vite": "^8.3.8",
    "vitest": "^5.1.2"
  }
}
```

Create `scripts/copy-stockfish.mjs`:
```js
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const srcDir = resolve(rootDir, 'node_modules/stockfish/bin');
const outDir = resolve(rootDir, 'public/engine');

const files = [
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
console.log('[copy-stockfish] Copied Stockfish 19 Lite WASM assets to public/engine/');
```

Create `tsconfig.json`:
```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

Create `tsconfig.app.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "types": ["vitest/globals"]
  },
  "include": ["src"]
}
```

Create `tsconfig.node.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

Create `vite.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const coopCoepHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    headers: coopCoepHeaders,
  },
  preview: {
    headers: coopCoepHeaders,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
```

Create `public/_headers`:
```text
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

Create `vercel.json`:
```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    }
  ]
}
```

Create `.gitignore`:
```text
node_modules
dist
public/engine
.DS_Store
```

- [ ] **Step 2: Create app entry files and smoke test**

Create `index.html`:
```html
<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Grandmaster Studio — Chess Analysis & Game Review</title>
  </head>
  <body class="bg-[#0F1115] text-slate-100 antialiased selection:bg-emerald-500/30">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Create `src/index.css`:
```css
@import "tailwindcss";

@layer base {
  html,
  body,
  #root {
    height: 100%;
  }

  .tabular-nums {
    font-variant-numeric: tabular-nums;
  }
}
```

Create `src/main.tsx`:
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

Create `src/App.tsx`:
```tsx
export default function App() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0F1115] text-slate-100">
      <h1 className="text-xl font-semibold">Grandmaster Studio</h1>
    </main>
  );
}
```

Create `src/test/setup.ts`:
```ts
import '@testing-library/jest-dom/vitest';
```

Create `src/App.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App smoke test', () => {
  it('renders application shell heading', () => {
    render(<App />);
    expect(screen.getByText('Grandmaster Studio')).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Install dependencies, verify Stockfish assets copied, and run test + build**

Run:
```bash
npm install && ls -la public/engine && npm test && npm run build
```
Expected: `public/engine/` contains all 4 `stockfish-19-lite*` files, `npm test` exits 0 (1 passed), `npm run build` exits 0.

- [ ] **Step 4: Commit scaffolding**

```bash
git add .gitignore package.json package-lock.json tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts index.html scripts/copy-stockfish.mjs public/_headers vercel.json src/
git commit -m "chore: scaffold React 19, Vite, Tailwind v4, Vitest, and Stockfish 19 assets"
```

---

### Task 2: Variation Tree & PGN/FEN Import/Export

**Files:**
- Create: `src/core/chess/types.ts`
- Create: `src/core/chess/variationTree.ts`
- Create: `src/core/chess/pgnImport.ts`
- Test: `src/core/chess/__tests__/variationTree.test.ts`
- Test: `src/core/chess/__tests__/pgnImport.test.ts`

**Interfaces:**
- Produces:
  - `MoveClassification`, `GameHeaders`, `MoveNode`, `VariationTree`, `MaterialSummary`
  - `createTreeFromFen(fen?: string, headers?: GameHeaders): VariationTree`
  - `createTreeFromPgn(pgn: string): VariationTree`
  - `appendOrFocusMove(tree: VariationTree, parentId: string, move: { from: string; to: string; promotion?: string } | string): { tree: VariationTree; nodeId: string } | null`
  - `promoteVariation(tree: VariationTree, nodeId: string): VariationTree`
  - `deleteVariation(tree: VariationTree, nodeId: string): { tree: VariationTree; fallbackNodeId: string }`
  - `getMainLineIds(tree: VariationTree): string[]`
  - `getPathToNode(tree: VariationTree, nodeId: string): string[]`
  - `exportTreeToPgn(tree: VariationTree): string`
  - `computeMaterialSummary(fen: string): MaterialSummary`

- [ ] **Step 1: Write failing tests for `variationTree` and `pgnImport`**

Create `src/core/chess/__tests__/variationTree.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  appendOrFocusMove,
  computeMaterialSummary,
  createTreeFromFen,
  deleteVariation,
  exportTreeToPgn,
  getMainLineIds,
  getPathToNode,
  promoteVariation,
} from '../variationTree';

describe('variationTree', () => {
  it('appends main line moves and branches variations cleanly', () => {
    let tree = createTreeFromFen();
    const r1 = appendOrFocusMove(tree, tree.rootId, 'e4')!;
    tree = r1.tree;
    const r2 = appendOrFocusMove(tree, r1.nodeId, 'e5')!;
    tree = r2.tree;
    const r3 = appendOrFocusMove(tree, r1.nodeId, 'c5')!;
    tree = r3.tree;

    // Replaying existing move focuses existing node instead of duplicating
    const dup = appendOrFocusMove(tree, r1.nodeId, 'c5')!;
    expect(dup.nodeId).toBe(r3.nodeId);
    expect(dup.tree.nodes[r1.nodeId].childrenIds).toEqual([r2.nodeId, r3.nodeId]);
    expect(getMainLineIds(tree)).toEqual([tree.rootId, r1.nodeId, r2.nodeId]);

    // Promote Sicilian sideline to main line
    const promoted = promoteVariation(tree, r3.nodeId);
    expect(promoted.nodes[r1.nodeId].childrenIds).toEqual([r3.nodeId, r2.nodeId]);
    expect(getMainLineIds(promoted)).toEqual([promoted.rootId, r1.nodeId, r3.nodeId]);
    expect(getPathToNode(promoted, r3.nodeId)).toEqual([promoted.rootId, r1.nodeId, r3.nodeId]);
  });

  it('deletes a variation subtree and returns parent fallback', () => {
    let tree = createTreeFromFen();
    const m1 = appendOrFocusMove(tree, tree.rootId, 'd4')!;
    tree = m1.tree;
    const m2 = appendOrFocusMove(tree, m1.nodeId, 'd5')!;
    tree = m2.tree;
    const alt = appendOrFocusMove(tree, m1.nodeId, 'Nf6')!;
    tree = alt.tree;
    const alt2 = appendOrFocusMove(tree, alt.nodeId, 'c4')!;
    tree = alt2.tree;

    const deleted = deleteVariation(tree, alt.nodeId);
    expect(deleted.fallbackNodeId).toBe(m1.nodeId);
    expect(deleted.tree.nodes[alt.nodeId]).toBeUndefined();
    expect(deleted.tree.nodes[alt2.nodeId]).toBeUndefined();
    expect(deleted.tree.nodes[m1.nodeId].childrenIds).toEqual([m2.nodeId]);
  });

  it('exports PGN with variations and headers', () => {
    let tree = createTreeFromFen(undefined, { White: 'Alice', Black: 'Bob', Result: '*' });
    const e4 = appendOrFocusMove(tree, tree.rootId, 'e4')!;
    tree = e4.tree;
    const e5 = appendOrFocusMove(tree, e4.nodeId, 'e5')!;
    tree = e5.tree;
    const c5 = appendOrFocusMove(tree, e4.nodeId, 'c5')!;
    tree = c5.tree;

    const pgn = exportTreeToPgn(tree);
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('1. e4 e5 (1... c5)');
  });

  it('computes captured pieces and material advantage accurately', () => {
    // Black missing queen and pawn after White captures them
    const fen = 'rnb1kbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const mat = computeMaterialSummary(fen);
    expect(mat.advantageWhite).toBe(10);
    expect(mat.capturedByWhite).toContain('q');
    expect(mat.capturedByWhite).toContain('p');
  });
});
```

Create `src/core/chess/__tests__/pgnImport.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createTreeFromPgn, parseFenStrict } from '../pgnImport';
import { getMainLineIds } from '../variationTree';

describe('pgnImport', () => {
  it('parses standard PGN with headers, comments, and moves', () => {
    const pgn = `[Event "Test"]
[White "Carlsen"]
[Black "Nakamura"]
[WhiteElo "2830"]
[BlackElo "2790"]
[Result "1-0"]

1. e4 {King pawn} e5 2. Nf3 Nc6 3. Bb5 1-0`;

    const tree = createTreeFromPgn(pgn);
    const ids = getMainLineIds(tree);
    expect(tree.headers.White).toBe('Carlsen');
    expect(tree.headers.WhiteElo).toBe('2830');
    expect(ids).toHaveLength(6); // root + 5 plies
    expect(tree.nodes[ids[1]].san).toBe('e4');
    expect(tree.nodes[ids[1]].comment).toBe('King pawn');
    expect(tree.nodes[ids[5]].san).toBe('Bb5');
  });

  it('throws descriptive error on invalid PGN or FEN', () => {
    expect(() => createTreeFromPgn('1. e4 e9')).toThrow(/Invalid PGN/i);
    expect(() => parseFenStrict('not-a-fen')).toThrow(/Invalid FEN/i);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/core/chess/__tests__/`
Expected: FAIL because modules do not exist yet.

- [ ] **Step 3: Implement `types.ts`, `variationTree.ts`, and `pgnImport.ts`**

Create `src/core/chess/types.ts`:
```ts
export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface GameHeaders {
  Event?: string;
  Site?: string;
  Date?: string;
  Round?: string;
  White?: string;
  Black?: string;
  Result?: string;
  WhiteElo?: string;
  BlackElo?: string;
  TimeControl?: string;
  ECO?: string;
  Opening?: string;
  FEN?: string;
  [key: string]: string | undefined;
}

export interface MoveNode {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  ply: number;
  moveNumber: number;
  turn: 'w' | 'b';
  san: string;
  uci: string;
  fen: string;
  comment?: string;
  classification?: MoveClassification;
  winPctAfter?: number;
  winPctLoss?: number;
}

export interface VariationTree {
  rootId: string;
  nodes: Record<string, MoveNode>;
  headers: GameHeaders;
}

export interface MaterialSummary {
  whiteScore: number;
  blackScore: number;
  advantageWhite: number;
  capturedByWhite: string[]; // lowercase piece symbols: q, r, b, n, p
  capturedByBlack: string[]; // uppercase piece symbols: Q, R, B, N, P
}
```

Create `src/core/chess/variationTree.ts`:
```ts
import { Chess } from 'chess.js';
import type { GameHeaders, MaterialSummary, MoveNode, VariationTree } from './types';

export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let nodeSeq = 0;
function nextNodeId(): string {
  nodeSeq += 1;
  return `n_${Date.now().toString(36)}_${nodeSeq.toString(36)}`;
}

export function createTreeFromFen(
  fen: string = STANDARD_FEN,
  headers: GameHeaders = {}
): VariationTree {
  const chess = new Chess(fen);
  const normalizedFen = chess.fen();
  const sideToMove = chess.turn();
  const fullMove = Number(normalizedFen.split(' ')[5] ?? '1');
  const rootId = 'root';

  const nextHeaders: GameHeaders = { ...headers };
  if (normalizedFen !== STANDARD_FEN && !nextHeaders.FEN) {
    nextHeaders.FEN = normalizedFen;
  }

  return {
    rootId,
    headers: nextHeaders,
    nodes: {
      [rootId]: {
        id: rootId,
        parentId: null,
        childrenIds: [],
        ply: 0,
        moveNumber: sideToMove === 'w' ? Math.max(0, fullMove - 1) : fullMove,
        turn: sideToMove === 'w' ? 'b' : 'w',
        san: '',
        uci: '',
        fen: normalizedFen,
      },
    },
  };
}

export function appendOrFocusMove(
  tree: VariationTree,
  parentId: string,
  moveInput: { from: string; to: string; promotion?: string } | string
): { tree: VariationTree; nodeId: string } | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;

  const chess = new Chess(parent.fen);
  let played;
  try {
    played = chess.move(moveInput);
  } catch {
    return null;
  }
  if (!played) return null;

  const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
  for (const childId of parent.childrenIds) {
    const child = tree.nodes[childId];
    if (child && child.uci === uci) {
      return { tree, nodeId: childId };
    }
  }

  const newId = nextNodeId();
  const ply = parent.ply + 1;
  const moveNumber = played.color === 'w' ? (parent.turn === 'b' ? parent.moveNumber + 1 : parent.moveNumber) : parent.moveNumber;
  const newNode: MoveNode = {
    id: newId,
    parentId,
    childrenIds: [],
    ply,
    moveNumber: Math.max(1, moveNumber),
    turn: played.color,
    san: played.san,
    uci,
    fen: chess.fen(),
  };

  return {
    nodeId: newId,
    tree: {
      ...tree,
      nodes: {
        ...tree.nodes,
        [parentId]: {
          ...parent,
          childrenIds: [...parent.childrenIds, newId],
        },
        [newId]: newNode,
      },
    },
  };
}

export function promoteVariation(tree: VariationTree, nodeId: string): VariationTree {
  const node = tree.nodes[nodeId];
  if (!node || !node.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  if (!parent || parent.childrenIds[0] === nodeId) return tree;

  const reordered = [nodeId, ...parent.childrenIds.filter((id) => id !== nodeId)];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parent.id]: {
        ...parent,
        childrenIds: reordered,
      },
    },
  };
}

export function deleteVariation(
  tree: VariationTree,
  nodeId: string
): { tree: VariationTree; fallbackNodeId: string } {
  const target = tree.nodes[nodeId];
  if (!target || !target.parentId) {
    return { tree, fallbackNodeId: tree.rootId };
  }

  const toDelete = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    toDelete.add(id);
    const current = tree.nodes[id];
    if (current) {
      for (const childId of current.childrenIds) {
        stack.push(childId);
      }
    }
  }

  const nextNodes: Record<string, MoveNode> = {};
  for (const [id, node] of Object.entries(tree.nodes)) {
    if (toDelete.has(id)) continue;
    if (id === target.parentId) {
      nextNodes[id] = {
        ...node,
        childrenIds: node.childrenIds.filter((cid) => cid !== nodeId),
      };
    } else {
      nextNodes[id] = node;
    }
  }

  return {
    tree: { ...tree, nodes: nextNodes },
    fallbackNodeId: target.parentId,
  };
}

export function getMainLineIds(tree: VariationTree): string[] {
  const ids: string[] = [];
  let cursor: MoveNode | undefined = tree.nodes[tree.rootId];
  while (cursor) {
    ids.push(cursor.id);
    const nextId: string | undefined = cursor.childrenIds[0];
    cursor = nextId ? tree.nodes[nextId] : undefined;
  }
  return ids;
}

export function getPathToNode(tree: VariationTree, nodeId: string): string[] {
  const path: string[] = [];
  let cursor: MoveNode | undefined = tree.nodes[nodeId];
  while (cursor) {
    path.push(cursor.id);
    cursor = cursor.parentId ? tree.nodes[cursor.parentId] : undefined;
  }
  return path.reverse();
}

function serializeLine(tree: VariationTree, nodeId: string, forceMoveNumber: boolean): string {
  const node = tree.nodes[nodeId];
  if (!node) return '';

  const parts: string[] = [];
  let current: MoveNode | undefined = node;
  let needNum = forceMoveNumber;

  while (current) {
    const prefix =
      current.turn === 'w'
        ? `${current.moveNumber}. `
        : needNum
          ? `${current.moveNumber}... `
          : '';
    let token = `${prefix}${current.san}`;
    if (current.comment) {
      token += ` {${current.comment.replace(/[{}]/g, '')}}`;
    }
    parts.push(token);

    // Emit sidelines attached to parent of next main move (i.e. siblings of current's first child)
    const parent = current.parentId ? tree.nodes[current.parentId] : undefined;
    if (parent && parent.childrenIds[0] === current.id && parent.childrenIds.length > 1) {
      for (const altId of parent.childrenIds.slice(1)) {
        const altStr = serializeLine(tree, altId, true);
        if (altStr) {
          parts.push(`(${altStr})`);
        }
      }
      needNum = true;
    } else {
      needNum = false;
    }

    const nextId: string | undefined = current.childrenIds[0];
    current = nextId ? tree.nodes[nextId] : undefined;
  }

  return parts.join(' ');
}

export function exportTreeToPgn(tree: VariationTree): string {
  const headerLines = Object.entries(tree.headers)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `[${key} "${String(value).replace(/"/g, '\\"')}"]`);

  const root = tree.nodes[tree.rootId];
  let movesText = '';
  if (root && root.childrenIds.length > 0) {
    movesText = serializeLine(tree, root.childrenIds[0], true);
  }
  const result = tree.headers.Result || '*';
  const body = movesText ? `${movesText} ${result}` : result;

  return headerLines.length > 0 ? `${headerLines.join('\n')}\n\n${body}` : body;
}

const STARTING_COUNTS: Record<string, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<string, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

export function computeMaterialSummary(fen: string): MaterialSummary {
  const placement = fen.split(' ')[0] ?? '';
  const whiteCounts: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackCounts: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in STARTING_COUNTS)) continue;
    if (ch === lower) {
      blackCounts[lower] += 1;
    } else {
      whiteCounts[lower] += 1;
    }
  }

  let whiteScore = 0;
  let blackScore = 0;
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];

  for (const piece of ['q', 'r', 'b', 'n', 'p'] as const) {
    whiteScore += whiteCounts[piece] * PIECE_VALUES[piece];
    blackScore += blackCounts[piece] * PIECE_VALUES[piece];

    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - blackCounts[piece]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(piece);

    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - whiteCounts[piece]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(piece.toUpperCase());
  }

  return {
    whiteScore,
    blackScore,
    advantageWhite: whiteScore - blackScore,
    capturedByWhite,
    capturedByBlack,
  };
}
```

Create `src/core/chess/pgnImport.ts`:
```ts
import { Chess } from 'chess.js';
import type { GameHeaders, VariationTree } from './types';
import { appendOrFocusMove, createTreeFromFen, STANDARD_FEN } from './variationTree';

export function parseFenStrict(fen: string): string {
  const trimmed = fen.trim();
  if (!trimmed) {
    throw new Error('Invalid FEN: input is empty.');
  }
  try {
    const chess = new Chess(trimmed);
    return chess.fen();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Malformed FEN string';
    throw new Error(`Invalid FEN: ${msg}`);
  }
}

export function createTreeFromPgn(pgn: string): VariationTree {
  const trimmed = pgn.trim();
  if (!trimmed) {
    throw new Error('Invalid PGN: input is empty.');
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to parse PGN moves';
    throw new Error(`Invalid PGN: ${msg}`);
  }

  const rawHeaders = chess.getHeaders();
  const headers: GameHeaders = {};
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (typeof val === 'string') headers[key] = val;
  }

  const startFen = headers.FEN ? parseFenStrict(headers.FEN) : STANDARD_FEN;
  let tree = createTreeFromFen(startFen, headers);
  let cursorId = tree.rootId;

  const commentsByFen = new Map<string, string>();
  for (const entry of chess.getComments()) {
    commentsByFen.set(entry.fen, entry.comment);
  }

  const verboseMoves = chess.history({ verbose: true });
  for (const move of verboseMoves) {
    const res = appendOrFocusMove(tree, cursorId, {
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    if (!res) {
      throw new Error(`Invalid PGN: failed applying move ${move.san}`);
    }
    tree = res.tree;
    cursorId = res.nodeId;
    const node = tree.nodes[cursorId];
    const comment = commentsByFen.get(node.fen);
    if (comment) {
      tree = {
        ...tree,
        nodes: {
          ...tree.nodes,
          [cursorId]: { ...node, comment },
        },
      };
    }
  }

  return tree;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/core/chess/__tests__/variationTree.test.ts src/core/chess/__tests__/pgnImport.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/core/chess/types.ts src/core/chess/variationTree.ts src/core/chess/pgnImport.ts src/core/chess/__tests__/
git commit -m "feat: add immutable variation tree and PGN/FEN importer"
```

---

### Task 3: Bundled ECO Opening Database & Book Detection

**Files:**
- Create: `src/core/chess/ecoData.ts`
- Create: `src/core/chess/eco.ts`
- Test: `src/core/chess/__tests__/eco.test.ts`

**Interfaces:**
- Produces:
  - `EcoEntry` (`{ eco: string; name: string; moves: string }`)
  - `lookupOpeningByFen(fen: string): EcoEntry | null`
  - `detectGameOpening(nodes: MoveNode[]): { eco: string; name: string; lastBookPly: number } | null`

- [ ] **Step 1: Write failing tests for ECO opening lookup & book ply detection**

Create `src/core/chess/__tests__/eco.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createTreeFromPgn } from '../pgnImport';
import { getMainLineIds } from '../variationTree';
import { detectGameOpening, lookupOpeningByFen } from '../eco';

describe('eco opening database', () => {
  it('identifies Ruy Lopez and Queen\'s Gambit positions by FEN', () => {
    const ruy = createTreeFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5');
    const ruyIds = getMainLineIds(ruy);
    const ruyEntry = lookupOpeningByFen(ruy.nodes[ruyIds[5]].fen);
    expect(ruyEntry?.eco).toMatch(/^C6/);
    expect(ruyEntry?.name).toContain('Ruy Lopez');

    const qgd = createTreeFromPgn('1. d4 d5 2. c4 e6');
    const qgdIds = getMainLineIds(qgd);
    const qgdEntry = lookupOpeningByFen(qgd.nodes[qgdIds[4]].fen);
    expect(qgdEntry?.eco).toMatch(/^D3/);
    expect(qgdEntry?.name).toContain("Queen's Gambit");
  });

  it('detects deepest opening match and lastBookPly in a full game', () => {
    const tree = createTreeFromPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. h3');
    const nodes = getMainLineIds(tree).map((id) => tree.nodes[id]);
    const detected = detectGameOpening(nodes);
    expect(detected).not.toBeNull();
    expect(detected!.eco).toBe('B90');
    expect(detected!.name).toContain('Najdorf');
    expect(detected!.lastBookPly).toBe(10); // 5...a6
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/core/chess/__tests__/eco.test.ts`
Expected: FAIL because `eco.ts` does not exist.

- [ ] **Step 3: Implement `ecoData.ts` and `eco.ts`**

Create `src/core/chess/ecoData.ts`:
```ts
export interface RawEcoEntry {
  eco: string;
  name: string;
  moves: string;
}

export const RAW_ECO_ENTRIES: RawEcoEntry[] = [
  { eco: 'A00', name: 'Irregular Opening', moves: '1. g4' },
  { eco: 'A00', name: 'Polish Opening', moves: '1. b4' },
  { eco: 'A01', name: 'Nimzo-Larsen Attack', moves: '1. b3' },
  { eco: 'A04', name: 'Reti Opening', moves: '1. Nf3' },
  { eco: 'A06', name: 'Reti Opening: Nimzo-Larsen', moves: '1. Nf3 d5' },
  { eco: 'A10', name: 'English Opening', moves: '1. c4' },
  { eco: 'A20', name: 'English Opening: King\'s English', moves: '1. c4 e5' },
  { eco: 'A40', name: 'Queen\'s Pawn Game', moves: '1. d4' },
  { eco: 'A45', name: 'Trompowsky Attack', moves: '1. d4 Nf6 2. Bg5' },
  { eco: 'A48', name: 'London System', moves: '1. d4 Nf6 2. Nf3 g6 3. Bf4' },
  { eco: 'A57', name: 'Benko Gambit', moves: '1. d4 Nf6 2. c4 c5 3. d5 b5' },
  { eco: 'A80', name: 'Dutch Defense', moves: '1. d4 f5' },
  { eco: 'B00', name: 'King\'s Pawn Opening', moves: '1. e4' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: '1. e4 d5' },
  { eco: 'B02', name: 'Alekhine\'s Defense', moves: '1. e4 Nf6' },
  { eco: 'B06', name: 'Modern Defense', moves: '1. e4 g6' },
  { eco: 'B07', name: 'Pirc Defense', moves: '1. e4 d6 2. d4 Nf6 3. Nc3' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: '1. e4 c6' },
  { eco: 'B12', name: 'Caro-Kann Defense: Advance', moves: '1. e4 c6 2. d4 d5 3. e5' },
  { eco: 'B13', name: 'Caro-Kann Defense: Exchange', moves: '1. e4 c6 2. d4 d5 3. exd5 cxd5' },
  { eco: 'B20', name: 'Sicilian Defense', moves: '1. e4 c5' },
  { eco: 'B22', name: 'Sicilian Defense: Alapin', moves: '1. e4 c5 2. c3' },
  { eco: 'B23', name: 'Sicilian Defense: Closed', moves: '1. e4 c5 2. Nc3' },
  { eco: 'B30', name: 'Sicilian Defense: Rossolimo', moves: '1. e4 c5 2. Nf3 Nc6 3. Bb5' },
  { eco: 'B33', name: 'Sicilian Defense: Sveshnikov', moves: '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5' },
  { eco: 'B50', name: 'Sicilian Defense: Open', moves: '1. e4 c5 2. Nf3 d6' },
  { eco: 'B70', name: 'Sicilian Defense: Dragon', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6' },
  { eco: 'B80', name: 'Sicilian Defense: Scheveningen', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e6' },
  { eco: 'B90', name: 'Sicilian Defense: Najdorf', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6' },
  { eco: 'C00', name: 'French Defense', moves: '1. e4 e6' },
  { eco: 'C02', name: 'French Defense: Advance', moves: '1. e4 e6 2. d4 d5 3. e5' },
  { eco: 'C11', name: 'French Defense: Classical', moves: '1. e4 e6 2. d4 d5 3. Nc3 Nf6' },
  { eco: 'C15', name: 'French Defense: Winawer', moves: '1. e4 e6 2. d4 d5 3. Nc3 Bb4' },
  { eco: 'C20', name: 'King\'s Pawn Game', moves: '1. e4 e5' },
  { eco: 'C25', name: 'Vienna Game', moves: '1. e4 e5 2. Nc3' },
  { eco: 'C30', name: 'King\'s Gambit', moves: '1. e4 e5 2. f4' },
  { eco: 'C42', name: 'Petrov\'s Defense', moves: '1. e4 e5 2. Nf3 Nf6' },
  { eco: 'C44', name: 'Scotch Game', moves: '1. e4 e5 2. Nf3 Nc6 3. d4' },
  { eco: 'C46', name: 'Three Knights / Four Knights', moves: '1. e4 e5 2. Nf3 Nc6 3. Nc3' },
  { eco: 'C50', name: 'Italian Game', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4' },
  { eco: 'C53', name: 'Italian Game: Giuoco Piano', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5' },
  { eco: 'C55', name: 'Italian Game: Two Knights Defense', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6' },
  { eco: 'C60', name: 'Ruy Lopez', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5' },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6' },
  { eco: 'C78', name: 'Ruy Lopez: Morphy Defense', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6' },
  { eco: 'C88', name: 'Ruy Lopez: Closed', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7' },
  { eco: 'D00', name: 'Queen\'s Pawn Game', moves: '1. d4 d5' },
  { eco: 'D02', name: 'London System', moves: '1. d4 d5 2. Nf3 Nf6 3. Bf4' },
  { eco: 'D06', name: 'Queen\'s Gambit', moves: '1. d4 d5 2. c4' },
  { eco: 'D10', name: 'Slav Defense', moves: '1. d4 d5 2. c4 c6' },
  { eco: 'D20', name: 'Queen\'s Gambit Accepted', moves: '1. d4 d5 2. c4 dxc4' },
  { eco: 'D30', name: 'Queen\'s Gambit Declined', moves: '1. d4 d5 2. c4 e6' },
  { eco: 'D37', name: 'Queen\'s Gambit Declined: Classical', moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3' },
  { eco: 'D80', name: 'Grunfeld Defense', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 d5' },
  { eco: 'E00', name: 'Catalan Opening', moves: '1. d4 Nf6 2. c4 e6 3. g3' },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4' },
  { eco: 'E60', name: 'King\'s Indian Defense', moves: '1. d4 Nf6 2. c4 g6' },
  { eco: 'E90', name: 'King\'s Indian Defense: Classical', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O' },
];
```

Create `src/core/chess/eco.ts`:
```ts
import { Chess } from 'chess.js';
import type { MoveNode } from './types';
import { RAW_ECO_ENTRIES, type RawEcoEntry } from './ecoData';

export interface EcoEntry {
  eco: string;
  name: string;
  moves: string;
  ply: number;
}

function fenPositionKey(fen: string): string {
  const parts = fen.split(' ');
  return `${parts[0]} ${parts[1]} ${parts[2]}`;
}

let cachedIndex: Map<string, EcoEntry> | null = null;

function getEcoIndex(): Map<string, EcoEntry> {
  if (cachedIndex) return cachedIndex;

  const map = new Map<string, EcoEntry>();
  for (const raw of RAW_ECO_ENTRIES) {
    const chess = new Chess();
    try {
      chess.loadPgn(raw.moves);
    } catch {
      continue;
    }
    const ply = chess.history().length;
    const key = fenPositionKey(chess.fen());
    map.set(key, { eco: raw.eco, name: raw.name, moves: raw.moves, ply });
  }
  cachedIndex = map;
  return map;
}

export function lookupOpeningByFen(fen: string): EcoEntry | null {
  return getEcoIndex().get(fenPositionKey(fen)) ?? null;
}

export function detectGameOpening(
  nodes: MoveNode[]
): { eco: string; name: string; lastBookPly: number } | null {
  let matched: EcoEntry | null = null;
  let lastBookPly = 0;

  for (const node of nodes) {
    if (node.ply === 0) continue;
    if (node.ply > 24) break;
    const entry = lookupOpeningByFen(node.fen);
    if (entry) {
      matched = entry;
      lastBookPly = node.ply;
    }
  }

  if (!matched) return null;
  return { eco: matched.eco, name: matched.name, lastBookPly };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/core/chess/__tests__/eco.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/chess/ecoData.ts src/core/chess/eco.ts src/core/chess/__tests__/eco.test.ts
git commit -m "feat: add bundled ECO opening database and book detection"
```

---

### Task 4: Stockfish UCI Parser & Engine Types

**Files:**
- Create: `src/core/engine/types.ts`
- Create: `src/core/engine/uciParser.ts`
- Test: `src/core/engine/__tests__/uciParser.test.ts`

**Interfaces:**
- Produces:
  - `EngineSettings`, `PvLine`, `EngineEvaluation`, `EngineMode`, `EngineStatus`
  - `cpOrMateToWinPct(scoreType: 'cp' | 'mate', score: number): number`
  - `uciMovesToSan(fen: string, uciMoves: string[]): string[]`
  - `parseUciInfoLine(line: string, fen: string): PvLine | null`
  - `parseBestMoveLine(line: string): { bestMoveUci: string | null; ponderUci: string | null } | null`

- [ ] **Step 1: Write failing tests for UCI parser and White-perspective normalization**

Create `src/core/engine/__tests__/uciParser.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { parseBestMoveLine, parseUciInfoLine, uciMovesToSan } from '../uciParser';

describe('uciParser', () => {
  it('parses MultiPV info line for White to move', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const line =
      'info depth 14 seldepth 20 multipv 1 score cp 32 nodes 125000 nps 950000 time 131 pv e2e4 e7e5 g1f3';
    const parsed = parseUciInfoLine(line, startFen)!;
    expect(parsed.multipv).toBe(1);
    expect(parsed.depth).toBe(14);
    expect(parsed.scoreType).toBe('cp');
    expect(parsed.score).toBe(32);
    expect(parsed.sanMoves).toEqual(['e4', 'e5', 'Nf3']);
    expect(parsed.winPct).toBeGreaterThan(50);
  });

  it('flips centipawn and mate scores to White perspective when Black is to move', () => {
    const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const cpLine =
      'info depth 12 multipv 2 score cp 45 nodes 50000 nps 800000 pv c7c5 g1f3';
    const parsedCp = parseUciInfoLine(cpLine, blackTurnFen)!;
    // +45 for Black means -45 from White perspective
    expect(parsedCp.score).toBe(-45);
    expect(parsedCp.winPct).toBeLessThan(50);

    const mateLine = 'info depth 10 multipv 1 score mate 2 nodes 1000 nps 100000 pv d8h4';
    const parsedMate = parseUciInfoLine(mateLine, blackTurnFen)!;
    expect(parsedMate.scoreType).toBe('mate');
    expect(parsedMate.score).toBe(-2);
    expect(parsedMate.winPct).toBeLessThan(1);
  });

  it('ignores non-pv info lines like currmove and parses bestmove', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(parseUciInfoLine('info depth 12 currmove e2e4 currmovenumber 1', startFen)).toBeNull();
    expect(parseBestMoveLine('bestmove e2e4 ponder e7e5')).toEqual({
      bestMoveUci: 'e2e4',
      ponderUci: 'e7e5',
    });
    expect(uciMovesToSan(startFen, ['e2e4', 'e7e5'])).toEqual(['e4', 'e5']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/core/engine/__tests__/uciParser.test.ts`
Expected: FAIL because files do not exist.

- [ ] **Step 3: Implement `src/core/engine/types.ts` and `src/core/engine/uciParser.ts`**

Create `src/core/engine/types.ts`:
```ts
export type EngineThreadMode = 'multi-thread' | 'single-thread';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'analyzing' | 'error';

export interface PvLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  scoreType: 'cp' | 'mate';
  score: number; // White-normalized centipawns or mate-in-N
  winPct: number; // White Win% [0..100]
  nodes: number;
  nps: number;
  uciMoves: string[];
  sanMoves: string[];
}

export interface EngineEvaluation {
  fen: string;
  targetDepth: number;
  currentDepth: number;
  multiPv: number;
  lines: PvLine[];
  bestMoveUci: string | null;
  ponderUci: string | null;
  isComplete: boolean;
  timestamp: number;
}

export type BoardThemeId = 'slate' | 'walnut' | 'green' | 'midnight';

export interface EngineSettings {
  depth: number;
  multiPv: number;
  threads: number;
  hashMb: 16 | 32 | 64 | 128 | 256;
  reviewDepth: 12 | 16 | 18 | 20;
  showThreat: boolean;
  showArrows: boolean;
  visibleArrowCount: number;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
}

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  depth: 18,
  multiPv: 5,
  threads: 2,
  hashMb: 64,
  reviewDepth: 16,
  showThreat: false,
  showArrows: true,
  visibleArrowCount: 3,
  boardTheme: 'slate',
  soundEnabled: true,
};
```

Create `src/core/engine/uciParser.ts`:
```ts
import { Chess } from 'chess.js';
import type { PvLine } from './types';

export function cpOrMateToWinPct(scoreType: 'cp' | 'mate', score: number): number {
  if (scoreType === 'mate') {
    if (score === 0) return 50;
    if (score > 0) return 100 - Math.min(0.5, 0.02 * score);
    return Math.min(0.5, 0.02 * Math.abs(score));
  }
  const clampedCp = Math.max(-2500, Math.min(2500, score));
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampedCp)) - 1);
  return Math.max(0.1, Math.min(99.9, raw));
}

export function uciMovesToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of uciMoves) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}

export function parseUciInfoLine(line: string, fen: string): PvLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) {
    return null;
  }
  if (line.includes(' upperbound') || line.includes(' lowerbound')) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let seldepth: number | undefined;
  let multipv = 1;
  let scoreType: 'cp' | 'mate' | null = null;
  let rawScore = 0;
  let nodes = 0;
  let nps = 0;
  let pvIndex = -1;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && tokens[i + 1]) {
      depth = Number(tokens[++i]);
    } else if (tok === 'seldepth' && tokens[i + 1]) {
      seldepth = Number(tokens[++i]);
    } else if (tok === 'multipv' && tokens[i + 1]) {
      multipv = Number(tokens[++i]);
    } else if (tok === 'score' && tokens[i + 2]) {
      const kind = tokens[++i];
      if (kind === 'cp' || kind === 'mate') {
        scoreType = kind;
        rawScore = Number(tokens[++i]);
      }
    } else if (tok === 'nodes' && tokens[i + 1]) {
      nodes = Number(tokens[++i]);
    } else if (tok === 'nps' && tokens[i + 1]) {
      nps = Number(tokens[++i]);
    } else if (tok === 'pv') {
      pvIndex = i + 1;
      break;
    }
  }

  if (!scoreType || pvIndex === -1 || pvIndex >= tokens.length) {
    return null;
  }

  const sideToMove = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const normalizedScore = sideToMove === 'b' ? -rawScore : rawScore;
  const uciMoves = tokens.slice(pvIndex);
  const sanMoves = uciMovesToSan(fen, uciMoves);

  return {
    multipv,
    depth,
    seldepth,
    scoreType,
    score: normalizedScore,
    winPct: cpOrMateToWinPct(scoreType, normalizedScore),
    nodes,
    nps,
    uciMoves,
    sanMoves,
  };
}

export function parseBestMoveLine(
  line: string
): { bestMoveUci: string | null; ponderUci: string | null } | null {
  if (!line.startsWith('bestmove ')) return null;
  const tokens = line.trim().split(/\s+/);
  const best = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null;
  const ponderIdx = tokens.indexOf('ponder');
  const ponder =
    ponderIdx !== -1 && tokens[ponderIdx + 1] && tokens[ponderIdx + 1] !== '(none)'
      ? tokens[ponderIdx + 1]
      : null;
  return { bestMoveUci: best, ponderUci: ponder };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/core/engine/__tests__/uciParser.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/engine/types.ts src/core/engine/uciParser.ts src/core/engine/__tests__/uciParser.test.ts
git commit -m "feat: add Stockfish UCI info/bestmove parser and White score normalization"
```

---

### Task 5: Stockfish Worker Loader & Cancellable Engine Client

**Files:**
- Create: `src/core/engine/stockfishWorker.ts`
- Create: `src/core/engine/engineClient.ts`
- Test: `src/core/engine/__tests__/engineClient.test.ts`

**Interfaces:**
- Produces:
  - `WorkerLike` interface (`postMessage`, `terminate`, `onmessage`, `onerror`)
  - `detectEngineThreadMode(): EngineThreadMode`
  - `createStockfishWorker(): { worker: WorkerLike; mode: EngineThreadMode }`
  - `EngineClient` class:
    - `init(): Promise<EngineThreadMode>`
    - `configure(opts: { threads: number; hashMb: number; multiPv: number; limitStrength?: boolean; elo?: number }): Promise<void>`
    - `analyzePosition(params: { fen: string; depth: number; multiPv: number; onProgress?: (evalData: EngineEvaluation) => void; signal?: AbortSignal }): Promise<EngineEvaluation>`
    - `findBotMove(params: { fen: string; elo: number; moveTimeMs?: number; signal?: AbortSignal }): Promise<string | null>`
    - `stopCurrent(): Promise<void>`
    - `dispose(): void`

- [ ] **Step 1: Write failing tests for `EngineClient` cancellation, MultiPV updates, and terminal positions**

Create `src/core/engine/__tests__/engineClient.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { EngineClient } from '../engineClient';
import type { WorkerLike } from '../stockfishWorker';

class MockStockfishWorker implements WorkerLike {
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  sent: string[] = [];
  terminated = false;

  postMessage(cmd: string) {
    this.sent.push(cmd);
    if (cmd === 'uci') {
      queueMicrotask(() => this.emit('uciok'));
    } else if (cmd === 'isready') {
      queueMicrotask(() => this.emit('readyok'));
    } else if (cmd.startsWith('go ')) {
      queueMicrotask(() => {
        this.emit('info depth 10 multipv 1 score cp 25 nodes 1000 nps 50000 pv e2e4 e7e5');
        this.emit('info depth 10 multipv 2 score cp 10 nodes 1000 nps 50000 pv d2d4 d7d5');
        this.emit('bestmove e2e4 ponder e7e5');
      });
    } else if (cmd === 'stop') {
      queueMicrotask(() => this.emit('bestmove e2e4'));
    }
  }

  emit(line: string) {
    this.onmessage?.({ data: line });
  }

  terminate() {
    this.terminated = true;
  }
}

describe('EngineClient', () => {
  it('initializes UCI, evaluates MultiPV lines, and skips terminal checkmate FENs', async () => {
    const worker = new MockStockfishWorker();
    const client = new EngineClient(() => ({ worker, mode: 'single-thread' }));

    const mode = await client.init();
    expect(mode).toBe('single-thread');

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const result = await client.analyzePosition({ fen: startFen, depth: 10, multiPv: 2 });
    expect(result.isComplete).toBe(true);
    expect(result.bestMoveUci).toBe('e2e4');
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0].multipv).toBe(1);
    expect(result.lines[1].multipv).toBe(2);

    // Fool's mate (White is checkmated -> terminal evaluation without calling `go`)
    const foolMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const sentBefore = worker.sent.length;
    const mateEval = await client.analyzePosition({ fen: foolMateFen, depth: 10, multiPv: 2 });
    expect(worker.sent.length).toBe(sentBefore);
    expect(mateEval.isComplete).toBe(true);
    expect(mateEval.lines[0].scoreType).toBe('mate');
    expect(mateEval.lines[0].score).toBe(0);
    expect(mateEval.lines[0].winPct).toBe(0);

    client.dispose();
    expect(worker.terminated).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/core/engine/__tests__/engineClient.test.ts`
Expected: FAIL because `stockfishWorker.ts` and `engineClient.ts` do not exist.

- [ ] **Step 3: Implement `stockfishWorker.ts` and `engineClient.ts`**

Create `src/core/engine/stockfishWorker.ts`:
```ts
import type { EngineThreadMode } from './types';

export interface WorkerLike {
  postMessage: (message: string) => void;
  terminate: () => void;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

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

export function createStockfishWorker(): { worker: WorkerLike; mode: EngineThreadMode } {
  const mode = detectEngineThreadMode();
  const scriptPath =
    mode === 'multi-thread'
      ? '/engine/stockfish-19-lite.js'
      : '/engine/stockfish-19-lite-single.js';

  const worker = new Worker(scriptPath);
  return { worker: worker as unknown as WorkerLike, mode };
}
```

Create `src/core/engine/engineClient.ts`:
```ts
import { Chess } from 'chess.js';
import { createStockfishWorker, type WorkerLike } from './stockfishWorker';
import type { EngineEvaluation, EngineThreadMode, PvLine } from './types';
import { parseBestMoveLine, parseUciInfoLine } from './uciParser';

interface ActiveSearch {
  fen: string;
  targetDepth: number;
  multiPv: number;
  linesByMultipv: Map<number, PvLine>;
  maxDepthSeen: number;
  onProgress?: (evaluation: EngineEvaluation) => void;
  resolve: (evaluation: EngineEvaluation) => void;
  reject: (err: Error) => void;
  aborted: boolean;
}

export class EngineClient {
  private factory: () => { worker: WorkerLike; mode: EngineThreadMode };
  private worker: WorkerLike | null = null;
  private mode: EngineThreadMode = 'single-thread';
  private readyPromise: Promise<EngineThreadMode> | null = null;
  private activeSearch: ActiveSearch | null = null;
  private pendingLineWaiters: Array<{
    predicate: (line: string) => boolean;
    resolve: (line: string) => void;
    reject: (err: Error) => void;
  }> = [];
  private lastConfig = { threads: 1, hashMb: 64, multiPv: 5, limitStrength: false, elo: 1500 };

  constructor(factory: () => { worker: WorkerLike; mode: EngineThreadMode } = createStockfishWorker) {
    this.factory = factory;
  }

  getThreadMode(): EngineThreadMode {
    return this.mode;
  }

  async init(): Promise<EngineThreadMode> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.spawnAndHandshake();
    return this.readyPromise;
  }

  private async spawnAndHandshake(): Promise<EngineThreadMode> {
    const { worker, mode } = this.factory();
    this.worker = worker;
    this.mode = mode;

    worker.onmessage = (ev) => {
      const text = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line) this.handleLine(line);
      }
    };

    worker.onerror = () => {
      const search = this.activeSearch;
      this.activeSearch = null;
      this.readyPromise = null;
      if (search && !search.aborted) {
        search.reject(new Error('Stockfish worker crashed'));
      }
    };

    this.send('uci');
    await this.waitForLine((l) => l === 'uciok', 5000);
    this.send('isready');
    await this.waitForLine((l) => l === 'readyok', 5000);
    return mode;
  }

  private handleLine(line: string): void {
    // Notify any handshake/sync waiters
    for (let i = this.pendingLineWaiters.length - 1; i >= 0; i--) {
      const waiter = this.pendingLineWaiters[i];
      if (waiter.predicate(line)) {
        this.pendingLineWaiters.splice(i, 1);
        waiter.resolve(line);
      }
    }

    const search = this.activeSearch;
    if (!search) return;

    if (line.startsWith('info ')) {
      const pvLine = parseUciInfoLine(line, search.fen);
      if (!pvLine) return;

      // Clear lower-depth entries when engine starts a deeper iteration on multipv 1
      if (pvLine.depth > search.maxDepthSeen) {
        search.maxDepthSeen = pvLine.depth;
      }
      search.linesByMultipv.set(pvLine.multipv, pvLine);
      if (!search.aborted && search.onProgress) {
        search.onProgress(this.buildEvalSnapshot(search, null, null, false));
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const bm = parseBestMoveLine(line);
      this.activeSearch = null;
      if (search.aborted) {
        search.reject(new Error('Search aborted'));
        return;
      }
      search.resolve(
        this.buildEvalSnapshot(search, bm?.bestMoveUci ?? null, bm?.ponderUci ?? null, true)
      );
    }
  }

  private buildEvalSnapshot(
    search: ActiveSearch,
    bestMoveUci: string | null,
    ponderUci: string | null,
    isComplete: boolean
  ): EngineEvaluation {
    const lines = Array.from(search.linesByMultipv.values())
      .filter((l) => l.multipv <= search.multiPv)
      .sort((a, b) => a.multipv - b.multipv);

    return {
      fen: search.fen,
      targetDepth: search.targetDepth,
      currentDepth: search.maxDepthSeen,
      multiPv: search.multiPv,
      lines,
      bestMoveUci,
      ponderUci,
      isComplete,
      timestamp: Date.now(),
    };
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private waitForLine(predicate: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pendingLineWaiters.findIndex((w) => w.resolve === wrappedResolve);
        if (idx !== -1) this.pendingLineWaiters.splice(idx, 1);
        reject(new Error('Stockfish response timeout'));
      }, timeoutMs);

      const wrappedResolve = (line: string) => {
        clearTimeout(timer);
        resolve(line);
      };
      this.pendingLineWaiters.push({
        predicate,
        resolve: wrappedResolve,
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  async stopCurrent(): Promise<void> {
    const current = this.activeSearch;
    if (!current) return;
    current.aborted = true;
    this.send('stop');
    try {
      await this.waitForLine((l) => l.startsWith('bestmove '), 1500);
    } catch {
      // Respawn hung worker cleanly
      this.dispose();
      await this.init();
      await this.configure(this.lastConfig);
    }
  }

  async configure(opts: {
    threads?: number;
    hashMb?: number;
    multiPv?: number;
    limitStrength?: boolean;
    elo?: number;
  }): Promise<void> {
    await this.init();
    this.lastConfig = { ...this.lastConfig, ...opts };
    await this.stopCurrent();

    const effectiveThreads = this.mode === 'multi-thread' ? Math.max(1, this.lastConfig.threads) : 1;
    if (this.mode === 'multi-thread') {
      this.send(`setoption name Threads value ${effectiveThreads}`);
    }
    this.send(`setoption name Hash value ${this.lastConfig.hashMb}`);
    this.send(`setoption name MultiPV value ${this.lastConfig.multiPv}`);
    this.send(
      `setoption name UCI_LimitStrength value ${this.lastConfig.limitStrength ? 'true' : 'false'}`
    );
    if (this.lastConfig.limitStrength) {
      this.send(`setoption name UCI_Elo value ${Math.max(800, Math.min(2850, this.lastConfig.elo))}`);
    }
    this.send('isready');
    await this.waitForLine((l) => l === 'readyok', 3000);
  }

  private checkTerminalPosition(fen: string, targetDepth: number, multiPv: number): EngineEvaluation | null {
    const chess = new Chess(fen);
    if (!chess.isGameOver()) return null;

    let winPct = 50;
    let scoreType: 'cp' | 'mate' = 'cp';
    let score = 0;

    if (chess.isCheckmate()) {
      scoreType = 'mate';
      score = 0;
      winPct = chess.turn() === 'w' ? 0 : 100;
    }

    return {
      fen,
      targetDepth,
      currentDepth: targetDepth,
      multiPv,
      lines: [
        {
          multipv: 1,
          depth: targetDepth,
          scoreType,
          score,
          winPct,
          nodes: 0,
          nps: 0,
          uciMoves: [],
          sanMoves: [],
        },
      ],
      bestMoveUci: null,
      ponderUci: null,
      isComplete: true,
      timestamp: Date.now(),
    };
  }

  async analyzePosition(params: {
    fen: string;
    depth: number;
    multiPv: number;
    onProgress?: (evaluation: EngineEvaluation) => void;
    signal?: AbortSignal;
  }): Promise<EngineEvaluation> {
    const terminal = this.checkTerminalPosition(params.fen, params.depth, params.multiPv);
    if (terminal) return terminal;

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    await this.init();
    await this.stopCurrent();

    if (params.signal?.aborted) {
      throw new Error('Search aborted');
    }

    if (this.lastConfig.multiPv !== params.multiPv || this.lastConfig.limitStrength) {
      await this.configure({ multiPv: params.multiPv, limitStrength: false });
    }

    return new Promise((resolve, reject) => {
      const search: ActiveSearch = {
        fen: params.fen,
        targetDepth: params.depth,
        multiPv: params.multiPv,
        linesByMultipv: new Map(),
        maxDepthSeen: 0,
        onProgress: params.onProgress,
        resolve,
        reject,
        aborted: false,
      };
      this.activeSearch = search;

      const onAbort = () => {
        void this.stopCurrent();
      };
      params.signal?.addEventListener('abort', onAbort, { once: true });

      this.send(`position fen ${params.fen}`);
      this.send(`go depth ${params.depth}`);
    });
  }

  async findBotMove(params: {
    fen: string;
    elo: number;
    moveTimeMs?: number;
    signal?: AbortSignal;
  }): Promise<string | null> {
    await this.init();
    await this.stopCurrent();
    await this.configure({ multiPv: 1, limitStrength: true, elo: params.elo });

    return new Promise((resolve, reject) => {
      const search: ActiveSearch = {
        fen: params.fen,
        targetDepth: 12,
        multiPv: 1,
        linesByMultipv: new Map(),
        maxDepthSeen: 0,
        resolve: (ev) => resolve(ev.bestMoveUci),
        reject,
        aborted: false,
      };
      this.activeSearch = search;

      const onAbort = () => {
        void this.stopCurrent();
      };
      params.signal?.addEventListener('abort', onAbort, { once: true });

      this.send(`position fen ${params.fen}`);
      this.send(`go movetime ${params.moveTimeMs ?? 600}`);
    });
  }

  dispose(): void {
    this.activeSearch = null;
    this.readyPromise = null;
    for (const w of this.pendingLineWaiters) {
      w.reject(new Error('Engine disposed'));
    }
    this.pendingLineWaiters = [];
    this.worker?.terminate();
    this.worker = null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/core/engine/__tests__/engineClient.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/engine/stockfishWorker.ts src/core/engine/engineClient.ts src/core/engine/__tests__/engineClient.test.ts
git commit -m "feat: add hybrid Stockfish worker loader and cancellable EngineClient"
```

---

### Task 6: Review Math — Win Probability, Move Classifier, Accuracy %, Estimated Elo & Coach Feedback

**Files:**
- Create: `src/core/review/types.ts`
- Create: `src/core/review/winProbability.ts`
- Create: `src/core/review/classifier.ts`
- Create: `src/core/review/accuracyAndElo.ts`
- Create: `src/core/review/coachFeedback.ts`
- Test: `src/core/review/__tests__/reviewMath.test.ts`

**Interfaces:**
- Produces:
  - `MoveReview`, `SideReviewStats`, `PhaseAccuracy`, `ClassificationCounts`, `GameReviewSummary`
  - `getMoverWinPct(whiteWinPct: number, turn: 'w' | 'b'): number`
  - `computeWinPctLoss(bestWhiteWinPct: number, afterWhiteWinPct: number, turn: 'w' | 'b'): number`
  - `classifyMove(input: ClassifyMoveInput): MoveClassification`
  - `computeMoveAccuracy(winPctLoss: number): number`
  - `computeSideStats(reviews: MoveReview[], turn: 'w' | 'b', opponentElo?: number): SideReviewStats`
  - `generateCoachFeedback(input: CoachInput): string`

- [ ] **Step 1: Write failing tests for Win%, classification boundaries, Accuracy %, Elo monotonicity, and Coach feedback**

Create `src/core/review/__tests__/reviewMath.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { computeWinPctLoss, getMoverWinPct } from '../winProbability';
import { classifyMove } from '../classifier';
import { computeMoveAccuracy, computeSideStats } from '../accuracyAndElo';
import { generateCoachFeedback } from '../coachFeedback';
import type { MoveReview } from '../types';

describe('reviewMath', () => {
  it('calculates mover win% and loss symmetrically for White and Black', () => {
    expect(getMoverWinPct(70, 'w')).toBe(70);
    expect(getMoverWinPct(70, 'b')).toBe(30);
    // Black had best at 40% White (60% Black), played move giving 55% White (45% Black) -> 15% loss
    expect(computeWinPctLoss(40, 55, 'b')).toBeCloseTo(15, 5);
  });

  it('classifies book, great, brilliant, miss, and blunder accurately', () => {
    expect(
      classifyMove({
        isBook: true,
        playedUci: 'e2e4',
        bestUci: 'e2e4',
        turn: 'w',
        bestWinPctWhiteBefore: 53,
        secondBestWinPctWhiteBefore: 51,
        winPctWhiteAfter: 53,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('book');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'd1h5',
        bestUci: 'd1h5',
        turn: 'w',
        bestWinPctWhiteBefore: 72,
        secondBestWinPctWhiteBefore: 50,
        winPctWhiteAfter: 72,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('great');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'f7e6',
        bestUci: 'f7e6',
        turn: 'w',
        bestWinPctWhiteBefore: 65,
        secondBestWinPctWhiteBefore: 58,
        winPctWhiteAfter: 65,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: true,
      })
    ).toBe('brilliant');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'a2a3',
        bestUci: 'd1h7',
        turn: 'w',
        bestWinPctWhiteBefore: 88,
        secondBestWinPctWhiteBefore: 55,
        winPctWhiteAfter: 54,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('miss');

    expect(
      classifyMove({
        isBook: false,
        playedUci: 'g2g4',
        bestUci: 'e2e4',
        turn: 'w',
        bestWinPctWhiteBefore: 52,
        secondBestWinPctWhiteBefore: 50,
        winPctWhiteAfter: 18,
        bestScoreTypeBefore: 'cp',
        afterScoreType: 'cp',
        isPieceSacrifice: false,
      })
    ).toBe('blunder');
  });

  it('produces monotonic accuracy and higher Elo for cleaner play', () => {
    expect(computeMoveAccuracy(0)).toBe(100);
    expect(computeMoveAccuracy(30)).toBeLessThan(30);

    const makeReview = (loss: number, cpLoss: number): MoveReview => ({
      nodeId: `n_${Math.random()}`,
      ply: 10,
      moveNumber: 5,
      turn: 'w',
      san: 'Nf3',
      uci: 'g1f3',
      bestUci: 'g1f3',
      bestSan: 'Nf3',
      classification: loss > 20 ? 'blunder' : 'best',
      winPctWhiteBefore: 55,
      winPctWhiteAfter: 55 - loss,
      winPctLoss: loss,
      cpLoss,
      accuracy: computeMoveAccuracy(loss),
      phase: 'middlegame',
      coachText: '',
      evalAfterDisplay: '+0.4',
    });

    const strongStats = computeSideStats([makeReview(0.2, 5), makeReview(0.5, 8)], 'w');
    const weakStats = computeSideStats([makeReview(22, 240), makeReview(18, 170)], 'w');

    expect(strongStats.accuracy).toBeGreaterThan(95);
    expect(weakStats.accuracy).toBeLessThan(55);
    expect(strongStats.estimatedElo).toBeGreaterThan(weakStats.estimatedElo + 700);
  });

  it('generates readable coach feedback referencing best move on mistakes', () => {
    const text = generateCoachFeedback({
      classification: 'blunder',
      san: 'Qh5',
      bestSan: 'Be2',
      bestReplySan: 'Nf6',
      evalAfterDisplay: '-2.8',
      openingName: null,
      bestScoreTypeBefore: 'cp',
      bestScoreBefore: 35,
    });
    expect(text).toContain('Be2');
    expect(text).toContain('Qh5');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/core/review/__tests__/reviewMath.test.ts`
Expected: FAIL because `src/core/review/` modules do not exist.

- [ ] **Step 3: Implement `types.ts`, `winProbability.ts`, `classifier.ts`, `accuracyAndElo.ts`, and `coachFeedback.ts`**

Create `src/core/review/types.ts`:
```ts
import type { MoveClassification } from '../chess/types';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export type ClassificationCounts = Record<MoveClassification, number>;

export interface PhaseAccuracy {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

export interface MoveReview {
  nodeId: string;
  ply: number;
  moveNumber: number;
  turn: 'w' | 'b';
  san: string;
  uci: string;
  bestUci: string | null;
  bestSan: string | null;
  classification: MoveClassification;
  winPctWhiteBefore: number;
  winPctWhiteAfter: number;
  winPctLoss: number;
  cpLoss: number;
  accuracy: number;
  phase: GamePhase;
  coachText: string;
  evalAfterDisplay: string;
}

export interface SideReviewStats {
  accuracy: number;
  acpl: number;
  estimatedElo: number;
  counts: ClassificationCounts;
  phases: PhaseAccuracy;
}

export interface GameReviewSummary {
  white: SideReviewStats;
  black: SideReviewStats;
  opening: { eco: string; name: string } | null;
  moves: MoveReview[];
  analyzedDepth: number;
  completedAt: number;
}
```

Create `src/core/review/winProbability.ts`:
```ts
export function getMoverWinPct(whiteWinPct: number, turn: 'w' | 'b'): number {
  return turn === 'w' ? whiteWinPct : 100 - whiteWinPct;
}

export function computeWinPctLoss(
  bestWhiteWinPct: number,
  afterWhiteWinPct: number,
  turn: 'w' | 'b'
): number {
  const bestMover = getMoverWinPct(bestWhiteWinPct, turn);
  const afterMover = getMoverWinPct(afterWhiteWinPct, turn);
  return Math.max(0, bestMover - afterMover);
}

export function formatEvalDisplay(scoreType: 'cp' | 'mate', score: number): string {
  if (scoreType === 'mate') {
    if (score === 0) return '#';
    return score > 0 ? `M${score}` : `-M${Math.abs(score)}`;
  }
  const pawns = score / 100;
  const sign = pawns > 0.05 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}
```

Create `src/core/review/classifier.ts`:
```ts
import { Chess } from 'chess.js';
import type { MoveClassification } from '../chess/types';
import { computeWinPctLoss, getMoverWinPct } from './winProbability';

export interface ClassifyMoveInput {
  isBook: boolean;
  playedUci: string;
  bestUci: string | null;
  turn: 'w' | 'b';
  bestWinPctWhiteBefore: number;
  secondBestWinPctWhiteBefore: number | null;
  winPctWhiteAfter: number;
  bestScoreTypeBefore: 'cp' | 'mate';
  afterScoreType: 'cp' | 'mate';
  isPieceSacrifice: boolean;
}

const PIECE_WORTH: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function detectPieceSacrifice(fenBefore: string, uciMove: string, turn: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved) return false;
    // Only consider non-pawn sacrifices (N/B/R/Q)
    if (moved.piece === 'p' || moved.piece === 'k') return false;

    const capturedWorth = moved.captured ? PIECE_WORTH[moved.captured] : 0;
    const movedWorth = PIECE_WORTH[moved.piece];

    // Check if opponent can capture on target square with lower or equal material gain
    const oppMoves = chess.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    if (oppMoves.length === 0) return false;

    const bestRecaptureValue = movedWorth - capturedWorth;
    return bestRecaptureValue >= 2 && chess.turn() !== turn;
  } catch {
    return false;
  }
}

export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  if (input.isBook) return 'book';

  const delta = computeWinPctLoss(
    input.bestWinPctWhiteBefore,
    input.winPctWhiteAfter,
    input.turn
  );
  const bestMoverWin = getMoverWinPct(input.bestWinPctWhiteBefore, input.turn);
  const afterMoverWin = getMoverWinPct(input.winPctWhiteAfter, input.turn);
  const isBestMove = input.bestUci !== null && input.playedUci === input.bestUci;

  if (
    input.isPieceSacrifice &&
    (isBestMove || delta <= 1.5) &&
    bestMoverWin < 90 &&
    afterMoverWin >= 45
  ) {
    return 'brilliant';
  }

  if (
    (isBestMove || delta <= 0.5) &&
    input.secondBestWinPctWhiteBefore !== null
  ) {
    const secondGap = computeWinPctLoss(
      input.bestWinPctWhiteBefore,
      input.secondBestWinPctWhiteBefore,
      input.turn
    );
    if (secondGap >= 12) {
      return 'great';
    }
  }

  if (isBestMove || delta <= 0.5) return 'best';

  if (
    (bestMoverWin >= 80 || input.bestScoreTypeBefore === 'mate') &&
    afterMoverWin < 65 &&
    afterMoverWin >= 40
  ) {
    return 'miss';
  }

  if (delta > 20) return 'blunder';
  if (delta > 10) return 'mistake';
  if (delta > 5) return 'inaccuracy';
  if (delta > 2) return 'good';
  return 'excellent';
}
```

Create `src/core/review/accuracyAndElo.ts`:
```ts
import type { MoveClassification } from '../chess/types';
import type { ClassificationCounts, GamePhase, MoveReview, PhaseAccuracy, SideReviewStats } from './types';

export function emptyClassificationCounts(): ClassificationCounts {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function computeMoveAccuracy(winPctLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, winPctLoss)) - 3.1669;
  return Math.max(0, Math.min(100, Number(raw.toFixed(2))));
}

export function detectGamePhase(fen: string, ply: number, isBook: boolean): GamePhase {
  if (isBook || ply <= 16) {
    return 'opening';
  }
  const placement = fen.split(' ')[0] ?? '';
  let nonKingMaterial = 0;
  const weights: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (lower in weights) nonKingMaterial += weights[lower];
  }
  return nonKingMaterial <= 26 ? 'endgame' : 'middlegame';
}

export function estimatePerformanceElo(
  accuracy: number,
  acpl: number,
  blunderRate: number,
  opponentElo?: number
): number {
  // Combine accuracy curve with ACPL penalty and blunder damping
  const clampedAcc = Math.max(10, Math.min(99.5, accuracy));
  const accComponent = 350 + 25.2 * clampedAcc + 0.08 * Math.pow(Math.max(0, clampedAcc - 60), 2);
  const acplPenalty = Math.min(600, acpl * 2.2);
  const blunderPenalty = blunderRate * 450;

  let rawElo = accComponent - acplPenalty * 0.18 - blunderPenalty * 0.25;
  if (opponentElo && Number.isFinite(opponentElo) && opponentElo >= 300 && opponentElo <= 3200) {
    rawElo = rawElo * 0.8 + opponentElo * 0.2;
  }

  const rounded = Math.round(rawElo / 25) * 25;
  return Math.max(400, Math.min(2900, rounded));
}

function averageAccuracy(items: MoveReview[]): number | null {
  if (items.length < 2) return null;
  const sum = items.reduce((acc, m) => acc + m.accuracy, 0);
  return Number((sum / items.length).toFixed(1));
}

export function computeSideStats(
  allReviews: MoveReview[],
  turn: 'w' | 'b',
  opponentElo?: number
): SideReviewStats {
  const sideMoves = allReviews.filter((m) => m.turn === turn);
  const counts = emptyClassificationCounts();
  for (const m of sideMoves) {
    counts[m.classification] += 1;
  }

  const scoredMoves = sideMoves.filter((m) => m.classification !== 'book');
  const pool = scoredMoves.length > 0 ? scoredMoves : sideMoves;

  const accuracy =
    pool.length === 0
      ? 100
      : Number((pool.reduce((s, m) => s + m.accuracy, 0) / pool.length).toFixed(1));

  const acpl =
    pool.length === 0
      ? 0
      : Number(
          (pool.reduce((s, m) => s + Math.min(150, m.cpLoss), 0) / pool.length).toFixed(1)
        );

  const blunderRate = pool.length === 0 ? 0 : counts.blunder / pool.length;

  const phases: PhaseAccuracy = {
    opening: averageAccuracy(sideMoves.filter((m) => m.phase === 'opening')),
    middlegame: averageAccuracy(sideMoves.filter((m) => m.phase === 'middlegame')),
    endgame: averageAccuracy(sideMoves.filter((m) => m.phase === 'endgame')),
  };

  return {
    accuracy,
    acpl,
    estimatedElo: estimatePerformanceElo(accuracy, acpl, blunderRate, opponentElo),
    counts,
    phases,
  };
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; symbol: string; color: string; bg: string }
> = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: '#2dd4bf', bg: 'bg-teal-500' },
  great: { label: 'Great', symbol: '!', color: '#38bdf8', bg: 'bg-sky-500' },
  best: { label: 'Best', symbol: '★', color: '#4ade80', bg: 'bg-emerald-500' },
  excellent: { label: 'Excellent', symbol: '✓', color: '#86efac', bg: 'bg-emerald-600' },
  good: { label: 'Good', symbol: '○', color: '#a3e635', bg: 'bg-lime-600' },
  book: { label: 'Book', symbol: '📖', color: '#c084fc', bg: 'bg-amber-700' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#facc15', bg: 'bg-yellow-500' },
  mistake: { label: 'Mistake', symbol: '?', color: '#fb923c', bg: 'bg-orange-500' },
  miss: { label: 'Miss', symbol: '×', color: '#f87171', bg: 'bg-rose-500' },
  blunder: { label: 'Blunder', symbol: '??', color: '#ef4444', bg: 'bg-red-600' },
};
```

Create `src/core/review/coachFeedback.ts`:
```ts
import type { MoveClassification } from '../chess/types';

export interface CoachInput {
  classification: MoveClassification;
  san: string;
  bestSan: string | null;
  bestReplySan: string | null;
  evalAfterDisplay: string;
  openingName: string | null;
  bestScoreTypeBefore: 'cp' | 'mate';
  bestScoreBefore: number;
}

export function generateCoachFeedback(input: CoachInput): string {
  const { classification, san, bestSan, bestReplySan, evalAfterDisplay, openingName } = input;

  switch (classification) {
    case 'book':
      return openingName
        ? `${san} is a standard book move in the ${openingName}.`
        : `${san} follows established opening theory.`;
    case 'brilliant':
      return `${san} is a brilliant sacrifice (${evalAfterDisplay}) that creates decisive initiative.`;
    case 'great':
      return `${san} is the only move that preserves the advantage (${evalAfterDisplay}).`;
    case 'best':
      return `${san} is the engine's top choice (${evalAfterDisplay}).`;
    case 'excellent':
      return `${san} is a very strong move, nearly matching ${bestSan ?? 'the top line'} (${evalAfterDisplay}).`;
    case 'good':
      return `${san} is a solid playable move (${evalAfterDisplay})${bestSan ? `, though ${bestSan} was slightly sharper` : ''}.`;
    case 'inaccuracy':
      return `${san} is a slight inaccuracy (${evalAfterDisplay}). ${bestSan ? `${bestSan} was stronger.` : ''}`.trim();
    case 'mistake':
      return `${san} is a mistake (${evalAfterDisplay}). ${bestSan ? `Playing ${bestSan} kept better control` : ''}${bestReplySan ? `, whereas ${san} allows ${bestReplySan}` : ''}.`.trim();
    case 'miss':
      return input.bestScoreTypeBefore === 'mate'
        ? `${san} misses a forced checkmate! ${bestSan ? `${bestSan} was winning on the spot.` : ''}`.trim()
        : `${san} misses a winning opportunity (${evalAfterDisplay}). ${bestSan ? `${bestSan} would have pressed a decisive edge.` : ''}`.trim();
    case 'blunder':
      return `${san} is a serious blunder (${evalAfterDisplay}). ${bestSan ? `${bestSan} was needed` : ''}${bestReplySan ? ` — ${san} runs into ${bestReplySan}` : ''}.`.trim();
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/core/review/__tests__/reviewMath.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/review/
git commit -m "feat: implement Win% curves, move classification, Accuracy %, Estimated Elo, and coach feedback"
```

---

### Task 7: Batch Game Review Orchestrator

**Files:**
- Create: `src/core/review/runGameReview.ts`
- Test: `src/core/review/__tests__/runGameReview.test.ts`

**Interfaces:**
- Consumes: `VariationTree`, `EngineEvaluation`, `EngineClient`-compatible analyzer interface, `EvalCacheProvider`
- Produces: `runGameReview(params): Promise<GameReviewSummary>`

- [ ] **Step 1: Write failing integration test for `runGameReview`**

Create `src/core/review/__tests__/runGameReview.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../chess/pgnImport';
import type { EngineEvaluation } from '../../engine/types';
import { runGameReview } from '../runGameReview';

describe('runGameReview', () => {
  it('analyzes main line plies, uses eval cache hits, and computes GameReviewSummary', async () => {
    const tree = createTreeFromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    const getCached = vi.fn().mockResolvedValue(null);
    const setCached = vi.fn().mockResolvedValue(undefined);
    const progressCalls: number[] = [];

    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }): Promise<EngineEvaluation> => {
      return {
        fen,
        targetDepth: depth,
        currentDepth: depth,
        multiPv: 2,
        lines: [
          {
            multipv: 1,
            depth,
            scoreType: fen.includes('Q') && fen.includes('f7') ? 'mate' : 'cp',
            score: fen.includes('b') ? 30 : 25,
            winPct: 53,
            nodes: 1000,
            nps: 50000,
            uciMoves: ['e2e4'],
            sanMoves: ['e4'],
          },
          {
            multipv: 2,
            depth,
            scoreType: 'cp',
            score: 10,
            winPct: 51,
            nodes: 1000,
            nps: 50000,
            uciMoves: ['d2d4'],
            sanMoves: ['d4'],
          },
        ],
        bestMoveUci: 'e2e4',
        ponderUci: null,
        isComplete: true,
        timestamp: Date.now(),
      };
    });

    const summary = await runGameReview({
      tree,
      depth: 12,
      analyzer: { analyzePosition },
      cache: { get: getCached, set: setCached },
      onProgress: (done) => progressCalls.push(done),
    });

    expect(summary.moves).toHaveLength(7);
    expect(summary.white.accuracy).toBeGreaterThan(0);
    expect(summary.black.estimatedElo).toBeGreaterThanOrEqual(400);
    expect(progressCalls[progressCalls.length - 1]).toBe(8); // root + 7 plies
    expect(setCached).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/core/review/__tests__/runGameReview.test.ts`
Expected: FAIL because `runGameReview.ts` does not exist.

- [ ] **Step 3: Implement `src/core/review/runGameReview.ts`**

Create `src/core/review/runGameReview.ts`:
```ts
import { detectGameOpening } from '../chess/eco';
import type { VariationTree } from '../chess/types';
import { getMainLineIds } from '../chess/variationTree';
import type { EngineEvaluation } from '../engine/types';
import { computeMoveAccuracy, computeSideStats, detectGamePhase } from './accuracyAndElo';
import { classifyMove, detectPieceSacrifice } from './classifier';
import { generateCoachFeedback } from './coachFeedback';
import type { GameReviewSummary, MoveReview } from './types';
import { computeWinPctLoss, formatEvalDisplay } from './winProbability';

export interface ReviewAnalyzer {
  analyzePosition: (params: {
    fen: string;
    depth: number;
    multiPv: number;
    signal?: AbortSignal;
  }) => Promise<EngineEvaluation>;
}

export interface ReviewEvalCache {
  get: (fen: string, minDepth: number, minMultiPv: number) => Promise<EngineEvaluation | null>;
  set: (evaluation: EngineEvaluation) => Promise<void>;
}

export async function runGameReview(params: {
  tree: VariationTree;
  depth: number;
  analyzer: ReviewAnalyzer;
  cache?: ReviewEvalCache;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}): Promise<GameReviewSummary> {
  const { tree, depth, analyzer, cache, signal, onProgress } = params;
  const mainIds = getMainLineIds(tree);
  const nodes = mainIds.map((id) => tree.nodes[id]);
  const total = nodes.length;

  const evals: EngineEvaluation[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (signal?.aborted) {
      throw new Error('Game review cancelled');
    }
    const node = nodes[i];
    const reqMultiPv = 2;
    let ev = cache ? await cache.get(node.fen, depth, reqMultiPv) : null;
    if (!ev) {
      ev = await analyzer.analyzePosition({
        fen: node.fen,
        depth,
        multiPv: reqMultiPv,
        signal,
      });
      if (cache) {
        await cache.set(ev);
      }
    }
    evals.push(ev);
    onProgress?.(i + 1, total);
  }

  const opening = detectGameOpening(nodes);
  const reviews: MoveReview[] = [];

  for (let i = 1; i < nodes.length; i++) {
    const prevNode = nodes[i - 1];
    const node = nodes[i];
    const evalBefore = evals[i - 1];
    const evalAfter = evals[i];

    const bestLineBefore = evalBefore.lines[0];
    const secondLineBefore = evalBefore.lines[1] ?? null;
    const afterLine = evalAfter.lines[0];

    const bestWinPctWhiteBefore = bestLineBefore?.winPct ?? 50;
    const secondBestWinPctWhiteBefore = secondLineBefore ? secondLineBefore.winPct : null;
    const winPctWhiteAfter = afterLine?.winPct ?? 50;

    const bestScoreTypeBefore = bestLineBefore?.scoreType ?? 'cp';
    const bestScoreBefore = bestLineBefore?.score ?? 0;
    const afterScoreType = afterLine?.scoreType ?? 'cp';
    const afterScore = afterLine?.score ?? 0;

    const isBook = opening !== null && node.ply <= opening.lastBookPly;
    const isPieceSacrifice = !isBook && detectPieceSacrifice(prevNode.fen, node.uci, node.turn);

    const classification = classifyMove({
      isBook,
      playedUci: node.uci,
      bestUci: evalBefore.bestMoveUci ?? bestLineBefore?.uciMoves[0] ?? null,
      turn: node.turn,
      bestWinPctWhiteBefore,
      secondBestWinPctWhiteBefore,
      winPctWhiteAfter,
      bestScoreTypeBefore,
      afterScoreType,
      isPieceSacrifice,
    });

    const winPctLoss = computeWinPctLoss(bestWinPctWhiteBefore, winPctWhiteAfter, node.turn);
    const cpBeforeMover =
      bestScoreTypeBefore === 'mate'
        ? bestScoreBefore > 0
          ? 1200
          : -1200
        : bestScoreBefore;
    const cpAfterMover =
      afterScoreType === 'mate' ? (afterScore > 0 ? 1200 : -1200) : afterScore;
    const signedBefore = node.turn === 'w' ? cpBeforeMover : -cpBeforeMover;
    const signedAfter = node.turn === 'w' ? cpAfterMover : -cpAfterMover;
    const cpLoss = Math.max(0, signedBefore - signedAfter);

    const bestSan = bestLineBefore?.sanMoves[0] ?? null;
    const bestReplySan = afterLine?.sanMoves[0] ?? null;
    const evalAfterDisplay = formatEvalDisplay(afterScoreType, afterScore);

    reviews.push({
      nodeId: node.id,
      ply: node.ply,
      moveNumber: node.moveNumber,
      turn: node.turn,
      san: node.san,
      uci: node.uci,
      bestUci: evalBefore.bestMoveUci ?? bestLineBefore?.uciMoves[0] ?? null,
      bestSan,
      classification,
      winPctWhiteBefore,
      winPctWhiteAfter,
      winPctLoss,
      cpLoss,
      accuracy: isBook ? 100 : computeMoveAccuracy(winPctLoss),
      phase: detectGamePhase(node.fen, node.ply, isBook),
      coachText: generateCoachFeedback({
        classification,
        san: node.san,
        bestSan,
        bestReplySan,
        evalAfterDisplay,
        openingName: opening?.name ?? null,
        bestScoreTypeBefore,
        bestScoreBefore,
      }),
      evalAfterDisplay,
    });
  }

  const whiteHeaderElo = tree.headers.WhiteElo ? Number(tree.headers.WhiteElo) : undefined;
  const blackHeaderElo = tree.headers.BlackElo ? Number(tree.headers.BlackElo) : undefined;

  return {
    white: computeSideStats(reviews, 'w', blackHeaderElo),
    black: computeSideStats(reviews, 'b', whiteHeaderElo),
    opening: opening ? { eco: opening.eco, name: opening.name } : null,
    moves: reviews,
    analyzedDepth: depth,
    completedAt: Date.now(),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/core/review/__tests__/runGameReview.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/review/runGameReview.ts src/core/review/__tests__/runGameReview.test.ts
git commit -m "feat: add batch Game Review orchestrator with eval cache and progress reporting"
```

---

### Task 8: Persistence (`Dexie`), Web Audio Cues, Sample Games & Chess.com / Lichess Importers

**Files:**
- Create: `src/services/storage.ts`
- Create: `src/services/chessComApi.ts`
- Create: `src/services/lichessApi.ts`
- Create: `src/services/sound.ts`
- Create: `src/services/sampleGames.ts`
- Test: `src/services/__tests__/importers.test.ts`

**Interfaces:**
- Produces:
  - `SavedGameRecord`, `gameStorage`, `evalCacheAdapter`, `settingsStorage`
  - `ImportedGameSummary` (`{ id, white, black, whiteElo?, blackElo?, result, date, timeControl?, pgn, opening?, url? }`)
  - `fetchChessComArchives(username: string): Promise<string[]>`
  - `fetchChessComMonthGames(archiveUrl: string): Promise<ImportedGameSummary[]>`
  - `fetchLichessUserGames(username: string, max?: number): Promise<ImportedGameSummary[]>`
  - `playChessSound(kind: 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end', enabled: boolean): void`
  - `SAMPLE_GAMES`

- [ ] **Step 1: Write failing tests for Chess.com and Lichess importers**

Create `src/services/__tests__/importers.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { fetchChessComArchives, fetchChessComMonthGames } from '../chessComApi';
import { fetchLichessUserGames } from '../lichessApi';

describe('external game importers', () => {
  it('parses Chess.com archives and monthly games, and surfaces 404/429 errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/11'] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          games: [
            {
              url: 'https://www.chess.com/game/live/123',
              pgn: '[White "hikaru"]\n[Black "player2"]\n[Result "1-0"]\n\n1. e4 e5 1-0',
              time_control: '180',
              end_time: 1760000000,
              white: { username: 'hikaru', rating: 3100, result: 'win' },
              black: { username: 'player2', rating: 2900, result: 'checkmated' },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 404 });

    vi.stubGlobal('fetch', fetchMock);

    const archives = await fetchChessComArchives('hikaru');
    expect(archives).toHaveLength(1);

    const games = await fetchChessComMonthGames(archives[0]);
    expect(games).toHaveLength(1);
    expect(games[0].white).toBe('hikaru');
    expect(games[0].whiteElo).toBe('3100');

    await expect(fetchChessComArchives('nobody_here')).rejects.toThrow(/not found/i);
    vi.unstubAllGlobals();
  });

  it('parses Lichess NDJSON game stream', async () => {
    const ndjson = [
      JSON.stringify({
        id: 'abc123',
        speed: 'blitz',
        createdAt: 1760000000000,
        winner: 'white',
        opening: { name: 'Sicilian Defense' },
        players: {
          white: { user: { name: 'DrNykterstein' }, rating: 3200 },
          black: { user: { name: 'Opponent' }, rating: 3000 },
        },
        pgn: '[White "DrNykterstein"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 c5 1-0',
      }),
    ].join('\n');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => ndjson,
      })
    );

    const games = await fetchLichessUserGames('DrNykterstein', 10);
    expect(games).toHaveLength(1);
    expect(games[0].opening).toBe('Sicilian Defense');
    expect(games[0].result).toBe('1-0');
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/services/__tests__/importers.test.ts`
Expected: FAIL because `chessComApi.ts` and `lichessApi.ts` do not exist.

- [ ] **Step 3: Implement `storage.ts`, `chessComApi.ts`, `lichessApi.ts`, `sound.ts`, and `sampleGames.ts`**

Create `src/services/storage.ts`:
```ts
import Dexie, { type Table } from 'dexie';
import type { VariationTree } from '../core/chess/types';
import { DEFAULT_ENGINE_SETTINGS, type EngineEvaluation, type EngineSettings } from '../core/engine/types';
import type { ReviewEvalCache } from '../core/review/runGameReview';
import type { GameReviewSummary } from '../core/review/types';

export interface SavedGameRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  source: 'pgn' | 'fen' | 'chesscom' | 'lichess' | 'setup' | 'sample';
  white: string;
  black: string;
  result: string;
  opening: string;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  tree: VariationTree;
  reviewSummary?: GameReviewSummary;
}

interface EvalCacheRecord {
  key: string;
  fen: string;
  depth: number;
  multiPv: number;
  evaluation: EngineEvaluation;
  createdAt: number;
}

interface SettingsRecord {
  id: string;
  settings: EngineSettings;
}

class ChessAnalysisDatabase extends Dexie {
  games!: Table<SavedGameRecord, string>;
  evalCache!: Table<EvalCacheRecord, string>;
  settings!: Table<SettingsRecord, string>;

  constructor() {
    super('ChessAnalysisDB');
    this.version(1).stores({
      games: 'id, updatedAt, createdAt',
      evalCache: 'key, fen, createdAt',
      settings: 'id',
    });
  }
}

const db = new ChessAnalysisDatabase();
const MAX_EVAL_CACHE_ENTRIES = 5000;

function makeEvalKey(fen: string, depth: number, multiPv: number): string {
  return `${fen}::${depth}::${multiPv}`;
}

export const evalCacheAdapter: ReviewEvalCache = {
  async get(fen: string, minDepth: number, minMultiPv: number): Promise<EngineEvaluation | null> {
    try {
      const matches = await db.evalCache.where('fen').equals(fen).toArray();
      const valid = matches
        .filter((m) => m.depth >= minDepth && m.multiPv >= minMultiPv)
        .sort((a, b) => b.depth - a.depth);
      return valid[0]?.evaluation ?? null;
    } catch {
      return null;
    }
  },
  async set(evaluation: EngineEvaluation): Promise<void> {
    const record: EvalCacheRecord = {
      key: makeEvalKey(evaluation.fen, evaluation.targetDepth, evaluation.multiPv),
      fen: evaluation.fen,
      depth: evaluation.targetDepth,
      multiPv: evaluation.multiPv,
      evaluation,
      createdAt: Date.now(),
    };
    try {
      await db.evalCache.put(record);
      const count = await db.evalCache.count();
      if (count > MAX_EVAL_CACHE_ENTRIES) {
        const oldest = await db.evalCache
          .orderBy('createdAt')
          .limit(count - MAX_EVAL_CACHE_ENTRIES)
          .primaryKeys();
        await db.evalCache.bulkDelete(oldest as string[]);
      }
    } catch {
      // Graceful fallback if IndexedDB quota or private mode blocks writes
    }
  },
};

export const gameStorage = {
  async list(): Promise<SavedGameRecord[]> {
    try {
      return await db.games.orderBy('updatedAt').reverse().toArray();
    } catch {
      return [];
    }
  },
  async save(record: SavedGameRecord): Promise<void> {
    try {
      await db.games.put(record);
    } catch {
      // Ignore quota errors cleanly
    }
  },
  async remove(id: string): Promise<void> {
    try {
      await db.games.delete(id);
    } catch {
      // Ignore
    }
  },
};

export const settingsStorage = {
  async load(): Promise<EngineSettings> {
    try {
      const row = await db.settings.get('user-settings');
      return row ? { ...DEFAULT_ENGINE_SETTINGS, ...row.settings } : DEFAULT_ENGINE_SETTINGS;
    } catch {
      return DEFAULT_ENGINE_SETTINGS;
    }
  },
  async save(settings: EngineSettings): Promise<void> {
    try {
      await db.settings.put({ id: 'user-settings', settings });
    } catch {
      // Ignore
    }
  },
};
```

Create `src/services/chessComApi.ts`:
```ts
export interface ImportedGameSummary {
  id: string;
  source: 'chesscom' | 'lichess';
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  date: string;
  timeControl?: string;
  opening?: string;
  pgn: string;
  url?: string;
}

function handleApiStatus(status: number, platform: string, username?: string): never {
  if (status === 404) {
    throw new Error(`${platform} user "${username ?? ''}" not found.`);
  }
  if (status === 429) {
    throw new Error(`${platform} rate limit reached. Please wait a moment and try again.`);
  }
  throw new Error(`${platform} request failed with HTTP ${status}.`);
}

export async function fetchChessComArchives(username: string): Promise<string[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) throw new Error('Please enter a Chess.com username.');
  const res = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`);
  if (!res.ok) handleApiStatus(res.status, 'Chess.com', clean);
  const data = (await res.json()) as { archives?: string[] };
  return (data.archives ?? []).slice().reverse();
}

export async function fetchChessComMonthGames(archiveUrl: string): Promise<ImportedGameSummary[]> {
  const res = await fetch(archiveUrl);
  if (!res.ok) handleApiStatus(res.status, 'Chess.com');
  const data = (await res.json()) as {
    games?: Array<{
      url?: string;
      pgn?: string;
      time_control?: string;
      end_time?: number;
      white?: { username?: string; rating?: number; result?: string };
      black?: { username?: string; rating?: number; result?: string };
    }>;
  };

  return (data.games ?? [])
    .filter((g) => Boolean(g.pgn))
    .reverse()
    .map((g, idx) => {
      const resultMatch = g.pgn?.match(/\[Result "([^"]+)"\]/);
      const dateStr = g.end_time ? new Date(g.end_time * 1000).toISOString().slice(0, 10) : '';
      return {
        id: g.url ?? `cc_${idx}`,
        source: 'chesscom' as const,
        white: g.white?.username ?? 'White',
        black: g.black?.username ?? 'Black',
        whiteElo: g.white?.rating ? String(g.white.rating) : undefined,
        blackElo: g.black?.rating ? String(g.black.rating) : undefined,
        result: resultMatch?.[1] ?? '*',
        date: dateStr,
        timeControl: g.time_control,
        pgn: g.pgn!,
        url: g.url,
      };
    });
}
```

Create `src/services/lichessApi.ts`:
```ts
import type { ImportedGameSummary } from './chessComApi';

interface LichessNdjsonGame {
  id: string;
  speed?: string;
  createdAt?: number;
  winner?: 'white' | 'black';
  status?: string;
  opening?: { eco?: string; name?: string };
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
  pgn?: string;
}

export async function fetchLichessUserGames(
  username: string,
  max: number = 25
): Promise<ImportedGameSummary[]> {
  const clean = username.trim();
  if (!clean) throw new Error('Please enter a Lichess username.');

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(clean)}?max=${max}&pgnInJson=true&opening=true`;
  const res = await fetch(url, {
    headers: { Accept: 'application/x-ndjson' },
  });

  if (res.status === 404) throw new Error(`Lichess user "${clean}" not found.`);
  if (res.status === 429) throw new Error('Lichess rate limit reached. Wait a moment and retry.');
  if (!res.ok) throw new Error(`Lichess request failed with HTTP ${res.status}.`);

  const text = await res.text();
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const games: ImportedGameSummary[] = [];

  for (const line of lines) {
    const g = JSON.parse(line) as LichessNdjsonGame;
    if (!g.pgn) continue;
    const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
    games.push({
      id: g.id,
      source: 'lichess',
      white: g.players?.white?.user?.name ?? 'White',
      black: g.players?.black?.user?.name ?? 'Black',
      whiteElo: g.players?.white?.rating ? String(g.players.white.rating) : undefined,
      blackElo: g.players?.black?.rating ? String(g.players.black.rating) : undefined,
      result,
      date: g.createdAt ? new Date(g.createdAt).toISOString().slice(0, 10) : '',
      timeControl: g.speed,
      opening: g.opening?.name,
      pgn: g.pgn,
      url: `https://lichess.org/${g.id}`,
    });
  }
  return games;
}
```

Create `src/services/sound.ts`:
```ts
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function playChessSound(
  kind: 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    const freqMap: Record<typeof kind, [number, number]> = {
      move: [260, 170],
      capture: [340, 120],
      check: [620, 440],
      castle: [290, 210],
      promote: [520, 780],
      end: [440, 330],
    };
    const [startFreq, endFreq] = freqMap[kind];
    osc.type = kind === 'check' || kind === 'promote' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.08);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.start(now);
    osc.stop(now + 0.1);
  } catch {
    // Ignore audio context autoplay blocks
  }
}
```

Create `src/services/sampleGames.ts`:
```ts
export interface SampleGame {
  id: string;
  title: string;
  subtitle: string;
  pgn: string;
}

export const SAMPLE_GAMES: SampleGame[] = [
  {
    id: 'opera-game',
    title: 'Morphy vs Duke of Brunswick & Count Isouard (1858)',
    subtitle: 'The Opera Game — Classic Development & Sacrifice',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'kasparov-topalov',
    title: 'Kasparov vs Topalov (Wijk aan Zee 1999)',
    subtitle: "Kasparov's Immortal — Rook Sacrifices & King Hunt",
    pgn: `[Event "Hoogovens"]
[Site "Wijk aan Zee NED"]
[Date "1999.01.20"]
[White "Garry Kasparov"]
[Black "Veselin Topalov"]
[WhiteElo "2812"]
[BlackElo "2700"]
[Result "1-0"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0`,
  },
];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/services/__tests__/importers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/
git commit -m "feat: add IndexedDB storage, Chess.com/Lichess importers, Web Audio cues, and sample games"
```

---

### Task 9: Central Zustand Analysis Store

**Files:**
- Create: `src/state/useAnalysisStore.ts`
- Test: `src/state/__tests__/useAnalysisStore.test.ts`

**Interfaces:**
- Produces:
  - `AnalysisMode = 'review' | 'analysis' | 'play'`
  - `useAnalysisStore` hook + `createAnalysisStore` factory (injectable `EngineClient` for clean tests)

- [ ] **Step 1: Write failing store integration test**

Create `src/state/__tests__/useAnalysisStore.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { createTreeFromPgn } from '../../core/chess/pgnImport';
import { createAnalysisStore } from '../useAnalysisStore';

describe('useAnalysisStore', () => {
  it('loads a PGN, navigates moves, branches a variation, and plays bot moves', async () => {
    const analyzePosition = vi.fn(async ({ fen, depth }: { fen: string; depth: number }) => ({
      fen,
      targetDepth: depth,
      currentDepth: depth,
      multiPv: 5,
      lines: [
        {
          multipv: 1,
          depth,
          scoreType: 'cp' as const,
          score: 30,
          winPct: 53,
          nodes: 500,
          nps: 10000,
          uciMoves: ['e2e4'],
          sanMoves: ['e4'],
        },
      ],
      bestMoveUci: 'e2e4',
      ponderUci: null,
      isComplete: true,
      timestamp: Date.now(),
    }));

    const store = createAnalysisStore({
      engine: {
        init: vi.fn().mockResolvedValue('single-thread'),
        getThreadMode: vi.fn().mockReturnValue('single-thread'),
        configure: vi.fn().mockResolvedValue(undefined),
        analyzePosition,
        findBotMove: vi.fn().mockResolvedValue('c7c5'),
        stopCurrent: vi.fn().mockResolvedValue(undefined),
        dispose: vi.fn(),
      } as never,
    });

    const tree = createTreeFromPgn('1. e4 e5 2. Nf3');
    store.getState().loadTree(tree, 'pgn');
    expect(store.getState().currentNodeId).toBe(tree.rootId);

    store.getState().stepMove(1);
    const afterE4Id = store.getState().currentNodeId;
    expect(store.getState().tree.nodes[afterE4Id].san).toBe('e4');

    // Play sideline 1...c5
    const moved = store.getState().playBoardMove('c7', 'c5');
    expect(moved).toBe(true);
    const c5Node = store.getState().tree.nodes[store.getState().currentNodeId];
    expect(c5Node.san).toBe('c5');
    expect(c5Node.parentId).toBe(afterE4Id);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/__tests__/useAnalysisStore.test.ts`
Expected: FAIL because `useAnalysisStore.ts` does not exist.

- [ ] **Step 3: Implement `src/state/useAnalysisStore.ts`**

Create `src/state/useAnalysisStore.ts`:
```ts
import { Chess } from 'chess.js';
import { create } from 'zustand';
import { createTreeFromPgn } from '../core/chess/pgnImport';
import type { VariationTree } from '../core/chess/types';
import {
  appendOrFocusMove,
  deleteVariation,
  getMainLineIds,
  promoteVariation,
} from '../core/chess/variationTree';
import { EngineClient } from '../core/engine/engineClient';
import {
  DEFAULT_ENGINE_SETTINGS,
  type EngineEvaluation,
  type EngineSettings,
  type EngineStatus,
  type EngineThreadMode,
} from '../core/engine/types';
import { runGameReview } from '../core/review/runGameReview';
import type { GameReviewSummary } from '../core/review/types';
import { SAMPLE_GAMES } from '../services/sampleGames';
import { playChessSound } from '../services/sound';
import {
  evalCacheAdapter,
  gameStorage,
  settingsStorage,
  type SavedGameRecord,
} from '../services/storage';

export type AnalysisMode = 'review' | 'analysis' | 'play';

export interface RetryState {
  active: boolean;
  targetNodeId: string | null;
  status: 'prompt' | 'wrong' | 'solved';
  message: string;
}

export interface AnalysisStoreState {
  gameId: string;
  source: SavedGameRecord['source'];
  tree: VariationTree;
  currentNodeId: string;
  mode: AnalysisMode;
  boardOrientation: 'white' | 'black';
  engineEnabled: boolean;
  engineStatus: EngineStatus;
  threadMode: EngineThreadMode;
  engineSettings: EngineSettings;
  liveEval: EngineEvaluation | null;
  threatEval: EngineEvaluation | null;
  hoveredPvFirstUci: string | null;
  showBestPreview: boolean;
  reviewSummary: GameReviewSummary | null;
  reviewProgress: { running: boolean; completed: number; total: number };
  retryState: RetryState;
  botState: { active: boolean; humanSide: 'w' | 'b'; elo: number; thinking: boolean };
  autoPlaying: boolean;
  savedGames: SavedGameRecord[];
  lastError: string | null;

  initializeApp: () => Promise<void>;
  loadTree: (
    tree: VariationTree,
    source: SavedGameRecord['source'],
    existingReview?: GameReviewSummary,
    existingId?: string
  ) => void;
  setMode: (mode: AnalysisMode) => void;
  flipBoard: () => void;
  goToNode: (nodeId: string) => void;
  stepMove: (delta: -1 | 1) => void;
  jumpStart: () => void;
  jumpEnd: () => void;
  cycleVariation: (delta: -1 | 1) => void;
  playBoardMove: (from: string, to: string, promotion?: string) => boolean;
  playPvLineMoves: (uciMoves: string[]) => void;
  promoteNodeVariation: (nodeId: string) => void;
  deleteNodeVariation: (nodeId: string) => void;
  toggleEngine: () => void;
  updateEngineSettings: (patch: Partial<EngineSettings>) => Promise<void>;
  setHoveredPvFirstUci: (uci: string | null) => void;
  setShowBestPreview: (show: boolean) => void;
  runReview: () => Promise<void>;
  cancelReview: () => void;
  startRetryMistake: (nodeId: string) => void;
  clearRetry: () => void;
  startBotGame: (humanSide: 'w' | 'b', elo: number) => Promise<void>;
  stopBotGame: () => void;
  toggleAutoPlay: () => void;
  refreshSavedGames: () => Promise<void>;
  loadSavedGame: (record: SavedGameRecord) => void;
  deleteSavedGame: (id: string) => Promise<void>;
  clearError: () => void;
}

export function createAnalysisStore(deps?: { engine?: EngineClient }) {
  const engine = deps?.engine ?? new EngineClient();
  let liveAbort: AbortController | null = null;
  let reviewAbort: AbortController | null = null;
  let botAbort: AbortController | null = null;
  let lastProgressDispatch = 0;

  const initialTree = createTreeFromPgn(SAMPLE_GAMES[0].pgn);

  const store = create<AnalysisStoreState>((set, get) => {
    const triggerLiveAnalysis = async () => {
      const state = get();
      if (!state.engineEnabled || state.reviewProgress.running || state.botState.active) {
        return;
      }

      liveAbort?.abort();
      liveAbort = new AbortController();
      const signal = liveAbort.signal;

      const node = state.tree.nodes[state.currentNodeId];
      if (!node) return;

      const cached = await evalCacheAdapter.get(
        node.fen,
        state.engineSettings.depth,
        state.engineSettings.multiPv
      );
      if (signal.aborted) return;

      if (cached) {
        set({ liveEval: cached, engineStatus: 'ready', threatEval: null });
      } else {
        set({ engineStatus: 'analyzing', threatEval: null });
        try {
          const finalEval = await engine.analyzePosition({
            fen: node.fen,
            depth: state.engineSettings.depth,
            multiPv: state.engineSettings.multiPv,
            signal,
            onProgress: (partial) => {
              if (signal.aborted) return;
              const now = Date.now();
              if (now - lastProgressDispatch > 70) {
                lastProgressDispatch = now;
                set({ liveEval: partial });
              }
            },
          });
          if (signal.aborted) return;
          set({ liveEval: finalEval, engineStatus: 'ready' });
          void evalCacheAdapter.set(finalEval);
        } catch (err) {
          if (!signal.aborted) {
            set({
              engineStatus: 'error',
              lastError: err instanceof Error ? err.message : 'Engine analysis failed',
            });
          }
          return;
        }
      }

      // Optional opponent threat analysis in Analysis mode
      if (get().engineSettings.showThreat && get().mode === 'analysis' && !signal.aborted) {
        const parts = node.fen.split(' ');
        const oppTurn = parts[1] === 'w' ? 'b' : 'w';
        const threatFen = `${parts[0]} ${oppTurn} ${parts[2]} - 0 ${parts[5] ?? '1'}`;
        try {
          const threatChess = new Chess(threatFen);
          if (!threatChess.isGameOver()) {
            const threat = await engine.analyzePosition({
              fen: threatFen,
              depth: Math.min(12, state.engineSettings.depth),
              multiPv: 1,
              signal,
            });
            if (!signal.aborted) set({ threatEval: threat });
          }
        } catch {
          // Threat FEN may be illegal if opponent king is in check; silently skip
        }
      }
    };

    const persistCurrentGame = async () => {
      const s = get();
      const record: SavedGameRecord = {
        id: s.gameId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        source: s.source,
        white: s.tree.headers.White ?? 'White',
        black: s.tree.headers.Black ?? 'Black',
        result: s.tree.headers.Result ?? '*',
        opening: s.reviewSummary?.opening?.name ?? s.tree.headers.Opening ?? '',
        whiteAccuracy: s.reviewSummary?.white.accuracy,
        blackAccuracy: s.reviewSummary?.black.accuracy,
        tree: s.tree,
        reviewSummary: s.reviewSummary ?? undefined,
      };
      await gameStorage.save(record);
      const games = await gameStorage.list();
      set({ savedGames: games });
    };

    const maybePlayBotMove = async () => {
      const s = get();
      if (!s.botState.active) return;
      const node = s.tree.nodes[s.currentNodeId];
      if (!node) return;
      const chess = new Chess(node.fen);
      if (chess.isGameOver()) {
        set((st) => ({ botState: { ...st.botState, active: false, thinking: false } }));
        playChessSound('end', s.engineSettings.soundEnabled);
        return;
      }
      if (chess.turn() === s.botState.humanSide) return;

      botAbort?.abort();
      botAbort = new AbortController();
      set((st) => ({ botState: { ...st.botState, thinking: true } }));

      try {
        const uci = await engine.findBotMove({
          fen: node.fen,
          elo: s.botState.elo,
          signal: botAbort.signal,
        });
        if (!uci || botAbort.signal.aborted) return;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promo = uci.length > 4 ? uci[4] : undefined;
        const res = appendOrFocusMove(get().tree, get().currentNodeId, {
          from,
          to,
          promotion: promo,
        });
        if (res) {
          set((st) => ({
            tree: res.tree,
            currentNodeId: res.nodeId,
            botState: { ...st.botState, thinking: false },
          }));
          playChessSound('move', get().engineSettings.soundEnabled);
        }
      } catch {
        set((st) => ({ botState: { ...st.botState, thinking: false } }));
      }
    };

    return {
      gameId: `game_${SAMPLE_GAMES[0].id}`,
      source: 'sample',
      tree: initialTree,
      currentNodeId: initialTree.rootId,
      mode: 'analysis',
      boardOrientation: 'white',
      engineEnabled: true,
      engineStatus: 'initializing',
      threadMode: 'single-thread',
      engineSettings: DEFAULT_ENGINE_SETTINGS,
      liveEval: null,
      threatEval: null,
      hoveredPvFirstUci: null,
      showBestPreview: false,
      reviewSummary: null,
      reviewProgress: { running: false, completed: 0, total: 0 },
      retryState: { active: false, targetNodeId: null, status: 'prompt', message: '' },
      botState: { active: false, humanSide: 'w', elo: 1500, thinking: false },
      autoPlaying: false,
      savedGames: [],
      lastError: null,

      async initializeApp() {
        const [savedSettings, games] = await Promise.all([
          settingsStorage.load(),
          gameStorage.list(),
        ]);
        set({ engineSettings: savedSettings, savedGames: games });
        try {
          const mode = await engine.init();
          await engine.configure({
            threads: savedSettings.threads,
            hashMb: savedSettings.hashMb,
            multiPv: savedSettings.multiPv,
          });
          set({ threadMode: mode, engineStatus: 'ready' });
          void triggerLiveAnalysis();
        } catch (err) {
          set({
            engineStatus: 'error',
            lastError: err instanceof Error ? err.message : 'Failed to initialize Stockfish',
          });
        }
      },

      loadTree(tree, source, existingReview, existingId) {
        liveAbort?.abort();
        reviewAbort?.abort();
        botAbort?.abort();
        set({
          gameId: existingId ?? `game_${Date.now().toString(36)}`,
          source,
          tree,
          currentNodeId: tree.rootId,
          reviewSummary: existingReview ?? null,
          reviewProgress: { running: false, completed: 0, total: 0 },
          liveEval: null,
          threatEval: null,
          showBestPreview: false,
          autoPlaying: false,
          retryState: { active: false, targetNodeId: null, status: 'prompt', message: '' },
          botState: { active: false, humanSide: 'w', elo: 1500, thinking: false },
        });
        void persistCurrentGame();
        void triggerLiveAnalysis();
      },

      setMode(mode) {
        set({ mode, showBestPreview: false, autoPlaying: false });
        if (mode !== 'play') {
          botAbort?.abort();
          set((s) => ({ botState: { ...s.botState, active: false, thinking: false } }));
          void triggerLiveAnalysis();
        }
      },

      flipBoard() {
        set((s) => ({
          boardOrientation: s.boardOrientation === 'white' ? 'black' : 'white',
        }));
      },

      goToNode(nodeId) {
        if (!get().tree.nodes[nodeId]) return;
        set({
          currentNodeId: nodeId,
          showBestPreview: false,
          hoveredPvFirstUci: null,
          retryState: { active: false, targetNodeId: null, status: 'prompt', message: '' },
        });
        void triggerLiveAnalysis();
      },

      stepMove(delta) {
        const s = get();
        const node = s.tree.nodes[s.currentNodeId];
        if (!node) return;
        const targetId = delta < 0 ? node.parentId : node.childrenIds[0];
        if (!targetId) {
          if (delta > 0 && s.autoPlaying) set({ autoPlaying: false });
          return;
        }
        const target = s.tree.nodes[targetId];
        if (delta > 0 && target) {
          if (target.san.includes('+') || target.san.includes('#')) {
            playChessSound('check', s.engineSettings.soundEnabled);
          } else if (target.san.includes('O-O')) {
            playChessSound('castle', s.engineSettings.soundEnabled);
          } else if (target.san.includes('x')) {
            playChessSound('capture', s.engineSettings.soundEnabled);
          } else {
            playChessSound('move', s.engineSettings.soundEnabled);
          }
        }
        get().goToNode(targetId);
      },

      jumpStart() {
        get().goToNode(get().tree.rootId);
      },

      jumpEnd() {
        const ids = getMainLineIds(get().tree);
        const last = ids[ids.length - 1];
        if (last) get().goToNode(last);
      },

      cycleVariation(delta) {
        const s = get();
        const curr = s.tree.nodes[s.currentNodeId];
        if (!curr || !curr.parentId) return;
        const parent = s.tree.nodes[curr.parentId];
        if (!parent || parent.childrenIds.length < 2) return;
        const idx = parent.childrenIds.indexOf(curr.id);
        const nextIdx = (idx + delta + parent.childrenIds.length) % parent.childrenIds.length;
        get().goToNode(parent.childrenIds[nextIdx]);
      },

      playBoardMove(from, to, promotion) {
        const s = get();
        if (s.botState.active) {
          const currNode = s.tree.nodes[s.currentNodeId];
          const turn = currNode?.fen.split(' ')[1] === 'b' ? 'b' : 'w';
          if (turn !== s.botState.humanSide) return false;
        }

        const res = appendOrFocusMove(s.tree, s.currentNodeId, { from, to, promotion });
        if (!res) return false;

        const playedNode = res.tree.nodes[res.nodeId];
        if (playedNode.san.includes('+') || playedNode.san.includes('#')) {
          playChessSound('check', s.engineSettings.soundEnabled);
        } else if (playedNode.san.includes('=')) {
          playChessSound('promote', s.engineSettings.soundEnabled);
        } else if (playedNode.san.includes('O-O')) {
          playChessSound('castle', s.engineSettings.soundEnabled);
        } else if (playedNode.san.includes('x')) {
          playChessSound('capture', s.engineSettings.soundEnabled);
        } else {
          playChessSound('move', s.engineSettings.soundEnabled);
        }

        // Handle Retry Mistake verification
        if (s.retryState.active && s.retryState.targetNodeId) {
          const targetReview = s.reviewSummary?.moves.find(
            (m) => m.nodeId === s.retryState.targetNodeId
          );
          if (targetReview && playedNode.uci === targetReview.bestUci) {
            set({
              tree: res.tree,
              currentNodeId: res.nodeId,
              retryState: {
                active: true,
                targetNodeId: s.retryState.targetNodeId,
                status: 'solved',
                message: `Great find! ${playedNode.san} is the engine's best move.`,
              },
            });
            void triggerLiveAnalysis();
            return true;
          } else {
            set({
              retryState: {
                ...s.retryState,
                status: 'wrong',
                message: `${playedNode.san} isn't the best move here — try another idea!`,
              },
            });
            return false;
          }
        }

        set({
          tree: res.tree,
          currentNodeId: res.nodeId,
          showBestPreview: false,
        });

        if (s.botState.active) {
          void maybePlayBotMove();
        } else {
          void triggerLiveAnalysis();
        }
        return true;
      },

      playPvLineMoves(uciMoves) {
        let s = get();
        let tree = s.tree;
        let nodeId = s.currentNodeId;
        for (const uci of uciMoves.slice(0, 6)) {
          const from = uci.slice(0, 2);
          const to = uci.slice(2, 4);
          const promo = uci.length > 4 ? uci[4] : undefined;
          const res = appendOrFocusMove(tree, nodeId, { from, to, promotion: promo });
          if (!res) break;
          tree = res.tree;
          nodeId = res.nodeId;
        }
        set({ tree, currentNodeId: nodeId, hoveredPvFirstUci: null });
        void triggerLiveAnalysis();
      },

      promoteNodeVariation(nodeId) {
        set((s) => ({ tree: promoteVariation(s.tree, nodeId) }));
        void persistCurrentGame();
      },

      deleteNodeVariation(nodeId) {
        const s = get();
        const { tree, fallbackNodeId } = deleteVariation(s.tree, nodeId);
        set({ tree, currentNodeId: fallbackNodeId });
        void persistCurrentGame();
        void triggerLiveAnalysis();
      },

      toggleEngine() {
        const next = !get().engineEnabled;
        if (!next) {
          liveAbort?.abort();
          set({ engineEnabled: false, engineStatus: 'ready' });
        } else {
          set({ engineEnabled: true });
          void triggerLiveAnalysis();
        }
      },

      async updateEngineSettings(patch) {
        const next = { ...get().engineSettings, ...patch };
        set({ engineSettings: next });
        await settingsStorage.save(next);
        await engine.configure({
          threads: next.threads,
          hashMb: next.hashMb,
          multiPv: next.multiPv,
        });
        void triggerLiveAnalysis();
      },

      setHoveredPvFirstUci(uci) {
        set({ hoveredPvFirstUci: uci });
      },

      setShowBestPreview(show) {
        set({ showBestPreview: show });
      },

      async runReview() {
        const s = get();
        if (s.reviewProgress.running) return;
        liveAbort?.abort();
        reviewAbort?.abort();
        reviewAbort = new AbortController();

        const mainIds = getMainLineIds(s.tree);
        set({
          mode: 'review',
          reviewProgress: { running: true, completed: 0, total: mainIds.length },
          lastError: null,
        });

        try {
          const summary = await runGameReview({
            tree: s.tree,
            depth: s.engineSettings.reviewDepth,
            analyzer: engine,
            cache: evalCacheAdapter,
            signal: reviewAbort.signal,
            onProgress: (completed, total) => {
              set({ reviewProgress: { running: true, completed, total } });
            },
          });

          // Annotate nodes with classifications & win%
          const nextNodes = { ...get().tree.nodes };
          for (const rev of summary.moves) {
            if (nextNodes[rev.nodeId]) {
              nextNodes[rev.nodeId] = {
                ...nextNodes[rev.nodeId],
                classification: rev.classification,
                winPctAfter: rev.winPctWhiteAfter,
                winPctLoss: rev.winPctLoss,
              };
            }
          }

          set((st) => ({
            tree: { ...st.tree, nodes: nextNodes },
            reviewSummary: summary,
            reviewProgress: { running: false, completed: mainIds.length, total: mainIds.length },
          }));
          await persistCurrentGame();
          void triggerLiveAnalysis();
        } catch (err) {
          set({
            reviewProgress: { running: false, completed: 0, total: 0 },
            lastError:
              err instanceof Error && err.message !== 'Game review cancelled'
                ? err.message
                : null,
          });
        }
      },

      cancelReview() {
        reviewAbort?.abort();
        set({ reviewProgress: { running: false, completed: 0, total: 0 } });
      },

      startRetryMistake(nodeId) {
        const node = get().tree.nodes[nodeId];
        if (!node || !node.parentId) return;
        set({
          currentNodeId: node.parentId,
          showBestPreview: false,
          retryState: {
            active: true,
            targetNodeId: nodeId,
            status: 'prompt',
            message: `Find a stronger move instead of ${node.san}.`,
          },
        });
      },

      clearRetry() {
        set({ retryState: { active: false, targetNodeId: null, status: 'prompt', message: '' } });
      },

      async startBotGame(humanSide, elo) {
        liveAbort?.abort();
        botAbort?.abort();
        set({
          mode: 'play',
          boardOrientation: humanSide === 'w' ? 'white' : 'black',
          botState: { active: true, humanSide, elo, thinking: false },
        });
        await maybePlayBotMove();
      },

      stopBotGame() {
        botAbort?.abort();
        set((s) => ({ botState: { ...s.botState, active: false, thinking: false } }));
      },

      toggleAutoPlay() {
        set((s) => ({ autoPlaying: !s.autoPlaying }));
      },

      async refreshSavedGames() {
        const games = await gameStorage.list();
        set({ savedGames: games });
      },

      loadSavedGame(record) {
        get().loadTree(record.tree, record.source, record.reviewSummary, record.id);
      },

      async deleteSavedGame(id) {
        await gameStorage.remove(id);
        const games = await gameStorage.list();
        set({ savedGames: games });
      },

      clearError() {
        set({ lastError: null });
      },
    };
  });

  return store;
}

export const useAnalysisStore = createAnalysisStore();
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/__tests__/useAnalysisStore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/state/
git commit -m "feat: add Zustand analysis store coordinating tree, Stockfish, review, retry, and bot play"
```

---

### Task 10: Interactive Board, Eval Bar, Move Badges, Top-5 Arrows & Transport Controls

**Files:**
- Create: `src/ui/board/boardThemes.ts`
- Create: `src/ui/board/EvalBar.tsx`
- Create: `src/ui/board/MoveBadgeOverlay.tsx`
- Create: `src/ui/board/TransportControls.tsx`
- Create: `src/ui/board/AnalysisBoard.tsx`
- Create: `src/ui/board/useKeyboardShortcuts.ts`
- Test: `src/ui/board/__tests__/EvalBar.test.tsx`

**Interfaces:**
- Consumes: `useAnalysisStore`, `react-chessboard` v5 `Chessboard` + `ChessboardOptions`
- Produces: Board workspace components with move classification badge overlay, ranked MultiPV 1–5 arrows, threat arrow, promotion picker, and keyboard navigation.

- [ ] **Step 1: Write failing test for `EvalBar` rendering and orientation flipping**

Create `src/ui/board/__tests__/EvalBar.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EvalBar } from '../EvalBar';

describe('EvalBar', () => {
  it('displays formatted centipawn and mate labels', () => {
    const { rerender } = render(<EvalBar winPct={68} scoreLabel="+1.6" orientation="white" />);
    expect(screen.getByText('+1.6')).toBeInTheDocument();

    rerender(<EvalBar winPct={99} scoreLabel="M3" orientation="black" />);
    expect(screen.getByText('M3')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/board/__tests__/EvalBar.test.tsx`
Expected: FAIL because `EvalBar.tsx` does not exist.

- [ ] **Step 3: Implement board themes, `EvalBar`, `MoveBadgeOverlay`, `TransportControls`, `AnalysisBoard`, and `useKeyboardShortcuts`**

Create `src/ui/board/boardThemes.ts`:
```ts
import type { BoardThemeId } from '../../core/engine/types';

export const BOARD_THEMES: Record<
  BoardThemeId,
  { name: string; light: string; dark: string }
> = {
  slate: { name: 'Studio Slate', light: '#CBD5E1', dark: '#475569' },
  green: { name: 'Tournament Green', light: '#EEEED2', dark: '#769656' },
  walnut: { name: 'Classic Walnut', light: '#F0D9B5', dark: '#B58863' },
  midnight: { name: 'Midnight Blue', light: '#DEE3E6', dark: '#54738E' },
};
```

Create `src/ui/board/EvalBar.tsx`:
```tsx
interface EvalBarProps {
  winPct: number; // White Win% 0..100
  scoreLabel: string;
  orientation: 'white' | 'black';
}

export function EvalBar({ winPct, scoreLabel, orientation }: EvalBarProps) {
  const clamped = Math.max(3, Math.min(97, winPct));
  const whiteFavored = winPct >= 50;

  return (
    <div
      className="relative w-7 sm:w-8 h-full min-h-[280px] rounded-md overflow-hidden border border-slate-700/80 bg-[#1B1E26] flex flex-col select-none shrink-0"
      aria-label={`Evaluation ${scoreLabel}`}
    >
      {orientation === 'white' ? (
        <>
          <div
            className="w-full bg-[#1C1F26] transition-[height] duration-300 ease-out"
            style={{ height: `${100 - clamped}%` }}
          />
          <div
            className="w-full bg-slate-100 transition-[height] duration-300 ease-out"
            style={{ height: `${clamped}%` }}
          />
        </>
      ) : (
        <>
          <div
            className="w-full bg-slate-100 transition-[height] duration-300 ease-out"
            style={{ height: `${clamped}%` }}
          />
          <div
            className="w-full bg-[#1C1F26] transition-[height] duration-300 ease-out"
            style={{ height: `${100 - clamped}%` }}
          />
        </>
      )}

      <span
        className={`absolute left-0 right-0 text-center text-[10px] font-bold tabular-nums px-0.5 ${
          whiteFavored
            ? orientation === 'white'
              ? 'bottom-1.5 text-slate-900'
              : 'top-1.5 text-slate-900'
            : orientation === 'white'
              ? 'top-1.5 text-slate-100'
              : 'bottom-1.5 text-slate-100'
        }`}
      >
        {scoreLabel}
      </span>
    </div>
  );
}
```

Create `src/ui/board/MoveBadgeOverlay.tsx`:
```tsx
import type { MoveClassification } from '../../core/chess/types';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';

export function MoveBadgeOverlay({ classification }: { classification: MoveClassification }) {
  const meta = CLASSIFICATION_META[classification];
  return (
    <span
      title={meta.label}
      className={`absolute -top-1 -right-1 z-20 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold text-white shadow-md ring-2 ring-[#0F1115] pointer-events-none ${meta.bg}`}
    >
      {meta.symbol}
    </span>
  );
}
```

Create `src/ui/board/TransportControls.tsx`:
```tsx
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Play,
  Repeat,
} from 'lucide-react';
import { useState } from 'react';
import { exportTreeToPgn } from '../../core/chess/variationTree';
import { useAnalysisStore } from '../../state/useAnalysisStore';

export function TransportControls() {
  const jumpStart = useAnalysisStore((s) => s.jumpStart);
  const jumpEnd = useAnalysisStore((s) => s.jumpEnd);
  const stepMove = useAnalysisStore((s) => s.stepMove);
  const flipBoard = useAnalysisStore((s) => s.flipBoard);
  const autoPlaying = useAnalysisStore((s) => s.autoPlaying);
  const toggleAutoPlay = useAnalysisStore((s) => s.toggleAutoPlay);
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const [copied, setCopied] = useState<'fen' | 'pgn' | null>(null);

  const copyText = async (type: 'fen' | 'pgn') => {
    const text =
      type === 'fen' ? tree.nodes[currentNodeId]?.fen ?? '' : exportTreeToPgn(tree);
    await navigator.clipboard?.writeText(text);
    setCopied(type);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="flex items-center justify-between gap-2 px-2 py-2 bg-[#171A21] border border-slate-800 rounded-lg">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={jumpStart}
          title="First move (↑)"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronFirst className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => stepMove(-1)}
          title="Previous move (←)"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={toggleAutoPlay}
          title="Play / Pause (Space)"
          className="p-2 rounded-md bg-slate-800 hover:bg-slate-700 text-emerald-400 transition-colors"
        >
          {autoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => stepMove(1)}
          title="Next move (→)"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={jumpEnd}
          title="Last move (↓)"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <ChevronLast className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={flipBoard}
          title="Flip board (F)"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-300 transition-colors"
        >
          <Repeat className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void copyText('fen')}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied === 'fen' ? 'FEN Copied' : 'FEN'}
        </button>
        <button
          type="button"
          onClick={() => void copyText('pgn')}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied === 'pgn' ? 'PGN Copied' : 'PGN'}
        </button>
      </div>
    </div>
  );
}
```

Create `src/ui/board/useKeyboardShortcuts.ts`:
```ts
import { useEffect } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';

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
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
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
```

Create `src/ui/board/AnalysisBoard.tsx`:
```tsx
import { Chess } from 'chess.js';
import { useMemo, useState } from 'react';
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

  const currentNode = tree.nodes[currentNodeId] ?? tree.nodes[tree.rootId];
  const fen = currentNode.fen;
  const theme = BOARD_THEMES[engineSettings.boardTheme];
  const material = useMemo(() => computeMaterialSummary(fen), [fen]);

  const topLine = liveEval?.lines[0];
  const winPct =
    currentNode.winPctAfter !== undefined && mode === 'review'
      ? currentNode.winPctAfter
      : (topLine?.winPct ?? 50);

  const scoreLabel = topLine
    ? formatEvalDisplay(topLine.scoreType, topLine.score)
    : '0.0';

  const arrows: Arrow[] = useMemo(() => {
    const result: Arrow[] = [];

    if (showBestPreview && reviewSummary) {
      const rev = reviewSummary.moves.find((m) => m.nodeId === currentNode.id);
      const uci = rev?.bestUci;
      if (uci && uci.length >= 4) {
        result.push({
          startSquare: uci.slice(0, 2),
          endSquare: uci.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.92)',
        });
      }
    }

    if (hoveredPvFirstUci && hoveredPvFirstUci.length >= 4) {
      result.push({
        startSquare: hoveredPvFirstUci.slice(0, 2),
        endSquare: hoveredPvFirstUci.slice(2, 4),
        color: 'rgba(250, 204, 21, 0.9)',
      });
    } else if (engineSettings.showArrows && liveEval && mode !== 'play') {
      const count = Math.min(engineSettings.visibleArrowCount, liveEval.lines.length);
      for (let i = 0; i < count; i++) {
        const uci = liveEval.lines[i]?.uciMoves[0];
        if (uci && uci.length >= 4) {
          result.push({
            startSquare: uci.slice(0, 2),
            endSquare: uci.slice(2, 4),
            color: ARROW_PALETTE[i] ?? ARROW_PALETTE[4],
          });
        }
      }
    }

    if (engineSettings.showThreat && threatEval?.lines[0]?.uciMoves[0] && mode === 'analysis') {
      const uci = threatEval.lines[0].uciMoves[0];
      result.push({
        startSquare: uci.slice(0, 2),
        endSquare: uci.slice(2, 4),
        color: 'rgba(244, 63, 94, 0.78)',
      });
    }

    return result;
  }, [
    showBestPreview,
    reviewSummary,
    currentNode.id,
    hoveredPvFirstUci,
    engineSettings.showArrows,
    engineSettings.visibleArrowCount,
    engineSettings.showThreat,
    liveEval,
    threatEval,
    mode,
  ]);

  const lastMoveSquares = useMemo(() => {
    if (!currentNode.uci || currentNode.uci.length < 4) return {};
    const from = currentNode.uci.slice(0, 2);
    const to = currentNode.uci.slice(2, 4);
    const highlight = { backgroundColor: 'rgba(250, 204, 21, 0.25)' };
    return { [from]: highlight, [to]: highlight };
  }, [currentNode.uci]);

  const lastDestSquare = currentNode.uci.length >= 4 ? currentNode.uci.slice(2, 4) : null;

  const chessboardOptions: ChessboardOptions = {
    position: fen,
    boardOrientation: orientation,
    arrows,
    allowDrawingArrows: true,
    squareStyles: lastMoveSquares,
    lightSquareStyle: { backgroundColor: theme.light },
    darkSquareStyle: { backgroundColor: theme.dark },
    animationDurationInMs: 140,
    onPieceDrop: ({ sourceSquare, targetSquare }) => {
      if (!targetSquare || sourceSquare === targetSquare) return false;
      const chess = new Chess(fen);
      const piece = chess.get(sourceSquare as never);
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
          return false;
        }
      }
      return playBoardMove(sourceSquare, targetSquare);
    },
    squareRenderer: ({ square, children }) => (
      <div className="relative w-full h-full">
        {children}
        {mode === 'review' &&
          currentNode.classification &&
          lastDestSquare === square && (
            <MoveBadgeOverlay classification={currentNode.classification} />
          )}
      </div>
    ),
  };

  const topPlayer =
    orientation === 'white'
      ? {
          name: tree.headers.Black ?? 'Black',
          elo: tree.headers.BlackElo,
          captured: material.capturedByBlack,
          adv: material.advantageWhite < 0 ? Math.abs(material.advantageWhite) : 0,
        }
      : {
          name: tree.headers.White ?? 'White',
          elo: tree.headers.WhiteElo,
          captured: material.capturedByWhite,
          adv: material.advantageWhite > 0 ? material.advantageWhite : 0,
        };

  const bottomPlayer =
    orientation === 'white'
      ? {
          name: tree.headers.White ?? 'White',
          elo: tree.headers.WhiteElo,
          captured: material.capturedByWhite,
          adv: material.advantageWhite > 0 ? material.advantageWhite : 0,
        }
      : {
          name: tree.headers.Black ?? 'Black',
          elo: tree.headers.BlackElo,
          captured: material.capturedByBlack,
          adv: material.advantageWhite < 0 ? Math.abs(material.advantageWhite) : 0,
        };

  return (
    <div className="flex flex-col gap-2 w-full max-w-[640px] mx-auto">
      <PlayerBar player={topPlayer} />

      <div className="flex items-stretch gap-2.5">
        <EvalBar winPct={winPct} scoreLabel={scoreLabel} orientation={orientation} />

        <div className="relative flex-1 aspect-square rounded-lg overflow-hidden shadow-2xl border border-slate-800">
          <Chessboard options={chessboardOptions} />

          {pendingPromo && (
            <div className="absolute inset-0 z-30 bg-black/60 flex items-center justify-center">
              <div className="bg-[#171A21] border border-slate-700 rounded-xl p-3 flex gap-2 shadow-xl">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => {
                      playBoardMove(pendingPromo.from, pendingPromo.to, promo);
                      setPendingPromo(null);
                    }}
                    className="w-12 h-12 rounded-lg bg-slate-800 hover:bg-emerald-600 text-2xl flex items-center justify-center transition-colors"
                  >
                    {PIECE_UNICODE[promo]}
                  </button>
                ))}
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

function PlayerBar({
  player,
}: {
  player: { name: string; elo?: string; captured: string[]; adv: number };
}) {
  return (
    <div className="flex items-center justify-between px-2 py-1 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-semibold text-slate-100 truncate">{player.name}</span>
        {player.elo && (
          <span className="text-xs text-slate-400 tabular-nums">({player.elo})</span>
        )}
      </div>
      <div className="flex items-center gap-1.5 text-slate-300 text-xs">
        <span className="tracking-tighter opacity-85">
          {player.captured.map((p) => PIECE_UNICODE[p] ?? p).join('')}
        </span>
        {player.adv > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold tabular-nums">
            +{player.adv}
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/board/__tests__/EvalBar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/board/
git commit -m "feat: add interactive AnalysisBoard, EvalBar, move classification badges, and transport controls"
```

---

### Task 11: Game Review Panel — Summary Card, Interactive Win% Graph & Coach Card

**Files:**
- Create: `src/ui/review/WinChart.tsx`
- Create: `src/ui/review/ReviewSummaryCard.tsx`
- Create: `src/ui/review/CoachCard.tsx`
- Create: `src/ui/review/ReviewPanel.tsx`
- Test: `src/ui/review/__tests__/ReviewSummaryCard.test.tsx`

**Interfaces:**
- Consumes: `GameReviewSummary`, `MoveReview`, `useAnalysisStore`
- Produces: Chess.com-style Game Review panel with Accuracy %, Estimated Elo, clickable Win% chart, and Retry Mistake flow.

- [ ] **Step 1: Write failing test for `ReviewSummaryCard`**

Create `src/ui/review/__tests__/ReviewSummaryCard.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { emptyClassificationCounts } from '../../../core/review/accuracyAndElo';
import type { GameReviewSummary } from '../../../core/review/types';
import { ReviewSummaryCard } from '../ReviewSummaryCard';

describe('ReviewSummaryCard', () => {
  it('displays White & Black accuracy, estimated Elo, and opening badge', () => {
    const summary: GameReviewSummary = {
      white: {
        accuracy: 91.4,
        acpl: 14,
        estimatedElo: 2350,
        counts: { ...emptyClassificationCounts(), best: 12, brilliant: 1 },
        phases: { opening: 96, middlegame: 90, endgame: null },
      },
      black: {
        accuracy: 74.2,
        acpl: 48,
        estimatedElo: 1425,
        counts: { ...emptyClassificationCounts(), blunder: 2 },
        phases: { opening: 85, middlegame: 70, endgame: null },
      },
      opening: { eco: 'C50', name: 'Italian Game' },
      moves: [],
      analyzedDepth: 16,
      completedAt: Date.now(),
    };

    render(<ReviewSummaryCard summary={summary} whiteName="Morphy" blackName="Duke" />);
    expect(screen.getByText('91.4%')).toBeInTheDocument();
    expect(screen.getByText('74.2%')).toBeInTheDocument();
    expect(screen.getByText('~2350')).toBeInTheDocument();
    expect(screen.getByText('~1425')).toBeInTheDocument();
    expect(screen.getByText(/C50.*Italian Game/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/review/__tests__/ReviewSummaryCard.test.tsx`
Expected: FAIL because `ReviewSummaryCard.tsx` does not exist.

- [ ] **Step 3: Implement `WinChart.tsx`, `ReviewSummaryCard.tsx`, `CoachCard.tsx`, and `ReviewPanel.tsx`**

Create `src/ui/review/WinChart.tsx`:
```tsx
import type { MoveReview } from '../../core/review/types';

interface WinChartProps {
  moves: MoveReview[];
  currentNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

export function WinChart({ moves, currentNodeId, onSelectNode }: WinChartProps) {
  if (moves.length === 0) return null;

  const width = 400;
  const height = 96;
  const stepX = moves.length > 1 ? width / (moves.length - 1) : width;

  const points = moves.map((m, i) => {
    const x = i * stepX;
    const y = height - (Math.max(2, Math.min(98, m.winPctWhiteAfter)) / 100) * height;
    return { x, y, move: m };
  });

  const areaPath = [
    `M 0 ${height}`,
    ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
    `L ${points[points.length - 1].x.toFixed(1)} ${height} Z`,
  ].join(' ');

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const activePoint = points.find((p) => p.move.nodeId === currentNodeId);

  return (
    <div className="bg-[#111318] border border-slate-800 rounded-lg p-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
        <span>Advantage Graph</span>
        <span>Click any point to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 rounded overflow-hidden bg-[#1D2029] cursor-pointer"
      >
        <line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#475569" strokeDasharray="3 3" strokeWidth={1} />
        <path d={areaPath} fill="rgba(241, 245, 249, 0.85)" />
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth={1.6} />

        {points.map((p) => {
          const isMistake = p.move.classification === 'blunder' || p.move.classification === 'mistake' || p.move.classification === 'miss';
          const isHighlight = p.move.classification === 'brilliant' || p.move.classification === 'great';
          return (
            <g key={p.move.nodeId} onClick={() => onSelectNode(p.move.nodeId)}>
              <circle cx={p.x} cy={p.y} r={8} fill="transparent" />
              {(isMistake || isHighlight) && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill={isHighlight ? '#2dd4bf' : '#ef4444'}
                />
              )}
            </g>
          );
        })}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={0}
            x2={activePoint.x}
            y2={height}
            stroke="#facc15"
            strokeWidth={2}
          />
        )}
      </svg>
    </div>
  );
}
```

Create `src/ui/review/ReviewSummaryCard.tsx`:
```tsx
import { Award, Info } from 'lucide-react';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { GameReviewSummary } from '../../core/review/types';
import type { MoveClassification } from '../../core/chess/types';

const SHOWN_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export function ReviewSummaryCard({
  summary,
  whiteName,
  blackName,
}: {
  summary: GameReviewSummary;
  whiteName: string;
  blackName: string;
}) {
  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-3">
      {summary.opening && (
        <div className="text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2.5 py-1.5">
          {summary.opening.eco} · {summary.opening.name}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <PlayerSummaryBox
          label="White"
          name={whiteName}
          accuracy={summary.white.accuracy}
          elo={summary.white.estimatedElo}
          acpl={summary.white.acpl}
          phases={summary.white.phases}
          light
        />
        <PlayerSummaryBox
          label="Black"
          name={blackName}
          accuracy={summary.black.accuracy}
          elo={summary.black.estimatedElo}
          acpl={summary.black.acpl}
          phases={summary.black.phases}
        />
      </div>

      <div className="space-y-1 pt-1">
        {SHOWN_CLASSES.map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const wCount = summary.white.counts[cls];
          const bCount = summary.black.counts[cls];
          return (
            <div key={cls} className="grid grid-cols-[1fr_auto_1fr] items-center text-xs py-0.5">
              <span className="text-right pr-3 font-semibold tabular-nums text-slate-200">
                {wCount}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 bg-slate-800/80 text-slate-200 min-w-[116px] justify-center"
                style={{ borderLeft: `3px solid ${meta.color}` }}
              >
                <span>{meta.symbol}</span>
                <span>{meta.label}</span>
              </span>
              <span className="text-left pl-3 font-semibold tabular-nums text-slate-200">
                {bCount}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlayerSummaryBox({
  label,
  name,
  accuracy,
  elo,
  acpl,
  phases,
  light,
}: {
  label: string;
  name: string;
  accuracy: number;
  elo: number;
  acpl: number;
  phases: { opening: number | null; middlegame: number | null; endgame: number | null };
  light?: boolean;
}) {
  return (
    <div className="bg-[#111318] border border-slate-800 rounded-lg p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold truncate text-slate-200">{name}</span>
        <span
          className={`w-3 h-3 rounded-sm border border-slate-600 shrink-0 ${
            light ? 'bg-slate-100' : 'bg-slate-800'
          }`}
          title={label}
        />
      </div>

      <div className="flex items-baseline justify-between">
        <span className="text-2xl font-bold tabular-nums text-slate-100">{accuracy}%</span>
        <span
          className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded tabular-nums"
          title={`Estimated Game Rating from Accuracy (${accuracy}%) and ACPL (${acpl})`}
        >
          <Award className="w-3 h-3" />~{elo}
          <Info className="w-2.5 h-2.5 opacity-70" />
        </span>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
        <span>Op: {phases.opening !== null ? `${phases.opening}%` : '—'}</span>
        <span>Mid: {phases.middlegame !== null ? `${phases.middlegame}%` : '—'}</span>
        <span>End: {phases.endgame !== null ? `${phases.endgame}%` : '—'}</span>
      </div>
    </div>
  );
}
```

Create `src/ui/review/CoachCard.tsx`:
```tsx
import { Eye, RotateCcw } from 'lucide-react';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import type { MoveReview } from '../../core/review/types';
import { useAnalysisStore } from '../../state/useAnalysisStore';

export function CoachCard({ review }: { review: MoveReview | null }) {
  const retryState = useAnalysisStore((s) => s.retryState);
  const startRetryMistake = useAnalysisStore((s) => s.startRetryMistake);
  const clearRetry = useAnalysisStore((s) => s.clearRetry);
  const showBestPreview = useAnalysisStore((s) => s.showBestPreview);
  const setShowBestPreview = useAnalysisStore((s) => s.setShowBestPreview);

  if (retryState.active) {
    return (
      <div
        className={`border rounded-xl p-3 space-y-2 ${
          retryState.status === 'solved'
            ? 'bg-emerald-500/10 border-emerald-500/40'
            : retryState.status === 'wrong'
              ? 'bg-orange-500/10 border-orange-500/40'
              : 'bg-sky-500/10 border-sky-500/30'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-200">
            Retry Mistake Drill
          </span>
          <button
            type="button"
            onClick={clearRetry}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Exit
          </button>
        </div>
        <p className="text-sm text-slate-200">{retryState.message}</p>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 text-xs text-slate-400">
        Step through the game moves to see per-move coach explanations.
      </div>
    );
  }

  const meta = CLASSIFICATION_META[review.classification];
  const isWeak = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(review.classification);

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold text-white ${meta.bg}`}>
            {meta.symbol} {meta.label}
          </span>
          <span className="font-semibold text-sm text-slate-100">
            {review.moveNumber}
            {review.turn === 'w' ? '.' : '...'} {review.san}
          </span>
        </div>
        <span className="text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-slate-800 text-slate-200">
          {review.evalAfterDisplay}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-slate-300">{review.coachText}</p>

      {isWeak && review.bestUci && (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowBestPreview(!showBestPreview)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-emerald-400 flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" />
            {showBestPreview ? 'Hide Best' : `Show Best (${review.bestSan ?? review.bestUci})`}
          </button>
          <button
            type="button"
            onClick={() => startRetryMistake(review.nodeId)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
```

Create `src/ui/review/ReviewPanel.tsx`:
```tsx
import { Sparkles, X } from 'lucide-react';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { VariationMoveList } from '../analysis/VariationMoveList';
import { CoachCard } from './CoachCard';
import { ReviewSummaryCard } from './ReviewSummaryCard';
import { WinChart } from './WinChart';

export function ReviewPanel() {
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const reviewSummary = useAnalysisStore((s) => s.reviewSummary);
  const reviewProgress = useAnalysisStore((s) => s.reviewProgress);
  const engineSettings = useAnalysisStore((s) => s.engineSettings);
  const runReview = useAnalysisStore((s) => s.runReview);
  const cancelReview = useAnalysisStore((s) => s.cancelReview);
  const goToNode = useAnalysisStore((s) => s.goToNode);

  const activeReview =
    reviewSummary?.moves.find((m) => m.nodeId === currentNodeId) ?? null;

  const pct =
    reviewProgress.total > 0
      ? Math.round((reviewProgress.completed / reviewProgress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-3 h-full overflow-y-auto pr-1">
      {reviewProgress.running ? (
        <div className="bg-[#171A21] border border-emerald-500/30 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-emerald-300">
              Analyzing game at depth {engineSettings.reviewDepth} ({reviewProgress.completed}/
              {reviewProgress.total})...
            </span>
            <button
              type="button"
              onClick={cancelReview}
              className="text-slate-400 hover:text-white flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void runReview()}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors"
        >
          <Sparkles className="w-4 h-4" />
          {reviewSummary ? `Re-run Game Review (Depth ${engineSettings.reviewDepth})` : `Start Game Review (Depth ${engineSettings.reviewDepth})`}
        </button>
      )}

      {reviewSummary && (
        <>
          <ReviewSummaryCard
            summary={reviewSummary}
            whiteName={tree.headers.White ?? 'White'}
            blackName={tree.headers.Black ?? 'Black'}
          />
          <WinChart
            moves={reviewSummary.moves}
            currentNodeId={currentNodeId}
            onSelectNode={goToNode}
          />
          <CoachCard review={activeReview} />
        </>
      )}

      <div className="flex-1 min-h-[180px]">
        <VariationMoveList />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/review/__tests__/ReviewSummaryCard.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/review/
git commit -m "feat: add Game Review summary card, Win% chart, Coach card, and Retry drill UI"
```

---

### Task 12: Live Analysis Panel (Top 5 Lines), Variation Move List, Engine Settings & Play vs Bot

**Files:**
- Create: `src/ui/analysis/TopLinesPanel.tsx`
- Create: `src/ui/analysis/VariationMoveList.tsx`
- Create: `src/ui/analysis/EngineSettingsPopover.tsx`
- Create: `src/ui/analysis/AnalysisPanel.tsx`
- Create: `src/ui/play/PlayVsBotPanel.tsx`
- Test: `src/ui/analysis/__tests__/TopLinesPanel.test.tsx`

**Interfaces:**
- Consumes: `useAnalysisStore` (`liveEval`, `engineSettings`, `playPvLineMoves`, `setHoveredPvFirstUci`, `tree`, `promoteNodeVariation`, `deleteNodeVariation`)
- Produces: Top 5 PV lines display with clickable SAN moves, variation tree renderer, Stockfish depth/MultiPV/threads/hash settings UI, and Play vs Engine panel.

- [ ] **Step 1: Write failing test for `TopLinesPanel` rendering 5 lines and click interaction**

Create `src/ui/analysis/__tests__/TopLinesPanel.test.tsx`:
```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EngineEvaluation } from '../../../core/engine/types';
import { TopLinesPanelView } from '../TopLinesPanel';

describe('TopLinesPanel', () => {
  it('renders up to 5 MultiPV lines and invokes onPlayLine when clicked', () => {
    const onPlay = vi.fn();
    const evaluation: EngineEvaluation = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      targetDepth: 18,
      currentDepth: 16,
      multiPv: 5,
      lines: [1, 2, 3, 4, 5].map((n) => ({
        multipv: n,
        depth: 16,
        scoreType: 'cp',
        score: 40 - n * 5,
        winPct: 54 - n,
        nodes: 100000,
        nps: 850000,
        uciMoves: ['e2e4', 'e7e5'],
        sanMoves: [`Move${n}`, 'e5'],
      })),
      bestMoveUci: 'e2e4',
      ponderUci: null,
      isComplete: false,
      timestamp: Date.now(),
    };

    render(
      <TopLinesPanelView
        evaluation={evaluation}
        engineEnabled={true}
        onToggleEngine={vi.fn()}
        onPlayLine={onPlay}
        onHoverFirstUci={vi.fn()}
      />
    );

    expect(screen.getByText('Depth 16/18')).toBeInTheDocument();
    expect(screen.getByText(/Move5/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Move1/));
    expect(onPlay).toHaveBeenCalledWith(['e2e4']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/analysis/__tests__/TopLinesPanel.test.tsx`
Expected: FAIL because `TopLinesPanel.tsx` does not exist.

- [ ] **Step 3: Implement `TopLinesPanel.tsx`, `VariationMoveList.tsx`, `EngineSettingsPopover.tsx`, `AnalysisPanel.tsx`, and `PlayVsBotPanel.tsx`**

Create `src/ui/analysis/TopLinesPanel.tsx`:
```tsx
import { Cpu, Power } from 'lucide-react';
import type { EngineEvaluation } from '../../core/engine/types';
import { formatEvalDisplay } from '../../core/review/winProbability';
import { useAnalysisStore } from '../../state/useAnalysisStore';

interface TopLinesPanelViewProps {
  evaluation: EngineEvaluation | null;
  engineEnabled: boolean;
  onToggleEngine: () => void;
  onPlayLine: (uciMoves: string[]) => void;
  onHoverFirstUci: (uci: string | null) => void;
}

export function TopLinesPanelView({
  evaluation,
  engineEnabled,
  onToggleEngine,
  onPlayLine,
  onHoverFirstUci,
}: TopLinesPanelViewProps) {
  const npsK = evaluation?.lines[0]?.nps
    ? `${Math.round(evaluation.lines[0].nps / 1000)}k nps`
    : '';

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-[#13161C]">
        <div className="flex items-center gap-2 text-xs">
          <Cpu className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-semibold text-slate-200">Stockfish 19 NNUE</span>
          {evaluation && (
            <span className="text-slate-400 tabular-nums">
              Depth {evaluation.currentDepth}/{evaluation.targetDepth}
              {npsK ? ` · ${npsK}` : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleEngine}
          title="Toggle engine (E)"
          className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 ${
            engineEnabled
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          <Power className="w-3 h-3" />
          {engineEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="divide-y divide-slate-800/70">
        {!engineEnabled ? (
          <div className="p-3 text-xs text-slate-400">
            Engine paused. Press <kbd className="px-1 py-0.5 bg-slate-800 rounded">E</kbd> or click ON to resume.
          </div>
        ) : !evaluation || evaluation.lines.length === 0 ? (
          <div className="p-3 text-xs text-slate-400">Calculating top lines...</div>
        ) : (
          evaluation.lines.map((line) => {
            const label = formatEvalDisplay(line.scoreType, line.score);
            const positive = line.score >= 0;
            return (
              <div
                key={line.multipv}
                onMouseEnter={() => onHoverFirstUci(line.uciMoves[0] ?? null)}
                onMouseLeave={() => onHoverFirstUci(null)}
                className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-slate-800/40 transition-colors"
              >
                <span
                  className={`w-12 text-center py-0.5 rounded font-bold tabular-nums shrink-0 ${
                    positive ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-100'
                  }`}
                >
                  {label}
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap py-0.5">
                  {line.sanMoves.slice(0, 8).map((san, idx) => (
                    <button
                      key={`${line.multipv}_${idx}`}
                      type="button"
                      onClick={() => onPlayLine(line.uciMoves.slice(0, idx + 1))}
                      className={`hover:text-emerald-400 transition-colors ${
                        idx === 0 ? 'font-semibold text-slate-100' : 'text-slate-300'
                      }`}
                    >
                      {san}
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function TopLinesPanel() {
  const liveEval = useAnalysisStore((s) => s.liveEval);
  const engineEnabled = useAnalysisStore((s) => s.engineEnabled);
  const toggleEngine = useAnalysisStore((s) => s.toggleEngine);
  const playPvLineMoves = useAnalysisStore((s) => s.playPvLineMoves);
  const setHoveredPvFirstUci = useAnalysisStore((s) => s.setHoveredPvFirstUci);

  return (
    <TopLinesPanelView
      evaluation={liveEval}
      engineEnabled={engineEnabled}
      onToggleEngine={toggleEngine}
      onPlayLine={playPvLineMoves}
      onHoverFirstUci={setHoveredPvFirstUci}
    />
  );
}
```

Create `src/ui/analysis/VariationMoveList.tsx`:
```tsx
import { ArrowUpCircle, Trash2 } from 'lucide-react';
import { getMainLineIds } from '../../core/chess/variationTree';
import { CLASSIFICATION_META } from '../../core/review/accuracyAndElo';
import { useAnalysisStore } from '../../state/useAnalysisStore';

export function VariationMoveList() {
  const tree = useAnalysisStore((s) => s.tree);
  const currentNodeId = useAnalysisStore((s) => s.currentNodeId);
  const goToNode = useAnalysisStore((s) => s.goToNode);
  const promoteNodeVariation = useAnalysisStore((s) => s.promoteNodeVariation);
  const deleteNodeVariation = useAnalysisStore((s) => s.deleteNodeVariation);

  const mainIds = getMainLineIds(tree).slice(1); // skip root
  const rows: Array<{ moveNumber: number; whiteId?: string; blackId?: string }> = [];

  for (const id of mainIds) {
    const node = tree.nodes[id];
    if (!node) continue;
    if (node.turn === 'w') {
      rows.push({ moveNumber: node.moveNumber, whiteId: id });
    } else {
      const last = rows[rows.length - 1];
      if (last && !last.blackId && last.moveNumber === node.moveNumber) {
        last.blackId = id;
      } else {
        rows.push({ moveNumber: node.moveNumber, blackId: id });
      }
    }
  }

  const renderMoveChip = (nodeId?: string) => {
    if (!nodeId) return <span className="text-slate-600">—</span>;
    const node = tree.nodes[nodeId];
    if (!node) return null;
    const isActive = nodeId === currentNodeId;
    const meta = node.classification ? CLASSIFICATION_META[node.classification] : null;

    return (
      <button
        type="button"
        onClick={() => goToNode(nodeId)}
        className={`w-full text-left px-2 py-1 rounded text-xs font-medium flex items-center justify-between gap-1 transition-colors ${
          isActive
            ? 'bg-emerald-600 text-white'
            : 'text-slate-200 hover:bg-slate-800'
        }`}
      >
        <span>{node.san}</span>
        {meta && (
          <span
            className="text-[10px] font-bold"
            style={{ color: isActive ? '#fff' : meta.color }}
          >
            {meta.symbol}
          </span>
        )}
      </button>
    );
  };

  const renderSidelines = (nodeId?: string) => {
    if (!nodeId) return null;
    const node = tree.nodes[nodeId];
    const parent = node?.parentId ? tree.nodes[node.parentId] : null;
    if (!parent || parent.childrenIds[0] !== nodeId || parent.childrenIds.length <= 1) {
      return null;
    }

    return (
      <div className="col-span-3 pl-6 py-1 flex flex-wrap items-center gap-1 text-[11px] bg-slate-900/50 rounded my-0.5">
        {parent.childrenIds.slice(1).map((altId) => {
          const chain: string[] = [];
          let cur = tree.nodes[altId];
          while (cur) {
            chain.push(cur.id);
            cur = cur.childrenIds[0] ? tree.nodes[cur.childrenIds[0]] : undefined!;
          }
          return (
            <div key={altId} className="inline-flex items-center gap-1 bg-slate-800/80 px-1.5 py-0.5 rounded">
              <span className="text-slate-500">(</span>
              {chain.map((cid) => {
                const cn = tree.nodes[cid];
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => goToNode(cid)}
                    className={`px-1 rounded ${
                      cid === currentNodeId
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-emerald-400'
                    }`}
                  >
                    {cn.turn === 'w' ? `${cn.moveNumber}.` : ''}
                    {cn.san}
                  </button>
                );
              })}
              <span className="text-slate-500">)</span>
              <button
                type="button"
                title="Promote variation to main line"
                onClick={() => promoteNodeVariation(altId)}
                className="text-slate-400 hover:text-emerald-400 ml-0.5"
              >
                <ArrowUpCircle className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete variation"
                onClick={() => deleteNodeVariation(altId)}
                className="text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-[#171A21] border border-slate-800 rounded-xl p-2 h-full overflow-y-auto">
      {rows.length === 0 ? (
        <div className="p-4 text-xs text-slate-400 text-center">
          No moves yet. Drag pieces on the board or import a PGN to begin analysis.
        </div>
      ) : (
        <div className="grid grid-cols-[36px_1fr_1fr] gap-x-1 gap-y-0.5 items-center">
          {rows.map((row) => (
            <div key={`${row.moveNumber}_${row.whiteId ?? row.blackId}`} className="contents">
              <span className="text-xs text-slate-500 tabular-nums text-right pr-1.5">
                {row.moveNumber}.
              </span>
              <div>{renderMoveChip(row.whiteId)}</div>
              <div>{renderMoveChip(row.blackId)}</div>
              {renderSidelines(row.whiteId)}
              {renderSidelines(row.blackId)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

Create `src/ui/analysis/EngineSettingsPopover.tsx`:
```tsx
import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import type { BoardThemeId } from '../../core/engine/types';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { BOARD_THEMES } from '../board/boardThemes';

export function EngineSettingsPopover() {
  const [open, setOpen] = useState(false);
  const settings = useAnalysisStore((s) => s.engineSettings);
  const threadMode = useAnalysisStore((s) => s.threadMode);
  const update = useAnalysisStore((s) => s.updateEngineSettings);

  const maxCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        Settings
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 z-40 bg-[#171A21] border border-slate-700 rounded-xl shadow-2xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-slate-100">Stockfish & Board Settings</h3>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Live Analysis Depth</span>
              <span className="font-bold tabular-nums">{settings.depth}</span>
            </div>
            <input
              type="range"
              min={10}
              max={26}
              value={settings.depth}
              onChange={(e) => void update({ depth: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Engine Lines (MultiPV)</span>
              <span className="font-bold tabular-nums">{settings.multiPv}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.multiPv}
              onChange={(e) => void update({ multiPv: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Board Arrows Shown</span>
              <span className="font-bold tabular-nums">{settings.visibleArrowCount}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.visibleArrowCount}
              onChange={(e) => void update({ visibleArrowCount: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-slate-300">Review Depth</span>
              <select
                value={settings.reviewDepth}
                onChange={(e) => void update({ reviewDepth: Number(e.target.value) as 12 | 16 | 18 | 20 })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
              >
                <option value={12}>Fast (12)</option>
                <option value={16}>Balanced (16)</option>
                <option value={18}>Deep (18)</option>
                <option value={20}>Max (20)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-slate-300">Hash (MB)</span>
              <select
                value={settings.hashMb}
                onChange={(e) =>
                  void update({ hashMb: Number(e.target.value) as 16 | 32 | 64 | 128 | 256 })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
              >
                {[16, 32, 64, 128, 256].map((h) => (
                  <option key={h} value={h}>
                    {h} MB
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Threads ({threadMode === 'multi-thread' ? 'Multi-Thread' : 'Single-Thread'})</span>
              <span className="font-bold tabular-nums">
                {threadMode === 'multi-thread' ? settings.threads : 1}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(1, Math.min(8, maxCores))}
              disabled={threadMode !== 'multi-thread'}
              value={threadMode === 'multi-thread' ? settings.threads : 1}
              onChange={(e) => void update({ threads: Number(e.target.value) })}
              className="w-full accent-emerald-500 disabled:opacity-40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-slate-300">Board Theme</span>
            <select
              value={settings.boardTheme}
              onChange={(e) => void update({ boardTheme: e.target.value as BoardThemeId })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              {Object.entries(BOARD_THEMES).map(([id, theme]) => (
                <option key={id} value={id}>
                  {theme.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1.5 pt-1">
            <label className="flex items-center justify-between text-slate-300">
              <span>Show Engine Arrows</span>
              <input
                type="checkbox"
                checked={settings.showArrows}
                onChange={(e) => void update({ showArrows: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between text-slate-300">
              <span>Show Opponent Threat</span>
              <input
                type="checkbox"
                checked={settings.showThreat}
                onChange={(e) => void update({ showThreat: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between text-slate-300">
              <span>Sound Effects</span>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => void update({ soundEnabled: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
```

Create `src/ui/analysis/AnalysisPanel.tsx`:
```tsx
import { TopLinesPanel } from './TopLinesPanel';
import { VariationMoveList } from './VariationMoveList';

export function AnalysisPanel() {
  return (
    <div className="flex flex-col gap-3 h-full overflow-hidden">
      <TopLinesPanel />
      <div className="flex-1 min-h-[200px] overflow-hidden">
        <VariationMoveList />
      </div>
    </div>
  );
}
```

Create `src/ui/play/PlayVsBotPanel.tsx`:
```tsx
import { Bot, Square } from 'lucide-react';
import { useState } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { VariationMoveList } from '../analysis/VariationMoveList';

export function PlayVsBotPanel() {
  const botState = useAnalysisStore((s) => s.botState);
  const startBotGame = useAnalysisStore((s) => s.startBotGame);
  const stopBotGame = useAnalysisStore((s) => s.stopBotGame);

  const [side, setSide] = useState<'w' | 'b'>('w');
  const [elo, setElo] = useState(1500);

  return (
    <div className="flex flex-col gap-3 h-full overflow-hidden">
      <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Bot className="w-4 h-4 text-emerald-400" />
          <span>Play vs Stockfish from Current Position</span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setSide('w')}
            className={`py-2 rounded-lg font-semibold border ${
              side === 'w'
                ? 'bg-slate-100 text-slate-900 border-white'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            Play as White
          </button>
          <button
            type="button"
            onClick={() => setSide('b')}
            className={`py-2 rounded-lg font-semibold border ${
              side === 'b'
                ? 'bg-slate-700 text-white border-emerald-400'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            Play as Black
          </button>
        </div>

        <label className="block space-y-1 text-xs">
          <div className="flex justify-between text-slate-300">
            <span>Bot Target Strength (UCI_Elo)</span>
            <span className="font-bold text-amber-300 tabular-nums">{elo}</span>
          </div>
          <input
            type="range"
            min={800}
            max={2800}
            step={50}
            value={elo}
            onChange={(e) => setElo(Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </label>

        {botState.active ? (
          <button
            type="button"
            onClick={stopBotGame}
            className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Square className="w-3.5 h-3.5" />
            {botState.thinking ? 'Bot Thinking... (Stop)' : 'Stop Bot Game'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startBotGame(side, elo)}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Start Playing
          </button>
        )}
      </div>

      <div className="flex-1 min-h-[180px] overflow-hidden">
        <VariationMoveList />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/analysis/__tests__/TopLinesPanel.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/analysis/ src/ui/play/
git commit -m "feat: add Top-5 MultiPV lines panel, variation move list, engine settings, and Play vs Bot"
```

---

### Task 13: Import & Library Drawer, Board Setup Editor, TopBar, Workspace Shell & Full Verification

**Files:**
- Create: `src/ui/library/BoardSetupEditor.tsx`
- Create: `src/ui/library/ImportModal.tsx`
- Create: `src/ui/library/HistoryDrawer.tsx`
- Create: `src/ui/layout/TopBar.tsx`
- Create: `src/ui/layout/WorkspaceShell.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**
- Consumes: All core/service/store/UI modules
- Produces: Complete playable, importable, reviewable React 19 chess analysis application.

- [ ] **Step 1: Write failing integration render test in `src/App.test.tsx`**

Update `src/App.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App workspace integration', () => {
  it('renders mode switcher, import trigger, and top lines panel', () => {
    render(<App />);
    expect(screen.getByText('Grandmaster Studio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Game Review/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analysis/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play vs Bot/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import Game/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/App.test.tsx`
Expected: FAIL because `App.tsx` does not render the workspace yet.

- [ ] **Step 3: Implement `BoardSetupEditor`, `ImportModal`, `HistoryDrawer`, `TopBar`, `WorkspaceShell`, and `App.tsx`**

Create `src/ui/library/BoardSetupEditor.tsx`:
```tsx
import { Chess } from 'chess.js';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { createTreeFromFen, STANDARD_FEN } from '../../core/chess/variationTree';
import { useAnalysisStore } from '../../state/useAnalysisStore';

const PALETTE = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const;

const GLYPH: Record<string, string> = {
  wP: '♙', wN: '♘', wB: '♗', wR: '♖', wQ: '♕', wK: '♔',
  bP: '♟', bN: '♞', bB: '♝', bR: '♜', bQ: '♛', bK: '♚',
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

function buildFen(
  pieces: Record<string, string>,
  turn: 'w' | 'b',
  castling: string
): string {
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
  return `${placement} ${turn} ${castling || '-'} - 0 1`;
}

export function BoardSetupEditor({ onClose }: { onClose: () => void }) {
  const loadTree = useAnalysisStore((s) => s.loadTree);
  const [pieces, setPieces] = useState<Record<string, string>>(() => boardFromFen(STANDARD_FEN));
  const [selectedTool, setSelectedTool] = useState<string>('erase');
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [castling, setCastling] = useState('KQkq');
  const [error, setError] = useState<string | null>(null);

  const previewFen = buildFen(pieces, turn, castling);

  const handleLoad = () => {
    try {
      const tree = createTreeFromFen(previewFen, { Event: 'Custom Position' });
      loadTree(tree, 'setup');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Position is not a legal chess FEN.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-[240px_1fr] gap-3 items-start">
        <div className="w-60 aspect-square rounded-lg overflow-hidden border border-slate-700">
          <Chessboard
            options={{
              position: previewFen,
              allowDragging: false,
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
              Erase
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTurn('w')}
              className={`px-2.5 py-1 rounded ${turn === 'w' ? 'bg-slate-100 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-300'}`}
            >
              White to move
            </button>
            <button
              type="button"
              onClick={() => setTurn('b')}
              className={`px-2.5 py-1 rounded ${turn === 'b' ? 'bg-slate-600 text-white font-semibold' : 'bg-slate-800 text-slate-300'}`}
            >
              Black to move
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPieces({})}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              Clear Board
            </button>
            <button
              type="button"
              onClick={() => {
                setPieces(boardFromFen(STANDARD_FEN));
                setCastling('KQkq');
              }}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              Reset Start
            </button>
          </div>

          {error && <p className="text-rose-400">{error}</p>}

          <button
            type="button"
            onClick={handleLoad}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            Analyze Position
          </button>
        </div>
      </div>
    </div>
  );
}
```

Create `src/ui/library/ImportModal.tsx`:
```tsx
import { FileUp, Globe, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { createTreeFromPgn, parseFenStrict } from '../../core/chess/pgnImport';
import { createTreeFromFen } from '../../core/chess/variationTree';
import {
  fetchChessComArchives,
  fetchChessComMonthGames,
  type ImportedGameSummary,
} from '../../services/chessComApi';
import { fetchLichessUserGames } from '../../services/lichessApi';
import { SAMPLE_GAMES } from '../../services/sampleGames';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { BoardSetupEditor } from './BoardSetupEditor';

type Tab = 'pgn' | 'chesscom' | 'lichess' | 'setup' | 'samples';

export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const loadTree = useAnalysisStore((s) => s.loadTree);
  const [tab, setTab] = useState<Tab>('pgn');
  const [textInput, setTextInput] = useState('');
  const [username, setUsername] = useState('');
  const [games, setGames] = useState<ImportedGameSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleLoadText = () => {
    setError(null);
    const trimmed = textInput.trim();
    try {
      // Heuristic: FEN has 4-6 space-separated fields starting with piece placement slashes
      if (/^[pnbrqkPNBRQK1-8/]+\s+[wb]\s+/.test(trimmed)) {
        const validFen = parseFenStrict(trimmed);
        loadTree(createTreeFromFen(validFen, { Event: 'FEN Analysis' }), 'fen');
      } else {
        loadTree(createTreeFromPgn(trimmed), 'pgn');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse PGN or FEN.');
    }
  };

  const handleFetchOnline = async (platform: 'chesscom' | 'lichess') => {
    setError(null);
    setLoading(true);
    setGames([]);
    try {
      if (platform === 'chesscom') {
        const archives = await fetchChessComArchives(username);
        if (archives.length === 0) throw new Error('No game archives found for this user.');
        const fetched = await fetchChessComMonthGames(archives[0]);
        setGames(fetched.slice(0, 30));
      } else {
        const fetched = await fetchLichessUserGames(username, 25);
        setGames(fetched);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch games.');
    } finally {
      setLoading(false);
    }
  };

  const importSummaryGame = (g: ImportedGameSummary) => {
    try {
      const tree = createTreeFromPgn(g.pgn);
      loadTree(tree, g.source);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse selected game PGN.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#171A21] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <h2 className="font-semibold text-base text-slate-100">Import or Setup Game</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1 px-4 pt-3 border-b border-slate-800 text-xs overflow-x-auto">
          {(
            [
              ['pgn', 'PGN / FEN'],
              ['chesscom', 'Chess.com'],
              ['lichess', 'Lichess'],
              ['setup', 'Board Setup'],
              ['samples', 'Famous Games'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`px-3 py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === id
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 overflow-y-auto space-y-3 text-sm">
          {tab === 'pgn' && (
            <>
              <textarea
                rows={7}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Paste PGN or FEN here..."
                className="w-full rounded-lg bg-[#0F1115] border border-slate-700 p-3 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer inline-flex items-center gap-1.5">
                  <FileUp className="w-3.5 h-3.5" />
                  Upload .pgn file
                  <input
                    type="file"
                    accept=".pgn,.txt"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) setTextInput(await file.text());
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadText}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Load PGN / FEN
                </button>
              </div>
            </>
          )}

          {(tab === 'chesscom' || tab === 'lichess') && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={`Enter ${tab === 'chesscom' ? 'Chess.com' : 'Lichess'} username`}
                  className="flex-1 rounded-lg bg-[#0F1115] border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleFetchOnline(tab)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  Fetch Games
                </button>
              </div>

              <div className="divide-y divide-slate-800 max-h-64 overflow-y-auto border border-slate-800 rounded-lg">
                {games.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => importSummaryGame(g)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">
                        {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                        {g.blackElo ? `(${g.blackElo})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {g.date} {g.opening ? `· ${g.opening}` : ''}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold shrink-0">
                      {g.result}
                    </span>
                  </button>
                ))}
                {!loading && games.length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-500">
                    Search a username to load their recent games.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'setup' && <BoardSetupEditor onClose={onClose} />}

          {tab === 'samples' && (
            <div className="space-y-2">
              {SAMPLE_GAMES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    loadTree(createTreeFromPgn(sample.pgn), 'sample');
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl bg-[#111318] border border-slate-800 hover:border-emerald-500/50 transition-colors"
                >
                  <div className="font-semibold text-sm text-slate-100">{sample.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{sample.subtitle}</div>
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

Create `src/ui/library/HistoryDrawer.tsx`:
```tsx
import { History, Trash2, X } from 'lucide-react';
import { useAnalysisStore } from '../../state/useAnalysisStore';

export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const savedGames = useAnalysisStore((s) => s.savedGames);
  const loadSavedGame = useAnalysisStore((s) => s.loadSavedGame);
  const deleteSavedGame = useAnalysisStore((s) => s.deleteSavedGame);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end">
      <div className="w-full max-w-md bg-[#171A21] border-l border-slate-800 h-full flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-100">
            <History className="w-4 h-4 text-emerald-400" />
            Saved Games ({savedGames.length})
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {savedGames.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Imported and analyzed games will appear here automatically.
            </div>
          ) : (
            savedGames.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-800/40"
              >
                <button
                  type="button"
                  onClick={() => {
                    loadSavedGame(g);
                    onClose();
                  }}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {g.white} vs {g.black} ({g.result})
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {g.opening || g.source.toUpperCase()}
                    {g.whiteAccuracy !== undefined
                      ? ` · Accuracy ${g.whiteAccuracy}% / ${g.blackAccuracy}%`
                      : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteSavedGame(g.id)}
                  className="p-1.5 text-slate-500 hover:text-rose-400"
                  title="Delete saved game"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
```

Create `src/ui/layout/TopBar.tsx`:
```tsx
import { Bot, Crown, FolderOpen, History, LineChart, Sparkles } from 'lucide-react';
import { useAnalysisStore, type AnalysisMode } from '../../state/useAnalysisStore';
import { EngineSettingsPopover } from '../analysis/EngineSettingsPopover';

export function TopBar({
  onOpenImport,
  onOpenHistory,
}: {
  onOpenImport: () => void;
  onOpenHistory: () => void;
}) {
  const mode = useAnalysisStore((s) => s.mode);
  const setMode = useAnalysisStore((s) => s.setMode);
  const threadMode = useAnalysisStore((s) => s.threadMode);
  const engineStatus = useAnalysisStore((s) => s.engineStatus);

  const modes: Array<{ id: AnalysisMode; label: string; icon: typeof Sparkles }> = [
    { id: 'review', label: 'Game Review', icon: Sparkles },
    { id: 'analysis', label: 'Analysis', icon: LineChart },
    { id: 'play', label: 'Play vs Bot', icon: Bot },
  ];

  return (
    <header className="h-14 px-4 border-b border-slate-800 bg-[#14171D] flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 font-bold text-slate-100 text-sm sm:text-base">
          <span className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <Crown className="w-4 h-4" />
          </span>
          <span className="truncate">Grandmaster Studio</span>
        </div>

        <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] bg-slate-800/90 text-slate-300 border border-slate-700">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              engineStatus === 'error'
                ? 'bg-rose-500'
                : engineStatus === 'analyzing'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-emerald-400'
            }`}
          />
          {threadMode === 'multi-thread' ? 'Multi-Thread WASM' : 'Single-Thread WASM'}
        </span>
      </div>

      <nav className="flex items-center bg-[#0F1115] p-1 rounded-xl border border-slate-800">
        {modes.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{m.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenImport}
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Import Game
        </button>
        <button
          type="button"
          onClick={onOpenHistory}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5"
        >
          <History className="w-3.5 h-3.5" />
          <span className="hidden md:inline">History</span>
        </button>
        <EngineSettingsPopover />
      </div>
    </header>
  );
}
```

Create `src/ui/layout/WorkspaceShell.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { AnalysisPanel } from '../analysis/AnalysisPanel';
import { AnalysisBoard } from '../board/AnalysisBoard';
import { useKeyboardShortcuts } from '../board/useKeyboardShortcuts';
import { HistoryDrawer } from '../library/HistoryDrawer';
import { ImportModal } from '../library/ImportModal';
import { PlayVsBotPanel } from '../play/PlayVsBotPanel';
import { ReviewPanel } from '../review/ReviewPanel';
import { TopBar } from './TopBar';

export function WorkspaceShell() {
  const mode = useAnalysisStore((s) => s.mode);
  const lastError = useAnalysisStore((s) => s.lastError);
  const clearError = useAnalysisStore((s) => s.clearError);
  const initializeApp = useAnalysisStore((s) => s.initializeApp);

  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useKeyboardShortcuts();

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0F1115] text-slate-100">
      <TopBar
        onOpenImport={() => setImportOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      {lastError && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
          <span>{lastError}</span>
          <button type="button" onClick={clearError} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.9fr)] gap-4">
        <section className="flex items-center justify-center min-h-0">
          <AnalysisBoard />
        </section>

        <aside className="min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden">
          {mode === 'review' && <ReviewPanel />}
          {mode === 'analysis' && <AnalysisPanel />}
          {mode === 'play' && <PlayVsBotPanel />}
        </aside>
      </main>

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
```

Update `src/App.tsx`:
```tsx
import { WorkspaceShell } from './ui/layout/WorkspaceShell';

export default function App() {
  return <WorkspaceShell />;
}
```

- [ ] **Step 4: Run full test suite, typecheck, and production build**

Run:
```bash
npm test && npm run build
```
Expected: All unit & integration tests pass, `tsc -b` reports 0 errors, `vite build` succeeds cleanly.

- [ ] **Step 5: Commit final workspace UI**

```bash
git add src/ui/library/ src/ui/layout/ src/App.tsx src/App.test.tsx
git commit -m "feat: assemble complete Chess Analysis & Game Review workspace UI"
```

---

## Self-Review Coverage Checklist

1. **Spec Coverage:**
   - React 19 + Vite + Tailwind v4 + Stockfish 19 WASM hybrid (`multi-thread` + `single-thread` fallback, COOP/COEP headers) → Task 1 & Task 5.
   - Variation Tree (`MoveNode`, branching, promote/delete sidelines, PGN export) + PGN/FEN import + ECO opening book → Task 2 & Task 3.
   - UCI parser (`MultiPV 1–5`, White-normalized centipawn/mate, SAN conversion, Win%) + cancellable `EngineClient` → Task 4 & Task 5.
   - Game Review: Win% loss, 10 classifications (`Brilliant !!`, `Great !`, `Best ★`, `Excellent`, `Good`, `Book`, `Inaccuracy ?!`, `Mistake ?`, `Miss`, `Blunder ??`), Accuracy % (overall + Opening/Middlegame/Endgame), Estimated Elo (`400–2900`), Coach feedback, Retry Mistake → Task 6, Task 7, Task 11.
   - Live Analysis: Top 5 lines, Depth/Threads/Hash settings, ranked board arrows, threat arrow toggle, EvalBar, Move Badges → Task 10 & Task 12.
   - Play vs Engine (`UCI_LimitStrength` / `UCI_Elo`) → Task 9 & Task 12.
   - Chess.com & Lichess importers, Board Setup Editor, Saved History in IndexedDB (`Dexie`), Web Audio cues → Task 8 & Task 13.
2. **Placeholder Scan:** Zero `TODO`, `TBD`, or unimplemented stubs.
3. **Type Consistency:** `MoveNode`, `VariationTree`, `EngineEvaluation`, `PvLine`, `EngineSettings`, `MoveReview`, `GameReviewSummary`, `SavedGameRecord`, `ImportedGameSummary` match across all tasks.
