import { Bot, RotateCcw, Shuffle, Square, Trophy } from 'lucide-react';
import { useState } from 'react';
import { BOT_PRESETS } from '../../core/engine/botPresets';
import { useTranslation } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { VariationMoveList } from '../analysis/VariationMoveList';

type BotSelectionMode = 'preset' | 'adaptive' | 'custom';

/** Sidebar panel for bot setup, multi-level presets, adaptive Elo sparring, and custom strength. */
export function PlayVsBotPanel() {
  const { t } = useTranslation();
  const botState = useAnalysisStore((s) => s.botState);
  const engineSettings = useAnalysisStore((s) => s.engineSettings);
  const startBotGame = useAnalysisStore((s) => s.startBotGame);
  const stopBotGame = useAnalysisStore((s) => s.stopBotGame);
  const setBotMoveTimeMs = useAnalysisStore((s) => s.setBotMoveTimeMs);
  const resetBoard = useAnalysisStore((s) => s.resetBoard);

  const [botMode, setBotMode] = useState<BotSelectionMode>('preset');
  const [selectedPresetId, setSelectedPresetId] = useState('club');
  const [customElo, setCustomElo] = useState(1500);
  const [sideChoice, setSideChoice] = useState<'w' | 'b' | 'random'>('w');
  const [moveTimeMs, setMoveTimeMs] = useState(600);
  const [fromCurrentPosition, setFromCurrentPosition] = useState(false);

  const activePreset = BOT_PRESETS.find((p) => p.id === selectedPresetId) ?? BOT_PRESETS[2];
  const targetElo =
    botMode === 'adaptive'
      ? engineSettings.adaptiveBotElo
      : botMode === 'preset'
        ? activePreset.elo
        : customElo;

  const { wins, losses, draws } = engineSettings.adaptiveBotRecord;

  const handleStart = () => {
    const resolvedSide: 'w' | 'b' =
      sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;
    void startBotGame(resolvedSide, targetElo, {
      fromCurrentPosition,
      isAdaptive: botMode === 'adaptive',
      moveTimeMs,
    });
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:overflow-hidden">
      <div className="bg-[#171A21] border border-slate-800 rounded-xl p-3 space-y-2.5 lg:overflow-y-auto lg:max-h-[65%]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Bot className="w-4 h-4 text-emerald-400" />
            <span>{t('bot.title')}</span>
          </div>
          <button
            type="button"
            onClick={resetBoard}
            className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium inline-flex items-center gap-1"
            title="Reset board to starting position"
          >
            <RotateCcw className="w-3 h-3" />
            {t('bot.reset')}
          </button>
        </div>

        {botState.lastResultMessage && (
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{botState.lastResultMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0F1115] border border-slate-800 text-xs">
          {(
            [
              ['preset', t('bot.preset')],
              ['adaptive', t('bot.adaptive')],
              ['custom', t('bot.custom')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setBotMode(id)}
              className={`py-1.5 rounded-md font-semibold transition-colors ${
                botMode === id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {botMode === 'preset' && (
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {BOT_PRESETS.map((preset) => {
              const selected = preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedPresetId(preset.id)}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'bg-emerald-600/20 border-emerald-500 text-slate-100'
                      : 'bg-[#111318] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{preset.name}</span>
                    <span className="text-amber-300 tabular-nums">{preset.elo}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    {preset.description}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {botMode === 'adaptive' && (
          <div className="p-2.5 rounded-lg bg-[#111318] border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">Adaptive Bot Rating</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold tabular-nums">
                {engineSettings.adaptiveBotElo} Elo
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Automatically increases (+50) when you win and reduces (-50) when you lose, saved
              for future sessions.
            </div>
            <div className="text-[11px] text-slate-300 tabular-nums">
              Record: <span className="text-emerald-400 font-semibold">{wins}W</span> ·{' '}
              <span className="text-rose-400 font-semibold">{losses}L</span> ·{' '}
              <span className="text-slate-400 font-semibold">{draws}D</span>
            </div>
          </div>
        )}

        {botMode === 'custom' && (
          <label className="block space-y-1 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Bot Target Strength (UCI_Elo)</span>
              <span className="font-bold text-amber-300 tabular-nums">{customElo}</span>
            </div>
            <input
              type="range"
              min={800}
              max={2800}
              step={50}
              value={customElo}
              onChange={(e) => setCustomElo(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </label>
        )}

        <div className="grid grid-cols-3 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSideChoice('w')}
            className={`py-1.5 rounded-lg font-semibold border ${
              sideChoice === 'w'
                ? 'bg-slate-100 text-slate-900 border-white'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            {t('bot.white')}
          </button>
          <button
            type="button"
            onClick={() => setSideChoice('b')}
            className={`py-1.5 rounded-lg font-semibold border ${
              sideChoice === 'b'
                ? 'bg-slate-700 text-white border-emerald-400'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            {t('bot.black')}
          </button>
          <button
            type="button"
            onClick={() => setSideChoice('random')}
            className={`py-1.5 rounded-lg font-semibold border inline-flex items-center justify-center gap-1 ${
              sideChoice === 'random'
                ? 'bg-emerald-600/30 text-emerald-200 border-emerald-400'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            <Shuffle className="w-3 h-3" />
            {t('bot.random')}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-300">
            <span>{t('bot.speed')}</span>
            <select
              value={moveTimeMs}
              onChange={(e) => {
                const nextMs = Number(e.target.value);
                setMoveTimeMs(nextMs);
                setBotMoveTimeMs(nextMs);
              }}
              aria-label="Bot think speed"
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value={300}>Fast (0.3s)</option>
              <option value={600}>Normal (0.6s)</option>
              <option value={1200}>Deep (1.2s)</option>
              <option value={2500}>Strong (2.5s)</option>
              <option value={4000}>Master (4.0s)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={fromCurrentPosition}
              onChange={(e) => setFromCurrentPosition(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>{t('bot.fromCurrent')}</span>
          </label>
        </div>

        {botState.active ? (
          <button
            type="button"
            onClick={stopBotGame}
            className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Square className="w-3.5 h-3.5" />
            {botState.thinking ? t('bot.thinking') : t('bot.stop')}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStart}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Start Playing ({targetElo} Elo)
          </button>
        )}
      </div>

      <div className="lg:flex-1 min-h-[140px] lg:overflow-hidden">
        <VariationMoveList />
      </div>
    </div>
  );
}
