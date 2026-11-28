import { Bot, Check, Crown, FolderOpen, History, LineChart, Save, Sparkles } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useAnalysisStore, type AnalysisMode } from '../../state/useAnalysisStore';
import { EngineSettingsPopover } from '../analysis/EngineSettingsPopover';

/** Top navigation bar with brand badge, WASM thread indicator, mode switcher, save action, and modal/drawer triggers. */
export function TopBar({
  onOpenImport,
  onOpenHistory,
}: {
  onOpenImport: () => void;
  onOpenHistory: () => void;
}) {
  const { t } = useTranslation();
  const mode = useAnalysisStore((s) => s.mode);
  const setMode = useAnalysisStore((s) => s.setMode);
  const threadMode = useAnalysisStore((s) => s.threadMode);
  const engineStatus = useAnalysisStore((s) => s.engineStatus);
  const hasUnsavedChanges = useAnalysisStore((s) => s.hasUnsavedChanges);
  const saveCurrentGame = useAnalysisStore((s) => s.saveCurrentGame);

  const modes: Array<{ id: AnalysisMode; label: string; ariaLabel: string; icon: typeof Sparkles }> = [
    { id: 'review', label: t('nav.review'), ariaLabel: 'Game Review', icon: Sparkles },
    { id: 'analysis', label: t('nav.analysis'), ariaLabel: 'Analysis', icon: LineChart },
    { id: 'play', label: t('nav.play'), ariaLabel: 'Play vs Bot', icon: Bot },
  ];

  return (
    <header className="px-3 py-2.5 md:h-14 md:py-0 md:px-4 border-b border-slate-800 bg-[#14171D] flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 md:gap-3 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 font-bold text-slate-100 text-sm sm:text-base">
          <span className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Crown className="w-4 h-4" />
          </span>
          <span className="truncate">{t('app.title')}</span>
        </div>

        <span className="hidden lg:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] bg-slate-800/90 text-slate-300 border border-slate-700 shrink-0">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              engineStatus === 'error'
                ? 'bg-rose-500'
                : engineStatus === 'analyzing'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-emerald-400'
            }`}
          />
          {threadMode === 'multi-thread' ? t('engine.multiThread') : t('engine.singleThread')}
        </span>
      </div>

      <nav className="order-last w-full md:order-none md:w-auto grid grid-cols-3 md:flex items-center gap-1 bg-[#0F1115] p-1 rounded-xl border border-slate-800">
        {modes.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-label={m.ariaLabel}
              aria-pressed={active}
              onClick={() => setMode(m.id)}
              className={`px-2.5 py-2.5 md:px-3 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 md:w-3.5 md:h-3.5 shrink-0" />
              <span className="truncate">{m.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          aria-label="Save Game"
          onClick={() => void saveCurrentGame()}
          className={`px-2.5 py-2 md:py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
            hasUnsavedChanges
              ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
        >
          {hasUnsavedChanges ? <Save className="w-4 h-4 md:w-3.5 md:h-3.5" /> : <Check className="w-4 h-4 md:w-3.5 md:h-3.5 text-emerald-400" />}
          <span className="hidden sm:inline">{hasUnsavedChanges ? t('nav.save') : t('nav.saved')}</span>
        </button>
        <button
          type="button"
          aria-label="Import Game"
          onClick={onOpenImport}
          className="px-3 py-2 md:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <FolderOpen className="w-4 h-4 md:w-3.5 md:h-3.5" />
          <span className="hidden xs:inline sm:inline">{t('nav.importShort')}</span>
        </button>
        <button
          type="button"
          aria-label="History"
          onClick={onOpenHistory}
          className="px-2.5 py-2 md:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5"
        >
          <History className="w-4 h-4 md:w-3.5 md:h-3.5" />
          <span className="hidden sm:inline">{t('nav.history')}</span>
        </button>
        <EngineSettingsPopover />
      </div>
    </header>
  );
}
