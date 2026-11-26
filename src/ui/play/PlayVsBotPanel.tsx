import { Bot, Square } from 'lucide-react';
import { useState } from 'react';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { VariationMoveList } from '../analysis/VariationMoveList';

/** Sidebar panel to configure and play a game against Elo-limited Stockfish from the current position. */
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
