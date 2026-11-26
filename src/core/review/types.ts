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
  bestLineUci?: string[];
  bestLineSan?: string[];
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
