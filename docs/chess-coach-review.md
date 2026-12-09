# Chess Coach Review
## Feature specification and six-stage implementation guide

**Goal.** After a player reviews a decision, they should understand what their move accomplished or allowed, how another move changes the position, and what to look for in their next game. Every concrete explanation should have a position the player can inspect and a line they can replay.

**Starting point.** The application already stores Stockfish recommendations, continuations and win/loss percentages. This design consumes that analysis. Examples assume standard chess. The types are illustrative TypeScript and the contracts can also be implemented in Rust or another language.

| Stage | Deliverable | First verification |
|---|---|---|
| 1 | Move-review record and verdict | The same mistake gets the same grade for either colour. |
| 2 | One review working from game input to board playback | The player sees why a queen attack fails and how a pawn move prevents mate. |
| 3 | Tactical detectors and evidence selection | Each tactical claim has a legal demonstration. |
| 4 | Coaching for good moves and quiet positions | A sound alternative earns credit and a specific explanation. |
| 5 | Review, compare, retry and game highlights | A player can explore branches and return to the original decision. |
| 6 | Regression fixtures and human calibration | Verdict accuracy, factual correctness and teaching value are measured separately. |

## Stage 1 — Assemble the review and grade the decision

### Read both sides of the decision

A ply is one move by one side. For game ply i, obtain the board immediately before the player moved, the played move, the analysis before the move, the analysis after the move, and the actual game continuation.

| Record | Construction | Meaning |
|---|---|---|
| Recommended branch | Best principal variation from the original board | What the engine recommends |
| Played branch | Played move followed by the principal variation from the resulting board | What the opponent could do |
| Actual branch | Game moves beginning with the played move | What happened |
| Candidate alternatives | Other analyzed first moves from the same original board, if available | Which other choices can be compared or accepted on retry |

Both review branches start at the original board. Prepend the played move exactly once. Compare the actual game and the played branch move by move to find their common prefix. A four-ply sequence should be described as having occurred only when all four plies match the game.

Validate the game position and first move before grading. Replay each subsequent move legally. If a continuation is truncated or corrupt, retain its valid prefix and suppress any claim that depends on the missing suffix. Store the starting position and game history so repetition can be assessed. A PGN ending by resignation or timeout has a recorded result that can differ from the evaluation on the board.

### Normalize the percentage once

Identify the metric, its scale, and the colour whose chances it describes. Persist that information at the analysis boundary. Use percentage points for score differences.

| Supplied metric | Mover-relative score |
|---|---|
| Win, draw and loss percentages | Use the mover's win percentage plus half the draw percentage. |
| Win and loss with draws represented by the remainder | Derive draw as 100 minus win minus loss, then use the preceding rule. |
| Complementary, two-sided winning-chances percentages | Use the percentage for the mover and calibrate verdicts on that scale. |
| Raw win probability with draws possible and unknown | Obtain an explicit mover-relative win value for both branches. Subtracting the opponent's win probability from 100 would include draws. |

Example for Black: recommended W/D/L of 35/50/15 gives 60 expected points per 100 games. After Black's actual move, White has 40/45/15. Black therefore has 15/45/40 and 37.5 expected points. The decision cost **22.5 percentage points**. Normalize before subtracting and retain full precision until display.

### Contract

```ts
type Branch = "played" | "recommended";
type Metric = "expectedPointsPct" | "winningChancesPct" | "winPct";
type Verdict = "forced" | "best" | "good" | "inaccuracy"
             | "mistake" | "blunder" | "unrated";

interface ReviewLine {
  movesUci: string[];
  scorePct?: number;       // Original mover's perspective.
  mateInMoves?: number;    // Positive means mate for the original mover.
}

interface Evidence {
  branch: Branch;
  ply: number;             // 0 = original board, 1 = after first move.
  squares: string[];
  arrows: Array<{ from: string; to: string }>;
}

interface CoachClaim {
  theme: string;
  templateId: string;
  facts: Record<string, string | number>;
  evidence: Evidence[];
}

interface MoveReview {
  gameId: string;
  gamePly: number;         // Zero-based index into game moves.
  positionBeforeFen: string;
  playedMoveUci: string;
  actualReplyUci?: string;
  actualPrefixPlies: number;
  branches: Record<Branch, ReviewLine>;
  alternatives: ReviewLine[];
  metric: Metric;
  lossPctPoints?: number;
  verdict: Verdict;
  scoreConflict: boolean;
  primaryClaim?: CoachClaim;
  alternativeClaim?: CoachClaim;
  analysisRevision: string;
  reviewVersion: string;
}
```

Use UCI coordinates for identity, including promotion suffixes. Generate SAN for the board on which each move is played. Store branch moves independently of text so navigation and translations reuse the same evidence.

### Verdict decision table

Evaluate from the top down. The numeric bands are suggested starting values for expected-points loss. They require calibration on your games. They are independent of any commercial site's grading formula.

| Condition | Result |
|---|---|
| Invalid root or illegal played move | Skip this review and record an input error. |
| One legal move | Forced |
| Played move equals the valid top recommendation | Best |
| Required scores missing or incomparable | Unrated; factual commentary can still appear. |
| Played score materially exceeds recommended score | Mark score conflict, record the raw difference, withhold adverse grading and superiority claims. |
| Loss under 3 percentage points | Good |
| Loss from 3 to under 8 | Inaccuracy |
| Loss from 8 to under 18 | Mistake |
| Loss of at least 18 | Blunder |

Set a configurable score-conflict tolerance from observed variation in your data. Inside that tolerance, clamp negative loss to zero. When both branches start with the same move, retain any disagreement for diagnostics and assign zero decision loss. Keep forced-mate data structured so an exact mating claim never depends on a rounded percentage. Missing scores can coexist with a verified mate comment.

For the current engine output, compute mover-relative Expected Points (`0–100`) from Stockfish 19 `UCI_ShowWDL` probabilities with human-calibration temperature scaling (`T = 1.8`, falling back to the centipawn/mate logistic curve when WDL is unavailable). Standard loss bands on this scale are: `<= 0.5` best, `< 2` excellent, `2–5` good, `5–10` inaccuracy, `10–20` mistake, and `>= 20` blunder. Treat a non-top move as `best` when the resulting position's centipawn score matches the top line's centipawn score, or when its MultiPV line at equal or greater depth matches the top line's score and the post-move loss stays within `5` percentage points (so deeper post-move refutations are not masked by shallow MultiPV noise).

Reserve **Miss** for failing to punish an opponent's blunder or missing a concrete winning tactic/forced mate (`>= 10` percentage points lost, or breaking a short forced mate) while remaining equal or better (`afterMoverWin >= 40%`). When a move ruins the position into a clear loss (`afterMoverWin < 30–35%` with `>= 18` points lost, or walking into a forced mate), classify it as a **Blunder** even if a tactic was also missed.

Do not apply global centipawn caps or separate losing-position centipawn overrides: human-calibrated Expected Points naturally compress evaluation changes in already-lost or already-crushing positions without overriding the unified loss bands. Calibrate these bands against human-reviewed games.

**Acceptance.** Cover both colours, score orientation, exact threshold boundaries, forced moves, equal candidates, contradictory scores, unavailable scores and terminal positions.

## Stage 2 — Deliver one complete coaching card

Use the position after **1.e4 e5 2.Bc4 Nc6 3.Qh5**, with Black to move. The game continues **3...Nf6 4.Qxf7#**. Use **3...g6** as a known defensive comparison in the fixture. Ranking and numeric grading in production come from the supplied analysis.

| Branch and ply | Board fact | Visual or action |
|---|---|---|
| Played, 1 | The knight on f6 attacks h5. | Highlight the knight and the attacked queen. |
| Played, 2 | The queen on f7 gives mate. The bishop on c4 protects f7. | Highlight f7 and draw c4–f7. |
| Recommended, 1 | The pawn on g6 attacks h5 and occupies the queen's route to f7. | Highlight g6 and the interrupted diagonal. |

**Coach card**

> Your knight attacked the queen, but White had mate in one.
>
> White played **Qxf7#**. Your king couldn't capture the queen because the bishop on c4 protected f7.
>
> **Try 3...g6.** The pawn attacks the queen and blocks its path to f7.

**Implementation sequence**

1. Load the original game through the normal game loader. Derive the original board by replay, so the fixture exercises the same indexing as production.
2. Replay both branches and verify the facts above. Populate a structured claim with the branch, ply, targets and supporting squares.
3. Render the headline and the two actions, **Show why** and **Compare**. Keep the recommendation hidden during retry.
4. Change the actual game continuation to **4.Qe2** after the same knight move. Keep the punishment branch **4.Qxf7#**. The comment should now say “White could have played Qxf7#.”
5. Run the second case with no actual reply recorded. Describe the opportunity conditionally and avoid claiming that White missed it.

**Acceptance.** The underlying decision receives the same assessment in both completed games. The wording reflects what White actually played. Switching branches resets the board before animating a different first move.

## Stage 3 — Detect and explain tactics

### Replay once, then inspect the evidence

Create one sequence of board snapshots per branch. At each ply capture the moving side, move, piece, source, destination, captured piece and capture square, check and mate flags, and material totals. Obtain square attackers, defenders and legal replies on demand. A pinned piece may attack a square in a geometric sense while its capture there is illegal. King movement and checks belong to the chess rules library.

### Detector catalogue

| Detector | Evidence required | Common false positive to test |
|---|---|---|
| Allows or finds mate | Legal continuation reaches checkmate. If only a mate score exists, describe the engine finding; display a mating sequence only when available. | A checking sequence ends before mate. |
| Wins material | Identify captures, recaptures and net material change from the root at a settled point. Name the pieces exchanged. | A line ends just before an obvious recapture. |
| Leaves a piece hanging | The opponent can legally take the piece and retain a material benefit in the demonstrated line. Check for immediate compensation and mating threats before blaming the move. | A deliberate sacrifice gives the player forced mate. |
| Creates a fork | One piece attacks two targets. The line shows the practical consequence after the reply. | Two targets are attacked, but the forking piece is captured immediately. |
| Removes a defender | A piece previously defended the relevant target. Its departure permits a concrete tactic on that target. | Another defender still makes the capture unsound. |
| Finds a defence | Identify a concrete threat and show how the move blocks it, removes its attacker, protects the target or creates a stronger forcing response. | The alternative seems to protect a target, but the original tactic still works. |

To evaluate material, record what each side lost over the full exchange. A rook for a bishop supports “wins the exchange.” A lone capture followed by a truncated forcing sequence supports “captures the rook in this line” only if the move actually captures it. Defer a final profit claim. In particular, a higher material count immediately before a forced mate has little instructional value.

### Select a primary claim

1. Gather candidate claims from the detectors. Reject any whose evidence points outside the verified prefix.
2. Prefer a demonstrated mating consequence, then a concrete tactical consequence that distinguishes the choices.
3. Combine cause and consequence when they share evidence. “Moving your bishop gives the knight access to d2, where it forks your king and rook” explains one decision.
4. Prefer the shortest line that shows the important consequence. Keep the rest of the engine variation available on demand.
5. Use conditional language beyond the actual game's matching prefix. Reserve “only move” for one legal move or adequate analysis of all relevant alternatives. A single principal variation supplies one demonstration.
6. Fall back to a factual line when no specific detector succeeds. Reviewers should be able to inspect which detector and evidence produced each sentence.

Start with deterministic templates. Give each template explicit required fields and grammatical variants for played and hypothetical continuations. An optional language model may later rephrase a verified claim for different reading levels. Keep board moves, squares, verdicts and arrows under application control and fall back to the template if a rewrite introduces new facts.

**Acceptance.** Each detector has positive, near-miss and counterexample fixtures. Each published claim points to a board state where the user can verify it.

## Stage 4 — Coach good moves and quiet positions

Give sound moves the same explanatory care as mistakes. Begin with features whose changes are visible on the board.

| Feature | Detection | Suitable explanation |
|---|---|---|
| Open file | After the move a rook occupies a file containing no pawns of either colour. | “Rd1 puts your rook on the open d-file.” If the line later shows entry on d7, add that continuation. |
| Development | A previously unmoved minor piece leaves its starting square. Use history to establish first development. | Name the piece, destination and a relevant square it now influences. |
| Passed pawn | The pawn has no opposing pawn ahead on its own or adjacent files. Compare before and after. | Name the pawn that became passed and identify the exchange that created it. |
| Active endgame king | The continuation shows a concrete target or entry square reached by the king. | “Your king reaches e5 and attacks the pawn on d6.” |
| Defensive decision | The played move prevents a demonstrated tactical resource available after another analyzed choice. | Show the threatened move, what it targets and the defensive change. |

Use three degrees of detail. A board feature alone supports a description. A continuation using the feature supports a demonstration. A comparison with a credible alternative can explain why the choice mattered. Choose the strongest statement supported by the available evidence.

When two moves score similarly, describe the player's choice first and offer the other under **Compare**. For beginners, explain a term using its consequence. For experienced players, surface the critical variation earlier and allow immediate candidate comparison. Keep the underlying evidence identical.

**Acceptance.** Include a good defence, two near-equal moves with different ideas, a strategic improvement used later in a line and a quiet best move whose purpose is uncertain. The last case should produce a short factual card.

## Stage 5 — Build the player experience

### Screen behaviour

| Action | Initial board | What the user sees |
|---|---|---|
| Select a move | Position after the selected game move | Verdict, headline and available actions |
| Show why | Original position before the selected move | Played move, best response and shortest evidence sequence |
| Compare | Same original position | Recommended branch and its explanatory card |
| Retry | Same original position, mover to play | Interactive board with solution, arrows, score hints and revealing move-list entries hidden |
| Return to game | Selected game position | Original move and game navigation restored |
| Next key moment | Next selected original game decision | Fresh card, branch cursor and annotations |

Track the selected game ply separately from the active branch and its playback ply. Bind arrows to the active branch and exact ply. On navigation, cancel outstanding animations or asynchronous commentary updates for the previous selection.

### Retry outcomes

- **Known strong move.** Accept the top move or any analyzed alternative inside the configured tolerance. Explain the chosen move where evidence exists.
- **Known weaker move.** Show its assessed consequence, then let the player retry or compare.
- **Legal, unassessed move.** Acknowledge the legal attempt and offer the existing analyzed choices. An unassessed choice has no verified grade.
- **Illegal move.** Keep the original board and let the player try again.

### Game summary and storage

Rank moments by significance and explanatory value. Group a tactic and its forced consequences under the decision that allowed it. Include a successful defensive or tactical decision when available. Keep every ply accessible in the move list even when highlights omit routine moves.

Key cached reviews by game identity, game revision, game ply, analysis revision and review version. Include detector, metric and threshold changes in the review version. Save a completed record atomically so a refreshed analysis cannot display old arrows with new commentary. On long games, the selected move can be reviewed first and the summary completed once all candidate moments are available.

**Acceptance.** Play both branches, switch during an animation, retry an alternative, visit another move and return. Confirm that every board, arrow, move label and coach sentence corresponds to the active position.

## Stage 6 — Verify chess accuracy and calibrate teaching quality

### Automated fixture suite

| Group | Minimum cases |
|---|---|
| Score normalization | Both colours, draw-heavy position, 0–1 versus 0–100 conversion, Black score example, exact grading boundaries and same-move score disagreement |
| Legal replay | Castling, en passant, promotion and underpromotion, checkmate, stalemate, pins and repetition with history |
| Tactical truth | Real and harmless fork, immediate recapture, sacrifice with compensation, intermediate check and truncated exchange |
| Language | Played punishment, missed punishment, partial prefix match, absent actual reply, multiple good moves and unsupported uniqueness |
| Navigation | Correct SAN and move number for either colour, branch reset, evidence at the right ply, retry hides every solution hint |
| Data recovery | Missing post-move analysis, incomplete variation, mismatched positions and an obsolete cached review |

For each fixture, store the original game prefix or FEN plus necessary history, the branch data, expected verdict or range, required facts, forbidden claims and expected evidence positions. Test structured facts before final text. Keep a small set of wording tests for distinctions such as “played,” “could have played” and “only.”

### Human calibration

1. Select games from the intended audience with both colours, varied skill levels, tactics, quiet positions and endgames. Keep a held-out set for release checks.
2. Ask a coach or strong player to grade three things independently: factual truth, relevance to the decision, and usefulness for the next game.
3. Compare human severity judgments against your initial score bands. Inspect examples near each threshold. Freeze the chosen metric and thresholds before scoring the held-out set.
4. Track each detector's factual error rate and coverage. Review frequent generic comments to identify the next detector worth building.
5. Collect usability feedback on whether a player can find and play the demonstrated idea from the original board. A clear verdict with an incomprehensible line still needs work.

**Release gate.** All displayed continuations replay legally. Every annotation matches its evidence position. The regression set contains zero known false mate, material-win or uniqueness claims. Missing inputs degrade gracefully. Report human-reviewed factual accuracy and explanation coverage separately, with the sample size for each.

## Delivery checklist

- [ ] **Stage 1:** Produce mover-relative scores, two branches and a versioned review record.
- [ ] **Stage 2:** Ship the mate example and its missed-punishment variant through the real screen.
- [ ] **Stage 3:** Add tactical detectors one at a time, with counterexamples for each.
- [ ] **Stage 4:** Add sound alternatives, quiet features and evidence-based wording fallbacks.
- [ ] **Stage 5:** Complete branch navigation, retry, highlights and cache invalidation.
- [ ] **Stage 6:** Pass the regression suite and record results on a held-out coach-reviewed sample.

The first milestone is one decision a player can understand and verify in a few clicks. Once that path works, each added detector expands coverage through the same data contract, UI and testing process.

## Public product references

Chess.com's help articles provide examples of the review experience. The detector definitions and initial numerical bands in this guide are proposed implementation choices for this application.

- [Game Review overview](https://support.chess.com/en/articles/8584089-how-does-game-review-work)
- [Move classifications and expected points](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc)
- [Coach arrows and highlighted squares](https://support.chess.com/en/articles/17665907-what-do-the-colored-arrows-in-game-review-mean)
