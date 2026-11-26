# Chess Analysis & Game Review Web App — Design Specification

**Date:** 2026-11-26  
**Status:** Approved for Planning  
**Target Stack:** React 19 (`19.3.x`), TypeScript, Vite (`8.x`), Tailwind CSS (`4.x`), `react-chessboard` (`5.x`), `chess.js` (`1.4.x`), `stockfish` (`19.x` WASM), `zustand` (`5.x`), `dexie` (`4.x`), `lucide-react`, `vitest`

---

## 1. Overview & Goals

Build a modern, fast, browser-only chess analysis and game review web application inspired by Chess.com's **Game Review** and **Analysis** modes. Everything runs client-side with zero backend dependencies:

- **In-Browser Stockfish 19 NNUE WASM Engine:** Hybrid multi-threaded (`SharedArrayBuffer` when cross-origin isolated) with automatic single-threaded fallback, supporting **MultiPV 1–5** (top 5 lines), configurable **Target Depth (10–26)**, **Threads**, and **Hash Size**.
- **Game Review Mode:** Automated ply-by-ply analysis with cached evaluations, **White & Black Accuracy %**, **Opening / Middlegame / Endgame phase accuracy**, **Estimated Performance Elo**, **10 move classifications** (`Brilliant !!`, `Great !`, `Best ★`, `Excellent`, `Good`, `Book`, `Inaccuracy ?!`, `Mistake ?`, `Miss`, `Blunder ??`), interactive **Win% Advantage Graph**, **Coach Move Explanations**, and interactive **"Retry Mistake"** drills.
- **Live Analysis Mode:** Real-time top 5 engine lines with SAN previews, **Best Move + Top-5 ranked arrows**, opponent threat arrow toggle, right-click custom arrows/highlights, and a full **Variation Tree** (branching, promoting, deleting sidelines, PGN export).
- **Play vs Engine Mode:** Play out any board position against Stockfish at configurable Elo (`800`–`2800` via `UCI_LimitStrength` / `UCI_Elo`).
- **Game Import & Local Library:** Load games via PGN paste/upload, FEN paste, visual Board Setup Editor, **Chess.com Published Data API**, and **Lichess API**, persisted locally in **IndexedDB** (`Dexie`).

---

## 2. System Architecture & Module Boundaries

The application separates pure domain logic, engine orchestration, external I/O, state, and React UI into cleanly bounded directories:

```text
src/
├── core/
│   ├── chess/
│   │   ├── variationTree.ts    # Immutable MoveNode tree, branching, PGN export
│   │   ├── pgnImport.ts        # PGN/FEN parsing via chess.js + header extraction
│   │   └── eco.ts              # Bundled ECO opening lookup & Book move detection
│   ├── engine/
│   │   ├── types.ts            # EngineConfig, PvLine, EngineEvaluation, EngineStatus
│   │   ├── uciParser.ts        # Parses Stockfish `info` and `bestmove` lines
│   │   ├── stockfishWorker.ts  # Worker loader (hybrid multi-thread / single fallback)
│   │   └── engineClient.ts     # Cancellable UCI command scheduler & crash recovery
│   └── review/
│       ├── types.ts            # MoveClassification, MoveReview, GameReviewSummary
│       ├── winProbability.ts   # CP/Mate -> White Win% & Expected Points Loss
│       ├── classifier.ts       # Brilliant/Great/Best/Miss/Blunder classification rules
│       ├── accuracyAndElo.ts   # Accuracy % (overall + phases) & Estimated Elo
│       ├── coachFeedback.ts    # Deterministic tactical/positional move explanations
│       └── runGameReview.ts    # Batch analyzer orchestrating cache + engineClient
├── services/
│   ├── storage.ts              # Dexie IndexedDB schema (`games`, `evalCache`, `settings`)
│   ├── chessComApi.ts          # Chess.com player archive & monthly game fetcher
│   ├── lichessApi.ts           # Lichess user games NDJSON/PGN fetcher
│   └── sound.ts                # Web Audio / audio sprite move, capture, check, castle cues
├── state/
│   └── useAnalysisStore.ts     # Zustand store coordinating game tree, mode, engine, review
└── ui/
    ├── layout/                 # TopBar, WorkspaceShell, Responsive Panels
    ├── board/                  # AnalysisBoard, EvalBar, MoveBadgeOverlay, TransportControls
    ├── review/                 # ReviewSummaryCard, WinChart, CoachCard, RetryOverlay
    ├── analysis/               # TopLinesPanel, VariationMoveList, EngineSettingsPopover
    ├── play/                   # PlayVsBotPanel
    └── library/                # ImportModal (PGN/FEN/Chess.com/Lichess/Setup), HistoryDrawer
```

### Key Architectural Invariants
1. **Pure `src/core/`**: Zero React, DOM, or IndexedDB imports inside `src/core/chess/` and `src/core/review/`. All review math, tree manipulation, and UCI parsing are deterministic and unit-tested directly.
2. **Single Active Search Invariant**: `engineClient.ts` enforces at most one active Stockfish search at any instant. Starting a new search issues `stop`, waits for `bestmove` (with a 1500ms timeout guard that restarts the worker if hung), and only then issues `position fen ...` + `go depth ...`.
3. **White-Perspective Score Normalization**: Stockfish reports `score cp` and `score mate` from the side-to-move's perspective. `uciParser.ts` immediately flips scores when `turn === 'b'` so every `PvLine` and `EngineEvaluation` in the app is normalized to **White's perspective** (`+` favors White, `-` favors Black).

---

## 3. Core Data Models

### 3.1 Variation Tree (`variationTree.ts`)
`chess.js` manages legal moves and FEN/PGN validation, while `VariationTree` stores branching lines:

```ts
export interface MoveNode {
  id: string;                // Deterministic or UUID per node; root is "root"
  parentId: string | null;
  childrenIds: string[];     // childrenIds[0] is main continuation; [1..] are sidelines
  ply: number;               // 0 for root, 1 for 1. e4, 2 for 1...e5, etc.
  moveNumber: number;        // 1, 1, 2, 2...
  turn: 'w' | 'b';           // Side that PLAYED this move (root has 'b' before White's 1st move)
  san: string;               // Empty "" for root
  uci: string;               // e.g. "e2e4", "e7e8q", empty "" for root
  fen: string;               // Resulting FEN after this move
  comment?: string;
  classification?: MoveClassification;
  winPctAfter?: number;      // White's Win% in resulting position
  winPctLoss?: number;       // Mover's Win% drop on this move
}

export interface VariationTree {
  rootId: string;
  nodes: Record<string, MoveNode>;
  headers: GameHeaders;      // White, Black, WhiteElo, BlackElo, Result, Date, Event, Site, TimeControl
}
```

Supported operations: `createTreeFromPgn`, `createTreeFromFen`, `appendOrFocusMove(tree, parentId, moveInput)` (reuses existing child if SAN matches, otherwise appends a new variation), `promoteVariation`, `deleteVariation`, `getMainLineIds`, `getPathToNode`, and `exportTreeToPgn`.

### 3.2 Engine Evaluation (`engine/types.ts`)

```ts
export interface PvLine {
  multipv: number;           // 1..5
  depth: number;
  seldepth?: number;
  scoreType: 'cp' | 'mate';
  score: number;             // White-normalized centipawns or mate-in-N (+ White mates, - Black mates)
  winPct: number;            // White Win% [0..100] derived from score
  nodes: number;
  nps: number;
  uciMoves: string[];        // UCI moves from current FEN
  sanMoves: string[];        // Converted SAN moves from current FEN
}

export interface EngineEvaluation {
  fen: string;
  targetDepth: number;
  currentDepth: number;
  multiPv: number;
  lines: PvLine[];           // Sorted by multipv ascending (1..N)
  bestMoveUci: string | null;
  ponderUci: string | null;
  isComplete: boolean;
  timestamp: number;
}

export interface EngineSettings {
  depth: number;             // 10..26 (default 18)
  multiPv: number;           // 1..5 (default 5)
  threads: number;           // 1..hardwareConcurrency (auto-clamped to 1 if single-threaded)
  hashMb: number;            // 16 | 32 | 64 | 128 | 256 (default 64)
  reviewDepth: number;       // 12 | 16 | 18 | 20 (default 16)
  showThreat: boolean;
  showArrows: boolean;
  visibleArrowCount: number; // 1..5 (default 3 on board, 5 in panel)
}
```

---

## 4. In-Browser Stockfish Engine Design

### 4.1 Hybrid WASM Loading & Cross-Origin Isolation
- Static Stockfish v19 Lite NNUE worker assets (multi-threaded and single-threaded WASM variants from the `stockfish` npm package) are copied into `public/engine/` during setup/build so Vite serves them cleanly without bundler mangling.
- Vite `server.headers` and `preview.headers` (plus `public/_headers` / `vercel.json` deployment templates) configure:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`
- At worker initialization:
  - If `window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'`, spawn the multi-threaded Lite NNUE worker and configure `setoption name Threads value <threads>`.
  - Otherwise, spawn the single-threaded Lite NNUE worker and clamp effective threads to `1`, showing an informational badge (`Single-Thread WASM`) in the Engine Status Pill.

### 4.2 Live Analysis vs. Batch Review Execution
- **Live Analysis:** Whenever `currentNodeId` changes (and engine is enabled in `analysis` or `review` mode), check `evalCache` in IndexedDB first. If an entry exists with `depth >= settings.depth && multiPv >= settings.multiPv`, display it immediately; otherwise queue a live search via `engineClient`. Progressive `info` updates are throttled (~60ms / `requestAnimationFrame` cadence) before updating Zustand so React never re-renders 100+ times per second.
- **Batch Game Review:** Iterates over the main line's plies (`0..N`), checking `evalCache` for each FEN (`depth >= settings.reviewDepth`, `multiPv >= 2`). Uncached positions are evaluated sequentially with `MultiPV = 2` (needed to distinguish `Great !` single-winning moves from `Best ★`). Supports instant cancellation via an `AbortController` and skips evaluation on known forced/terminal mate positions (`chess.isGameOver()`).

---

## 5. Review Math, Move Classifications, Accuracy & Elo

### 5.1 Centipawn & Mate to Win%
All scores are converted to **White Win%** in `[0, 100]`:
- For centipawn score $cp$ (White perspective):
  $$\text{Win\%}_{\text{White}}(cp) = 50 + 50 \cdot \left(\frac{2}{1 + e^{-0.00368208 \cdot cp}} - 1\right)$$
- For mate in $m$ moves:
  - $m > 0$ (White mates): $100 - \min(0.5, 0.02 \cdot m)$
  - $m < 0$ (Black mates): $\min(0.5, 0.02 \cdot |m|)$
- Mover's Win% is $W_{\text{mover}} = \text{Win\%}_{\text{White}}$ for White, and $100 - \text{Win\%}_{\text{White}}$ for Black.
- **Win% Loss ($\Delta$)** on move $i$ from position $P_{i-1}$ to $P_i$:
  $$\Delta_i = \max\left(0,\; W_{\text{mover}}(\text{best}(P_{i-1})) - W_{\text{mover}}(P_i)\right)$$
  where $\text{best}(P_{i-1})$ is the #1 engine line evaluation prior to the move.

### 5.2 Move Classification Rules (Evaluated in Priority Order)
1. **Book:** Position after the move exists in the bundled ECO opening trie (and `ply <= 24`).
2. **Brilliant (`!!`):**
   - Played move matches engine #1 (or $\Delta \le 1.5$), **and**
   - The mover was not already completely winning before the move ($W_{\text{mover}}(\text{best}) < 90$), **and**
   - The move leaves a non-pawn piece (N/B/R/Q) en prise or sacrifices net material (`materialDelta <= -1` pawn equivalent after immediate legal recapture check) while maintaining equality or advantage ($W_{\text{mover}}(P_i) \ge 45$).
3. **Great (`!`):**
   - Played move is #1 (or $\Delta \le 0.5$), **and**
   - Second-best engine line at $P_{i-1}$ drops Win% by at least $12$ points ($\Delta_2 \ge 12$), meaning it was the *only* move holding/winning the position.
4. **Best (`★`):** Played move UCI equals `bestMoveUci`, or $\Delta \le 0.5$.
5. **Miss:** Before the move, the mover had a decisive winning advantage ($W_{\text{mover}}(\text{best}) \ge 80$ or forced mate) and after the move is no longer clearly winning ($W_{\text{mover}}(P_i) < 65$), yet has not fallen into a losing position ($W_{\text{mover}}(P_i) \ge 40$). (If they dropped below $40$, it is classified as Mistake/Blunder.)
6. **Blunder (`??`):** $\Delta > 20$ (or missed/allowed forced mate flipping from non-losing to mated).
7. **Mistake (`?`):** $10 < \Delta \le 20$.
8. **Inaccuracy (`?!`):** $5 < \Delta \le 10$.
9. **Good:** $2 < \Delta \le 5$.
10. **Excellent:** $0.5 < \Delta \le 2$.

### 5.3 Accuracy % & Phase Breakdown
- **Per-move accuracy:**
  $$A_i = \text{clamp}\left(103.1668 \cdot e^{-0.04354 \cdot \Delta_i} - 3.1669,\; 0,\; 100\right)$$
- **Side Accuracy %:** Arithmetic mean of $A_i$ across all non-Book moves (or all moves if game ended in book) for White and Black, rounded to 1 decimal place.
- **Game Phase Segmentation:**
  - **Opening:** Plies matching Book + up to ply 20 (or until queens are traded / major piece count drops below 12).
  - **Endgame:** Total non-king material on board $\le 26$ points (e.g., $\le$ one queen + one minor/rook pair per side).
  - **Middlegame:** Plies between Opening and Endgame.
  - Each phase reports its own Accuracy % if at least 2 moves were played in that phase.

### 5.4 Estimated Performance Elo
Each player receives a transparent **Estimated Game Rating** (`400`–`2900`):
- Derived from the player's **Accuracy %**, **Average Centipawn Loss (ACPL)** (capped at 150cp per move to prevent mate outliers from skewing), and **blunder/mistake rate**, calibrated onto a logistic-exponential skill curve:
  - ~50% accuracy / ~120 ACPL $\rightarrow$ ~600–800
  - ~70% accuracy / ~55 ACPL $\rightarrow$ ~1200–1400
  - ~80% accuracy / ~35 ACPL $\rightarrow$ ~1650–1850
  - ~90% accuracy / ~18 ACPL $\rightarrow$ ~2200–2400
  - ~95%+ accuracy / <10 ACPL $\rightarrow$ ~2600–2850
- If PGN headers include a valid `WhiteElo` / `BlackElo` for the opponent, the estimate applies a light Bayesian anchor (blending 80% performance score + 20% opponent-context prior, clamped within $\pm 500$ of realistic bounds) and clearly displays *"Estimated from move accuracy & ACPL"* in a tooltip.

### 5.5 Deterministic Coach Feedback (`coachFeedback.ts`)
Generates concise, readable 1–2 sentence feedback per move without an LLM:
- Detects ECO opening name for `Book` moves.
- Detects missed forced mates (*"Missed mate in 3 — `Qh7+` was winning"*).
- Detects hanging pieces / tactical material drops by inspecting captures and legal opponent replies on the best line.
- Formats eval shifts cleanly (*"Blunder (`-3.4`). `Be2` kept you solid; `Nxd4` allows `...Qh4+`"*).

---

## 6. UI/UX Design & Workflows

### 6.1 Visual Direction
- **Modern Dark Chess Studio** theme (`#0F1115` canvas, `#171A21` elevated panels, `#222733` subtle borders, crisp high-contrast typography with tabular numerals for moves, evals, and Elo).
- **Board Themes:** Selectable board palettes (Classic Slate, Walnut Wood, Tournament Green, Midnight Blue) + clean SVG piece styling via `react-chessboard` v5.
- **Responsive Layout:**
  - **Desktop (`>= 1024px`):** Fixed 3-zone grid: `[EvalBar + Board + Transport]` on the left/center (~58% width, height-fitted so board never overflows viewport), `[Mode Tabs + Contextual Panel]` on the right (~42% width, min `380px`).
  - **Mobile/Tablet:** Stacked layout with compact EvalBar, full-width square board, transport bar, and tabbed review/lines sheet below.

### 6.2 Key Mode Workflows
1. **Game Review Mode**
   - Top **Run Review** CTA (or **View Summary** once analyzed) with live progress (`Analyzing move 24 / 68...`) and **Cancel** button.
   - **Summary Card:** Side-by-side White vs. Black player cards showing Accuracy %, Estimated Elo badge, and grid of classification counts (`!!`, `!`, `★`, `?!`, `?`, `??`). Clicking a classification count filters/jumps through moves of that type.
   - **Win% Graph:** Interactive SVG area chart centered at 50% (White advantage above, Black below), with colored markers on mistakes/blunders/brilliancies and a vertical scrubber synced to `currentNodeId`. Clicking any point jumps straight to that move.
   - **Coach Card & Interactive Drills:** Shows the classification badge, plain-English explanation, **Show Best Move** button (animates/highlights engine's #1 line), and **Retry Mistake** button (resets to pre-mistake position and asks the user to find a Good/Best move on the board).
2. **Analysis Mode**
   - **Top 5 Lines Panel:** Displays up to 5 live engine lines with depth badge, eval pill (`+1.42`, `M3`, `-0.35`), and clickable SAN moves (clicking any move in a PV line plays that branch onto the Variation Tree; hovering previews the first move arrow).
   - **Board Arrows:** Color-coded ranked arrows (bright emerald for #1 best move, softer cyan/slate for #2–#5, optional crimson dashed arrow for opponent's threat).
   - **Variation Tree Move List:** Standard two-column move list for the main line with indented inline sidelines, classification icons, comments, and right-click/menu actions (*Promote to Main Line*, *Delete Variation*).
3. **Play vs Engine Mode**
   - Start from the current board position, choose **Play as White / Black**, and pick opponent Elo (`800`–`2800`) or Stockfish Skill (`0`–`20`). Moves are appended as a variation so the user can return to review right after testing a line.
4. **Import & Library Modal/Drawer**
   - **Paste / Upload PGN or FEN** with instant validation and sample famous games (e.g., Immortal Game, Opera Game, Kasparov–Topalov) preloaded for first-time visitors.
   - **Chess.com Lookup:** Enter username → fetches `/pub/player/{username}/games/archives` → loads recent months → select any game to import with headers & clocks.
   - **Lichess Lookup:** Enter username → fetches `https://lichess.org/api/games/user/{username}?max=25&pgnInJson=true&opening=true` (`Accept: application/x-ndjson`) → select any game to import.
   - **Board Setup Editor:** Drag/place pieces, set side to move, castling rights, and en passant square, validate legality, and jump straight into Analysis.
   - **Saved History:** IndexedDB-backed list of imported/analyzed games showing players, result, opening, and cached Accuracy %.

### 6.3 Keyboard Shortcuts
- `ArrowLeft` / `ArrowRight`: Previous / Next move
- `ArrowUp` / `ArrowDown`: Jump to start / end of line (or cycle variations when on a branch point)
- `F`: Flip board orientation
- `Space`: Toggle auto-play moves
- `E`: Toggle live Stockfish analysis on/off

---

## 7. Persistence & Caching (`services/storage.ts`)

Dexie database `ChessAnalysisDB` (version 1):
- `games`: `id` (primary key), `createdAt`, `updatedAt`, `source` (`'pgn' | 'fen' | 'chesscom' | 'lichess' | 'setup'`), `white`, `black`, `result`, `opening`, `treeJson`, `reviewSummaryJson?`
- `evalCache`: `key` (`${fen}::${depth}::${multiPv}`), `fen`, `depth`, `multiPv`, `evaluationJson`, `createdAt` (capped with LRU pruning at e.g. 5,000 entries to prevent unbounded IndexedDB growth)
- `settings`: `id: 'user-settings'`, serialized `EngineSettings` + board theme + sound toggle

---

## 8. Error Handling & Edge Cases

- **Invalid PGN / FEN:** Inline descriptive error banner (e.g., missing kings, illegal move at ply N, malformed PGN tags) without resetting the currently loaded game.
- **Chess.com / Lichess API Failures:** Handles HTTP `404` (user not found), `429` (rate limited with clear wait prompt), and offline/network timeouts gracefully.
- **Stockfish Worker Resilience:**
  - If `SharedArrayBuffer` is unavailable, seamlessly selects single-threaded WASM and disables the Threads > 1 option with an explanatory tooltip.
  - If the worker crashes (`onerror`) or stalls past timeout during `stop`, `engineClient.ts` terminates and respawns the worker, re-applying current UCI `Threads` / `Hash` / `MultiPV` options.
- **Quota / Storage Errors:** Wraps IndexedDB writes in try/catch; if quota is exceeded, prunes oldest `evalCache` entries and retries once, degrading gracefully to in-memory session state if storage is blocked (e.g., private browsing edge cases).
- **Terminal Positions:** Checkmate and stalemate positions bypass Stockfish `go` and immediately synthesize a terminal `EngineEvaluation` (`M0` or `0.00` draw).

---

## 9. Testing Strategy

1. **Unit Tests (`vitest`)**
   - `variationTree.test.ts`: Branching, promoting sidelines, deleting subtrees, path traversal, PGN round-trip export.
   - `uciParser.test.ts`: MultiPV 1–5 parsing, Black-perspective score flipping, mate scores, incomplete vs. `bestmove` completion.
   - `eco.test.ts`: Opening prefix matching and book move boundaries.
   - `winProbability.test.ts` & `classifier.test.ts`: Logistic Win% curve, Brilliant sacrifice detection vs. already-winning guard, Great single-move gap detection, Miss vs. Blunder boundary cases.
   - `accuracyAndElo.test.ts`: Accuracy % bounds (`0–100`), phase segmentation, Elo estimation monotonicity (higher ACPL -> lower Elo).
2. **Integration & Component Tests (`vitest` + `@testing-library/react`)**
   - Mocked Stockfish worker verifying rapid-scrubbing search cancellation (no stale FEN evaluation updates).
   - Mocked Chess.com & Lichess fetch responses verifying game list parsing, error states (`404`/`429`), and import into the store.
   - End-to-end store workflow test: import sample PGN → run mocked Game Review → verify summary accuracy, Elo, and move badges → branch a variation in Analysis mode.
