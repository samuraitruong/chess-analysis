import { Chess } from 'chess.js';
import { getLocale, type SupportedLocale } from '../../i18n';
import type { MoveClassification } from '../chess/types';
import type { GamePhase } from './types';

export interface MoveMotifs {
  isCheckmate: boolean;
  isCheck: boolean;
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
  winsMaterial: boolean;
  isFork: boolean;
  isTacticalWin: boolean;
  isDevelopment: boolean;
  isEarlyQueenMove: boolean;
  isEndgameKingActivation: boolean;
  isPassedPawnPush: boolean;
  isOpenFileRook: boolean;
}

export interface HangingPieceInfo {
  pieceName: string;
  square: string;
}

export interface CoachInput {
  classification: MoveClassification;
  san: string;
  bestSan: string | null;
  bestReplySan: string | null;
  evalAfterDisplay: string;
  openingName: string | null;
  bestScoreTypeBefore: 'cp' | 'mate';
  bestScoreBefore: number;
  afterScoreType?: 'cp' | 'mate';
  afterScore?: number;
  bestMoverWin?: number;
  afterMoverWin?: number;
  secondGap?: number | null;
  ply?: number;
  phase?: GamePhase;
  bestLineSan?: string[];
  replyLineSan?: string[];
  bestLineTacticalWin?: boolean;
  replyLineTacticalWin?: boolean;
  hangingPiece?: HangingPieceInfo | null;
  weakenedKingShield?: boolean;
  playedMotifs?: MoveMotifs;
  bestMotifs?: MoveMotifs;
  replyMotifs?: MoveMotifs;
  legalMoveCount?: number;
  actualReplyUci?: string | null;
  bestReplyUci?: string | null;
  removedDefenderTarget?: string | null;
  locale?: SupportedLocale;
}

const PIECE_WORTH: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_LABELS: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

function isCenterSquare(sq: string): boolean {
  const file = sq[0];
  const rank = Number(sq[1]);
  return file >= 'c' && file <= 'f' && rank >= 3 && rank <= 6;
}

function isPassedPawnAt(chess: Chess, square: string, color: 'w' | 'b'): boolean {
  const fileIdx = 'abcdefgh'.indexOf(square[0]);
  const rank = Number(square[1]);
  if (fileIdx < 0) return false;
  const board = chess.board();
  const enemy = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    const chessRank = 8 - r;
    const isAhead = color === 'w' ? chessRank > rank : chessRank < rank;
    if (!isAhead) continue;
    for (let f = Math.max(0, fileIdx - 1); f <= Math.min(7, fileIdx + 1); f++) {
      const cell = board[r][f];
      if (cell && cell.type === 'p' && cell.color === enemy) {
        return false;
      }
    }
  }
  return color === 'w' ? rank >= 5 : rank <= 4;
}

/** Inspect a UCI move from `fenBefore` to detect tactical and positional motifs. */
export function detectMoveMotifs(
  fenBefore: string,
  uciMove: string | null,
  ply = 16,
  phase: GamePhase = 'middlegame'
): MoveMotifs {
  const empty: MoveMotifs = {
    isCheckmate: false,
    isCheck: false,
    isCapture: false,
    isPromotion: false,
    isCastle: false,
    winsMaterial: false,
    isFork: false,
    isTacticalWin: false,
    isDevelopment: false,
    isEarlyQueenMove: false,
    isEndgameKingActivation: false,
    isPassedPawnPush: false,
    isOpenFileRook: false,
  };
  if (!uciMove || uciMove.length < 4) return empty;

  try {
    const chess = new Chess(fenBefore);
    const moverColor = chess.turn();
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
    const moved = chess.move({ from, to, promotion });
    if (!moved) return empty;

    const isCheckmate = chess.isCheckmate();
    const isCheck = chess.inCheck();
    const isCapture = Boolean(moved.captured);
    const isPromotion = Boolean(moved.promotion);
    const isCastle = moved.flags.includes('k') || moved.flags.includes('q');

    const capturedWorth = moved.captured ? PIECE_WORTH[moved.captured] ?? 0 : 0;
    const movedWorth = PIECE_WORTH[moved.piece] ?? 0;

    const oppRecaptures = chess.moves({ verbose: true }).filter((m) => m.to === to && m.captured);
    const winsMaterial =
      isCapture &&
      (capturedWorth > movedWorth || (capturedWorth >= 1 && oppRecaptures.length === 0));

    let isFork = false;
    const fenParts = chess.fen().split(' ');
    fenParts[1] = moverColor;
    fenParts[3] = '-';
    try {
      const probe = new Chess(fenParts.join(' '));
      const attackedValuableTargets = probe
        .moves({ square: to as Parameters<Chess['moves']>[0]['square'], verbose: true })
        .filter((m) => m.captured && (PIECE_WORTH[m.captured] ?? 0) >= 3);
      const uniqueTargets = new Set(attackedValuableTargets.map((m) => m.to));
      const rawFork = uniqueTargets.size >= 2 || (isCheck && uniqueTargets.size >= 1);
      // Avoid false-positive fork if the forking piece can be captured immediately for free
      isFork = rawFork && (oppRecaptures.length === 0 || winsMaterial);
    } catch {
      isFork = false;
    }

    const backRank = moverColor === 'w' ? '1' : '8';
    const isDevelopment =
      phase === 'opening' &&
      (moved.piece === 'n' || moved.piece === 'b') &&
      from[1] === backRank &&
      to[1] !== backRank;
    const isEarlyQueenMove = phase === 'opening' && ply <= 12 && moved.piece === 'q';
    const isEndgameKingActivation =
      phase === 'endgame' && moved.piece === 'k' && !isCastle && isCenterSquare(to);
    const isPassedPawnPush =
      moved.piece === 'p' && !isPromotion && isPassedPawnAt(chess, to, moverColor);

    const fileIdx = 'abcdefgh'.indexOf(to[0]);
    const isOpenFileRook =
      moved.piece === 'r' &&
      fileIdx >= 0 &&
      chess.board().every((row) => row[fileIdx]?.type !== 'p');

    const isTacticalWin = isCheckmate || isFork || isPromotion || winsMaterial;
    return {
      isCheckmate,
      isCheck,
      isCapture,
      isPromotion,
      isCastle,
      winsMaterial,
      isFork,
      isTacticalWin,
      isDevelopment,
      isEarlyQueenMove,
      isEndgameKingActivation,
      isPassedPawnPush,
      isOpenFileRook,
    };
  } catch {
    return empty;
  }
}

/**
 * Compute Static Exchange Evaluation (SEE) on `square` for the side to move in `chess`:
 * returns the net material gain (>= 0) achievable by initiating captures on `square`.
 */
export function computeSquareSee(chess: Chess, square: string, depth = 0): number {
  if (depth >= 8) return 0;
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === square && m.captured);
  if (captures.length === 0) return 0;

  captures.sort((a, b) => {
    const wa = a.piece === 'k' ? 100 : (PIECE_WORTH[a.piece] ?? 0);
    const wb = b.piece === 'k' ? 100 : (PIECE_WORTH[b.piece] ?? 0);
    if (wa !== wb) return wa - wb;
    const pa = a.promotion ? (PIECE_WORTH[a.promotion] ?? 0) : 0;
    const pb = b.promotion ? (PIECE_WORTH[b.promotion] ?? 0) : 0;
    return pb - pa;
  });

  const bestCapture = captures[0];
  if (!bestCapture.captured) return 0;
  const capturedWorth = PIECE_WORTH[bestCapture.captured] ?? 0;
  const promoGain = bestCapture.promotion ? (PIECE_WORTH[bestCapture.promotion] ?? 0) - 1 : 0;

  const next = new Chess(chess.fen());
  const played = next.move({
    from: bestCapture.from,
    to: bestCapture.to,
    promotion: bestCapture.promotion,
  });
  if (!played) return 0;

  const opponentSee = computeSquareSee(next, square, depth + 1);
  return Math.max(0, capturedWorth + promoGain - opponentSee);
}

/**
 * Simulate up to `maxPlies` of a Stockfish PV from `fenBefore` to detect whether the line
 * wins material (`>= 2` pawns after SEE settling) or forces checkmate.
 */
export function detectLineTacticalWin(
  fenBefore: string,
  pvUciMoves: string[],
  moverTurn: 'w' | 'b',
  maxPlies = 6
): boolean {
  if (pvUciMoves.length === 0) return false;
  try {
    const chess = new Chess(fenBefore);
    let netForMover = 0;
    let lastTo: string | null = null;
    let lastMoverSide: 'w' | 'b' | null = null;

    for (const uci of pvUciMoves.slice(0, maxPlies)) {
      if (uci.length < 4) break;
      const side = chess.turn();
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!m) break;
      lastTo = m.to;
      lastMoverSide = side;
      if (chess.isCheckmate() && side === moverTurn) return true;
      const gain =
        (m.captured ? PIECE_WORTH[m.captured] ?? 0 : 0) +
        (m.promotion ? (PIECE_WORTH[m.promotion] ?? 0) - 1 : 0);
      netForMover += side === moverTurn ? gain : -gain;
    }

    let settledNet = netForMover;
    if (lastMoverSide === moverTurn && lastTo) {
      settledNet -= computeSquareSee(chess, lastTo);
    }
    return settledNet >= 2;
  } catch {
    return false;
  }
}

/**
 * Detect if `moverTurn` left a non-pawn piece hanging after their move, using SEE and
 * accounting for material captured by `playedUci` on the destination square.
 */
export function detectHangingPieceAfterMove(
  fenAfter: string,
  moverTurn: 'w' | 'b',
  fenBefore?: string,
  playedUci?: string,
  bestReplyUci?: string | null
): HangingPieceInfo | null {
  try {
    const chess = new Chess(fenAfter);
    if (chess.turn() === moverTurn) return null;
    const oppCaptures = chess.moves({ verbose: true }).filter((m) => m.captured);
    if (oppCaptures.length === 0) return null;

    let playedTo: string | null = null;
    let initialCapturedWorth = 0;
    if (fenBefore && playedUci && playedUci.length >= 4) {
      try {
        const beforeChess = new Chess(fenBefore);
        const moved = beforeChess.move({
          from: playedUci.slice(0, 2),
          to: playedUci.slice(2, 4),
          promotion: playedUci.length > 4 ? playedUci[4] : undefined,
        });
        if (moved) {
          playedTo = moved.to;
          initialCapturedWorth = moved.captured ? (PIECE_WORTH[moved.captured] ?? 0) : 0;
        }
      } catch {
        // Ignore invalid optional context and fall back to static check on fenAfter
      }
    }

    const targets = new Map<string, string>();
    for (const cap of oppCaptures) {
      if (!cap.captured || cap.captured === 'p' || cap.captured === 'k') continue;
      if (!targets.has(cap.to)) {
        targets.set(cap.to, cap.captured);
      }
    }
    if (targets.size === 0) return null;

    const replyTo = bestReplyUci && bestReplyUci.length >= 4 ? bestReplyUci.slice(2, 4) : null;
    let bestCandidate: {
      effectiveLoss: number;
      targetWorth: number;
      matchesReply: boolean;
      pieceName: string;
      square: string;
    } | null = null;

    for (const [sq, capturedType] of targets) {
      const targetWorth = PIECE_WORTH[capturedType] ?? 0;
      const seeLoss = computeSquareSee(chess, sq);
      const effectiveLoss = sq === playedTo ? seeLoss - initialCapturedWorth : seeLoss;
      if (effectiveLoss < 2) continue;

      const matchesReply = replyTo === sq;
      const candidate = {
        effectiveLoss,
        targetWorth,
        matchesReply,
        pieceName: PIECE_LABELS[capturedType] ?? 'piece',
        square: sq,
      };
      if (
        !bestCandidate ||
        (candidate.matchesReply && !bestCandidate.matchesReply) ||
        (candidate.matchesReply === bestCandidate.matchesReply &&
          (candidate.effectiveLoss > bestCandidate.effectiveLoss ||
            (candidate.effectiveLoss === bestCandidate.effectiveLoss &&
              candidate.targetWorth > bestCandidate.targetWorth)))
      ) {
        bestCandidate = candidate;
      }
    }

    return bestCandidate
      ? { pieceName: bestCandidate.pieceName, square: bestCandidate.square }
      : null;
  } catch {
    return null;
  }
}

/** Detect if a middlegame pawn push weakened the pawn shield in front of a castled king. */
export function detectWeakenedKingShield(
  fenBefore: string,
  uciMove: string,
  turn: 'w' | 'b',
  phase: GamePhase
): boolean {
  if (phase !== 'middlegame' || uciMove.length < 4) return false;
  try {
    const chess = new Chess(fenBefore);
    const from = uciMove.slice(0, 2);
    const piece = chess.get(from as Parameters<Chess['get']>[0]);
    if (!piece || piece.type !== 'p' || piece.color !== turn) return false;
    const homeRank = turn === 'w' ? '2' : '7';
    if (from[1] !== homeRank) return false;

    const kingSquare = chess
      .board()
      .flat()
      .find((c) => c && c.type === 'k' && c.color === turn)?.square;
    if (!kingSquare) return false;

    const kingsideCastled = kingSquare[0] >= 'g' && from[0] >= 'f';
    const queensideCastled = kingSquare[0] <= 'c' && from[0] <= 'c';
    return kingsideCastled || queensideCastled;
  } catch {
    return false;
  }
}

/**
 * Detect whether moving from `from` removed a defender of a friendly piece that the
 * opponent's reply immediately captures.
 */
export function detectRemovedDefender(
  fenBefore: string,
  playedUci: string,
  replyUci: string | null
): string | null {
  if (!replyUci || playedUci.length < 4 || replyUci.length < 4) return null;
  try {
    const before = new Chess(fenBefore);
    const from = playedUci.slice(0, 2);
    const after = new Chess(fenBefore);
    const moved = after.move({
      from,
      to: playedUci.slice(2, 4),
      promotion: playedUci.length > 4 ? playedUci[4] : undefined,
    });
    if (!moved) return null;

    const replyTo = replyUci.slice(2, 4);
    const targetBefore = before.get(replyTo as Parameters<Chess['get']>[0]);
    if (!targetBefore || targetBefore.color !== moved.color) return null;

    const replyMove = after.move({
      from: replyUci.slice(0, 2),
      to: replyTo,
      promotion: replyUci.length > 4 ? replyUci[4] : undefined,
    });
    if (!replyMove || !replyMove.captured) return null;

    const afterRecaptures = after.moves({ verbose: true }).filter((m) => m.to === replyTo && m.captured);
    if (afterRecaptures.length > 0) return null;

    return `${PIECE_LABELS[targetBefore.type] ?? 'piece'} on ${replyTo}`;
  } catch {
    return null;
  }
}

function pickVariant(variants: string[], ply = 1): string {
  return variants[Math.abs(ply) % variants.length];
}

function formatLineSnippet(sans: string[] | undefined, maxMoves = 3): string | null {
  if (!sans || sans.length === 0) return null;
  return sans.slice(0, maxMoves).join(' ');
}

function describePlayedHighlight(motifs?: MoveMotifs): string | null {
  if (!motifs) return null;
  if (motifs.isCheckmate) return 'delivers checkmate';
  if (motifs.isFork) return 'creates a decisive fork';
  if (motifs.winsMaterial) return 'scores a tactical material win';
  if (motifs.isPromotion) return 'promotes a pawn decisively';
  if (motifs.isCastle) return 'castles the king to safety and connects the rooks';
  if (motifs.isEndgameKingActivation) return 'activates the king toward the center for the endgame';
  if (motifs.isPassedPawnPush) return 'pushes a dangerous passed pawn';
  if (motifs.isOpenFileRook) return 'places a rook on an open file';
  if (motifs.isDevelopment) return 'develops a minor piece toward the center';
  if (motifs.isCheck) return 'seizes the initiative with check';
  return null;
}

function describeMissedChance(
  bestSan: string | null,
  motifs?: MoveMotifs,
  bestLineTacticalWin?: boolean,
  bestLineSan?: string[]
): string {
  if (!bestSan) return 'a winning chance';
  const snippet = formatLineSnippet(bestLineSan, 3);
  const lineText = snippet && snippet !== bestSan ? `${bestSan} (${snippet})` : bestSan;
  if (motifs?.isCheckmate) return `a forced checkmate with ${lineText}`;
  if (motifs?.isFork) return `a tactical fork with ${lineText}`;
  if (motifs?.winsMaterial || bestLineTacticalWin) return `a tactical win with ${lineText}`;
  if (motifs?.isPromotion) return `a winning promotion with ${lineText}`;
  return `a winning chance with ${lineText}`;
}

function describeAllowedReply(
  replySan: string,
  motifs?: MoveMotifs,
  replyLineTacticalWin?: boolean,
  replyLineSan?: string[],
  actualReplyUci?: string | null,
  bestReplyUci?: string | null
): string {
  const snippet = formatLineSnippet(replyLineSan, 3);
  const lineText = snippet && snippet !== replySan ? `${replySan} (${snippet})` : replySan;
  const actuallyPlayed = Boolean(actualReplyUci && bestReplyUci && actualReplyUci === bestReplyUci);
  const hadOtherActualReply = Boolean(actualReplyUci && bestReplyUci && actualReplyUci !== bestReplyUci);

  if (actuallyPlayed) {
    if (motifs?.isCheckmate) return `your opponent played ${replySan} for checkmate`;
    if (motifs?.isFork) return `your opponent played the fork ${lineText}`;
    if (motifs?.winsMaterial || replyLineTacticalWin) return `your opponent won material with ${lineText}`;
    return `your opponent punished it with ${lineText}`;
  }
  if (hadOtherActualReply) {
    if (motifs?.isCheckmate) return `your opponent could have played ${replySan} for checkmate`;
    if (motifs?.isFork) return `your opponent could have played the fork ${lineText}`;
    if (motifs?.winsMaterial || replyLineTacticalWin) return `your opponent could have won material with ${lineText}`;
    return `your opponent could have played ${lineText}`;
  }

  if (motifs?.isCheckmate) return `allows checkmate with ${lineText}`;
  if (motifs?.isFork) return `allows a tactical fork with ${lineText}`;
  if (motifs?.winsMaterial || replyLineTacticalWin) return `runs into a tactical win with ${lineText}`;
  if (motifs?.isTacticalWin) return `runs into a tactical reply with ${lineText}`;
  if (motifs?.isCheck) return `allows ${lineText} with check`;
  return `runs into ${lineText}`;
}

/** Generate experience-level, Stockfish-backed coach commentary for a classified move. */
export function generateCoachFeedback(input: CoachInput): string {
  const {
    classification,
    san,
    bestSan,
    bestReplySan,
    evalAfterDisplay,
    openingName,
    bestScoreTypeBefore,
    afterScoreType,
    bestMoverWin,
    afterMoverWin,
    secondGap,
    ply = 1,
    playedMotifs,
    bestMotifs,
    replyMotifs,
    bestLineSan,
    replyLineSan,
    bestLineTacticalWin,
    replyLineTacticalWin,
    hangingPiece,
    weakenedKingShield,
    legalMoveCount,
    actualReplyUci,
    bestReplyUci,
    removedDefenderTarget,
    locale = getLocale(),
  } = input;

  if (locale === 'vi') {
    if (legalMoveCount === 1) {
      return `${san} là nước đi hợp lệ duy nhất trong thế cờ này (${evalAfterDisplay}).`;
    }
    const viReply = bestReplySan
      ? actualReplyUci && bestReplyUci && actualReplyUci === bestReplyUci
        ? `đối thủ đã trừng phạt bằng ${bestReplySan}`
        : actualReplyUci && bestReplyUci && actualReplyUci !== bestReplyUci
          ? `đối thủ có thể đã chơi ${bestReplySan}`
          : `cho phép đối thủ đi ${bestReplySan}`
      : null;

    switch (classification) {
      case 'book':
        return openingName
          ? `${san} là nước đi lý thuyết chuẩn trong ${openingName}.`
          : `${san} tuân theo lý thuyết khai cuộc chuẩn.`;
      case 'brilliant':
        return `${san} là nước thí quân thiên tài (${evalAfterDisplay}), tạo ra thế tấn công quyết định.`;
      case 'great':
        return `${san} là nước đi duy nhất giữ vững lợi thế (${evalAfterDisplay}).`;
      case 'best':
        return `${san} là lựa chọn tối ưu của Stockfish (${evalAfterDisplay}).`;
      case 'excellent':
        return `${san} là nước đi rất chính xác, gần tương đương ${bestSan ?? 'nước tốt nhất'} (${evalAfterDisplay}).`;
      case 'good':
        return `${san} là nước đi ổn (${evalAfterDisplay})${bestSan ? `, dù ${bestSan} sắc bén hơn một chút` : ''}.`;
      case 'inaccuracy':
        return `${san} là nước thiếu chính xác (${evalAfterDisplay}). ${bestSan ? `${bestSan} giữ thế trận chặt chẽ hơn.` : ''}`.trim();
      case 'mistake':
        return `${san} là một sai lầm (${evalAfterDisplay}). ${bestSan ? `${bestSan} kiểm soát tốt hơn` : ''}${viReply ? `${bestSan ? ', trong khi ' : ''}${viReply}` : ''}.`.trim();
      case 'miss':
        return bestScoreTypeBefore === 'mate'
          ? `${san} đã bỏ lỡ cơ hội chiếu hết! ${bestSan ? `${bestSan} ép chiếu hết ngay lập tức.` : ''}`.trim()
          : `${san} bỏ lỡ cơ hội thắng lớn (${evalAfterDisplay})${bestSan ? ` với ${bestSan}` : ''}.`;
      case 'blunder':
        return `${san} là sai lầm nghiêm trọng (${evalAfterDisplay}). ${bestSan ? `Cần phải đi ${bestSan}` : ''}${viReply ? ` — ${viReply}` : ''}.`.trim();
    }
  }

  if (legalMoveCount === 1) {
    return `${san} is the only legal move in this position (${evalAfterDisplay}).`;
  }

  const highlight = describePlayedHighlight(playedMotifs);
  const isOnlyMove = secondGap !== null && secondGap !== undefined && secondGap >= 10;
  const threwWinningEdge =
    bestMoverWin !== undefined &&
    afterMoverWin !== undefined &&
    bestMoverWin >= 75 &&
    afterMoverWin < 58;
  const alreadyLost = bestMoverWin !== undefined && bestMoverWin < 22;
  const walkedIntoMate =
    afterScoreType === 'mate' && (afterMoverWin === undefined || afterMoverWin < 20);

  switch (classification) {
    case 'book':
      return openingName
        ? pickVariant(
            [
              `${san} is a standard book move in the ${openingName}.`,
              `${san} follows main-line theory in the ${openingName}.`,
            ],
            ply
          )
        : `${san} follows established opening theory.`;

    case 'brilliant':
      return `${san} is a brilliant sacrifice (${evalAfterDisplay}) that ${
        highlight ?? 'breaks open the position for a decisive initiative'
      }.`;

    case 'great':
      return `${san} is the only move that preserves the advantage (${evalAfterDisplay})${
        highlight ? ` and ${highlight}` : ''
      }.`;

    case 'best':
      if (highlight) {
        return pickVariant(
          [
            `${san} is Stockfish's top choice (${evalAfterDisplay}) — ${highlight}.`,
            `Great find with ${san} (${evalAfterDisplay}), which ${highlight}.`,
          ],
          ply
        );
      }
      return pickVariant(
        [
          `${san} is the engine's top choice (${evalAfterDisplay}).`,
          `${san} keeps optimal pressure and is Stockfish's best move (${evalAfterDisplay}).`,
        ],
        ply
      );

    case 'excellent':
      return highlight
        ? `${san} is a strong move that ${highlight}, nearly matching ${bestSan ?? 'the top line'} (${evalAfterDisplay}).`
        : pickVariant(
            [
              `${san} is a very accurate move, closely matching ${bestSan ?? 'the top line'} (${evalAfterDisplay}).`,
              `${san} keeps the position well under control (${evalAfterDisplay})${
                bestSan ? `, with ${bestSan} only marginally sharper` : ''
              }.`,
            ],
            ply
          );

    case 'good':
      return highlight
        ? `${san} is a solid move (${evalAfterDisplay}) that ${highlight}${
            bestSan ? `, though ${bestSan} was slightly more accurate` : ''
          }.`
        : `${san} is a playable move (${evalAfterDisplay})${
            bestSan ? `, though ${bestSan} offered a bit more precision` : ''
          }.`;

    case 'inaccuracy': {
      if (weakenedKingShield) {
        return `${san} is an inaccuracy (${evalAfterDisplay}) that weakens the pawn shield around your castled king. ${
          bestSan ? `${bestSan} kept safer structure.` : ''
        }`.trim();
      }
      if (playedMotifs?.isEarlyQueenMove) {
        return `${san} is an inaccuracy (${evalAfterDisplay}) — bringing the queen out early risks losing tempo. ${
          bestSan ? `Developing with ${bestSan} was stronger.` : ''
        }`.trim();
      }
      if (bestMotifs?.isTacticalWin || bestLineTacticalWin) {
        return `${san} is an inaccuracy (${evalAfterDisplay}); ${
          bestSan ?? 'a more accurate move'
        } was a little more precise.`;
      }
      return pickVariant(
        [
          `${san} is an inaccuracy (${evalAfterDisplay}). ${
            bestSan ? `${bestSan} kept a tighter grip on the position.` : ''
          }`,
          `${san} gives up a bit of initiative (${evalAfterDisplay}). ${
            bestSan ? `Playing ${bestSan} was more accurate.` : ''
          }`,
        ],
        ply
      ).trim();
    }

    case 'mistake': {
      const reasons: string[] = [];
      if (removedDefenderTarget) {
        reasons.push(`removes a key defender of the ${removedDefenderTarget}`);
      } else if (hangingPiece) {
        reasons.push(`leaves your ${hangingPiece.pieceName} on ${hangingPiece.square} vulnerable`);
      } else if (weakenedKingShield) {
        reasons.push('creates weaknesses in your king shelter');
      } else if (threwWinningEdge) {
        reasons.push('lets a winning advantage slip away');
      } else if (alreadyLost) {
        reasons.push('comes in an already difficult position');
      }

      const reasonClause = reasons.length > 0 ? ` — it ${reasons[0]}` : '';
      const bestClause = bestSan
        ? bestMotifs?.isTacticalWin || bestLineTacticalWin
          ? `It misses ${describeMissedChance(bestSan, bestMotifs, bestLineTacticalWin, bestLineSan)}`
          : isOnlyMove
            ? `Only ${bestSan} held the balance`
            : `Playing ${bestSan} kept better control`
        : '';
      const replyClause = bestReplySan
        ? `${bestClause ? ', while ' : ''}${describeAllowedReply(
            bestReplySan,
            replyMotifs,
            replyLineTacticalWin,
            replyLineSan,
            actualReplyUci,
            bestReplyUci
          )}`
        : '';

      return `${san} is a mistake (${evalAfterDisplay})${reasonClause}.${
        bestClause || replyClause ? ` ${bestClause}${replyClause}.` : ''
      }`;
    }

    case 'miss':
      if (bestScoreTypeBefore === 'mate') {
        const turnedLost = afterMoverWin !== undefined && afterMoverWin < 42;
        return `${san} misses the mate chance! ${
          bestSan ? `${bestSan} forced checkmate` : 'There was a forced checkmate'
        }${turnedLost ? `, and now the position is lost (${evalAfterDisplay}).` : '.'}`.trim();
      }
      return `${san} misses ${describeMissedChance(
        bestSan,
        bestMotifs,
        bestLineTacticalWin,
        bestLineSan
      )} (${evalAfterDisplay}), letting a decisive edge slip.`;

    case 'blunder': {
      if (walkedIntoMate && bestReplySan) {
        return `${san} is a fatal blunder (${evalAfterDisplay}), ${describeAllowedReply(
          bestReplySan,
          replyMotifs,
          replyLineTacticalWin,
          replyLineSan,
          actualReplyUci,
          bestReplyUci
        )}. ${bestSan ? `${bestSan} was required to survive.` : ''}`.trim();
      }
      const hangNote = removedDefenderTarget
        ? ` removing the defender of your ${removedDefenderTarget}`
        : hangingPiece
          ? ` leaving your ${hangingPiece.pieceName} on ${hangingPiece.square} hanging`
          : threwWinningEdge
            ? ' throwing away a winning game'
            : '';
      const bestClause = bestSan
        ? bestMotifs?.isTacticalWin || bestLineTacticalWin
          ? `It misses ${describeMissedChance(bestSan, bestMotifs, bestLineTacticalWin, bestLineSan)}`
          : `${bestSan} was needed`
        : '';
      const replyClause = bestReplySan
        ? ` — ${describeAllowedReply(
            bestReplySan,
            replyMotifs,
            replyLineTacticalWin,
            replyLineSan,
            actualReplyUci,
            bestReplyUci
          )}`
        : '';

      return `${san} is a serious blunder (${evalAfterDisplay})${
        hangNote ? `,${hangNote}` : ''
      }. ${bestClause}${replyClause}.`.trim();
    }
  }
}
