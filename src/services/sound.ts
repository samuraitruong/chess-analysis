let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function playChessSound(
  kind: 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    const freqMap: Record<typeof kind, [number, number]> = {
      move: [260, 170],
      capture: [340, 120],
      check: [620, 440],
      castle: [290, 210],
      promote: [520, 780],
      end: [440, 330],
    };
    const [startFreq, endFreq] = freqMap[kind];
    osc.type = kind === 'check' || kind === 'promote' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.08);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.start(now);
    osc.stop(now + 0.1);
  } catch {
    // Ignore audio context autoplay blocks
  }
}
