export interface BotPreset {
  id: string;
  name: string;
  elo: number;
  description: string;
}

export const MIN_BOT_ELO = 800;
export const MAX_BOT_ELO = 2800;
export const ADAPTIVE_ELO_STEP = 50;

export const BOT_PRESETS: BotPreset[] = [
  { id: 'beginner', name: 'Beginner', elo: 800, description: 'Learning basics & tactics' },
  { id: 'casual', name: 'Casual', elo: 1100, description: 'Relaxed everyday play' },
  { id: 'club', name: 'Club', elo: 1500, description: 'Solid tactical sparring' },
  { id: 'advanced', name: 'Advanced', elo: 1900, description: 'Strong tournament level' },
  { id: 'master', name: 'Master', elo: 2300, description: 'Sharp positional play' },
  { id: 'grandmaster', name: 'Grandmaster', elo: 2700, description: 'Near full Stockfish' },
];

export function clampBotElo(elo: number): number {
  return Math.max(MIN_BOT_ELO, Math.min(MAX_BOT_ELO, Math.round(elo)));
}
