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
  nag?: string;
  clock?: string;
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
