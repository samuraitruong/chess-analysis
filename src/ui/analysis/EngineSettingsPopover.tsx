import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import type { BoardThemeId } from '../../core/engine/types';
import { LOCALE_OPTIONS, useTranslation, type SupportedLocale } from '../../i18n';
import { useAnalysisStore } from '../../state/useAnalysisStore';
import { BOARD_THEMES } from '../board/boardThemes';

/** Popover control for Stockfish depth/MultiPV/threads/hash and board visualization settings. */
export function EngineSettingsPopover() {
  const [open, setOpen] = useState(false);
  const { t, locale, setLocale } = useTranslation();
  const settings = useAnalysisStore((s) => s.engineSettings);
  const threadMode = useAnalysisStore((s) => s.threadMode);
  const update = useAnalysisStore((s) => s.updateEngineSettings);

  const maxCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Settings"
        onClick={() => setOpen((o) => !o)}
        className="px-2.5 py-2 md:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5"
      >
        <SlidersHorizontal className="w-4 h-4 md:w-3.5 md:h-3.5" />
        <span className="hidden sm:inline">{t('nav.settings')}</span>
      </button>

      {open && (
        <div className="fixed inset-x-3 top-14 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 max-h-[calc(100vh-5rem)] overflow-y-auto z-50 bg-[#171A21] border border-slate-700 rounded-xl shadow-2xl p-4 space-y-3.5 sm:space-y-3 text-sm sm:text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-slate-100">{t('settings.title')}</h3>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-slate-300">{t('settings.language')}</span>
            <select
              value={locale}
              aria-label="Language"
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-2 sm:px-2 sm:py-1.5 text-sm sm:text-xs text-slate-100"
            >
              {LOCALE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.nativeLabel} ({opt.label})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>{t('settings.liveDepth')}</span>
              <span className="font-bold tabular-nums">{settings.depth}</span>
            </div>
            <input
              type="range"
              min={10}
              max={26}
              value={settings.depth}
              onChange={(e) => void update({ depth: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>{t('settings.multiPv')}</span>
              <span className="font-bold tabular-nums">{settings.multiPv}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.multiPv}
              onChange={(e) => void update({ multiPv: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>{t('settings.arrowsShown')}</span>
              <span className="font-bold tabular-nums">{settings.visibleArrowCount}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.visibleArrowCount}
              onChange={(e) => void update({ visibleArrowCount: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-slate-300">{t('settings.reviewDepth')}</span>
              <select
                value={settings.reviewDepth}
                onChange={(e) => void update({ reviewDepth: Number(e.target.value) as 12 | 16 | 18 | 20 })}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-2 sm:px-2 sm:py-1 text-sm sm:text-xs text-slate-100"
              >
                <option value={12}>Fast (12)</option>
                <option value={16}>Balanced (16)</option>
                <option value={18}>Deep (18)</option>
                <option value={20}>Max (20)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-slate-300">{t('settings.hashMb')}</span>
              <select
                value={settings.hashMb}
                onChange={(e) =>
                  void update({ hashMb: Number(e.target.value) as 16 | 32 | 64 | 128 | 256 })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-2 sm:px-2 sm:py-1 text-sm sm:text-xs text-slate-100"
              >
                {[16, 32, 64, 128, 256].map((h) => (
                  <option key={h} value={h}>
                    {h} MB
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>
                {t('settings.threads')} (
                {threadMode === 'multi-thread' ? t('engine.multiThread') : t('engine.singleThread')})
              </span>
              <span className="font-bold tabular-nums">
                {threadMode === 'multi-thread' ? settings.threads : 1}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(1, Math.min(8, maxCores))}
              disabled={threadMode !== 'multi-thread'}
              value={threadMode === 'multi-thread' ? settings.threads : 1}
              onChange={(e) => void update({ threads: Number(e.target.value) })}
              className="w-full accent-emerald-500 disabled:opacity-40"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-slate-300">{t('settings.boardTheme')}</span>
            <select
              value={settings.boardTheme}
              onChange={(e) => void update({ boardTheme: e.target.value as BoardThemeId })}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-2 sm:px-2 sm:py-1.5 text-sm sm:text-xs text-slate-100"
            >
              {Object.entries(BOARD_THEMES).map(([id, theme]) => (
                <option key={id} value={id}>
                  {theme.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-2.5 sm:gap-1.5 pt-1">
            <label className="flex items-center justify-between text-slate-300">
              <span>{t('settings.showArrows')}</span>
              <input
                type="checkbox"
                checked={settings.showArrows}
                onChange={(e) => void update({ showArrows: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between text-slate-300">
              <span>{t('settings.showThreat')}</span>
              <input
                type="checkbox"
                checked={settings.showThreat}
                onChange={(e) => void update({ showThreat: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between text-slate-300">
              <span>{t('settings.soundEnabled')}</span>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => void update({ soundEnabled: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
