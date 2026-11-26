interface EvalBarProps {
  winPct: number; // White Win% 0..100
  scoreLabel: string;
  orientation: 'white' | 'black';
}

/** Vertical evaluation bar displaying White vs Black win percentage and formatted score. */
export function EvalBar({ winPct, scoreLabel, orientation }: EvalBarProps) {
  const clamped = Math.max(3, Math.min(97, winPct));
  const whiteFavored = winPct >= 50;

  return (
    <div
      className="relative w-7 sm:w-8 self-stretch min-h-[280px] rounded-md overflow-hidden border border-slate-700/80 bg-[#1B1E26] select-none shrink-0"
      aria-label={`Evaluation ${scoreLabel}`}
    >
      {/* Absolute inner wrapper ensures percentage heights resolve against the stretched bar height */}
      <div className="absolute inset-0 flex flex-col">
        {orientation === 'white' ? (
          <>
            <div
              data-testid="eval-bar-dark"
              className="w-full bg-[#1C1F26] transition-[height] duration-300 ease-out"
              style={{ height: `${100 - clamped}%` }}
            />
            <div
              data-testid="eval-bar-light"
              className="w-full bg-slate-100 transition-[height] duration-300 ease-out"
              style={{ height: `${clamped}%` }}
            />
          </>
        ) : (
          <>
            <div
              data-testid="eval-bar-light"
              className="w-full bg-slate-100 transition-[height] duration-300 ease-out"
              style={{ height: `${clamped}%` }}
            />
            <div
              data-testid="eval-bar-dark"
              className="w-full bg-[#1C1F26] transition-[height] duration-300 ease-out"
              style={{ height: `${100 - clamped}%` }}
            />
          </>
        )}
      </div>

      <span
        className={`absolute left-0 right-0 text-center text-[10px] font-bold tabular-nums px-0.5 ${
          whiteFavored
            ? orientation === 'white'
              ? 'bottom-1.5 text-slate-900'
              : 'top-1.5 text-slate-900'
            : orientation === 'white'
              ? 'top-1.5 text-slate-100'
              : 'bottom-1.5 text-slate-100'
        }`}
      >
        {scoreLabel}
      </span>
    </div>
  );
}
