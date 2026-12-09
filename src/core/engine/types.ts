export type EngineThreadMode = 'multi-thread' | 'single-thread';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'analyzing' | 'error';

export interface PvLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  scoreType: 'cp' | 'mate';
  score: number; // White-normalized centipawns or mate-in-N
  winPct: number; // White Expected Points / Win% [0..100]
  wdl?: { win: number; draw: number; loss: number }; // White-normalized per-mille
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
  adaptiveBotElo: number;
  adaptiveBotRecord: { wins: number; losses: number; draws: number };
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
  adaptiveBotElo: 1200,
  adaptiveBotRecord: { wins: 0, losses: 0, draws: 0 },
};
