import Dexie, { type Table } from 'dexie';
import type { VariationTree } from '../core/chess/types';
import { DEFAULT_ENGINE_SETTINGS, type EngineEvaluation, type EngineSettings } from '../core/engine/types';
import type { ReviewEvalCache } from '../core/review/runGameReview';
import type { GameReviewSummary } from '../core/review/types';

export interface GameCollection {
  id: string;
  name: string;
  createdAt: number;
}

export interface SavedGameRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  source: 'pgn' | 'fen' | 'chesscom' | 'lichess' | 'setup' | 'sample';
  white: string;
  black: string;
  result: string;
  opening: string;
  collectionId?: string;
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
  collections!: Table<GameCollection, string>;

  constructor() {
    super('ChessAnalysisDB');
    this.version(1).stores({
      games: 'id, updatedAt, createdAt',
      evalCache: 'key, fen, createdAt',
      settings: 'id',
    });
    this.version(2).stores({
      games: 'id, updatedAt, createdAt, collectionId',
      evalCache: 'key, fen, createdAt',
      settings: 'id',
      collections: 'id, createdAt',
    });
  }
}

const db = new ChessAnalysisDatabase();
const MAX_EVAL_CACHE_ENTRIES = 5000;

function makeEvalKey(fen: string, depth: number, multiPv: number): string {
  return `${fen}::${depth}::${multiPv}`;
}

/** IndexedDB cache adapter storing Stockfish evaluations keyed by FEN, depth, and MultiPV. */
export const evalCacheAdapter: ReviewEvalCache = {
  async get(fen: string, minDepth: number, minMultiPv: number): Promise<EngineEvaluation | null> {
    try {
      const matches = await db.evalCache.where('fen').equals(fen).toArray();
      const valid = matches
        .filter((m) => m.depth >= minDepth && m.multiPv >= minMultiPv)
        .sort((a, b) => b.depth - a.depth || b.multiPv - a.multiPv);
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
        await db.evalCache.bulkDelete(oldest);
      }
    } catch {
      // Graceful fallback if IndexedDB quota or private mode blocks writes
    }
  },
};

/** IndexedDB persistence helpers for saved games and cached review summaries. */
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

/** IndexedDB persistence helpers for user-created game collections. */
export const collectionStorage = {
  async list(): Promise<GameCollection[]> {
    try {
      return await db.collections.orderBy('createdAt').toArray();
    } catch {
      return [];
    }
  },
  async save(collection: GameCollection): Promise<void> {
    try {
      await db.collections.put(collection);
    } catch {
      // Ignore quota errors cleanly
    }
  },
  async remove(id: string): Promise<void> {
    try {
      await db.collections.delete(id);
    } catch {
      // Ignore
    }
  },
};

/** IndexedDB persistence helpers for user engine and board settings. */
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
