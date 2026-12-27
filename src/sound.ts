// Late-90s Windows 95 style Web Audio system chimes (zero external assets).

let audioCtx: AudioContext | null = null;
let muted = false;

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean) {
  muted = next;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.05,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const sfx = {
  tick() {
    tone(1100, 0.035, 'triangle', 0.03);
  },
  roulette() {
    tone(820 + Math.random() * 140, 0.045, 'square', 0.022);
  },
  coin() {
    // Classic bright OS chord
    tone(523.25, 0.25, 'sine', 0.045, 0);
    tone(659.25, 0.28, 'sine', 0.04, 0.05);
    tone(783.99, 0.35, 'triangle', 0.035, 0.1);
  },
  transmit() {
    tone(587.33, 0.1, 'triangle', 0.045, 0);
    tone(880, 0.18, 'sine', 0.045, 0.07);
  },
  vote() {
    tone(740, 0.06, 'triangle', 0.04, 0);
    tone(988, 0.1, 'sine', 0.035, 0.05);
  },
  phaseChange() {
    tone(392, 0.14, 'sine', 0.045, 0);
    tone(523.25, 0.18, 'sine', 0.045, 0.08);
    tone(659.25, 0.28, 'triangle', 0.04, 0.16);
  },
  tieWin() {
    tone(523.25, 0.12, 'triangle', 0.05, 0);
    tone(659.25, 0.12, 'triangle', 0.05, 0.08);
    tone(783.99, 0.12, 'triangle', 0.05, 0.16);
    tone(1046.5, 0.42, 'sine', 0.055, 0.24);
  },
  warning() {
    tone(440, 0.07, 'square', 0.022);
  },
  revealCard() {
    tone(523.25, 0.16, 'sine', 0.04, 0);
    tone(783.99, 0.22, 'triangle', 0.035, 0.06);
  },
  finale() {
    // Warm late-90s startup-inspired major 9th chime
    tone(261.63, 0.7, 'sine', 0.04, 0);
    tone(392.0, 0.65, 'triangle', 0.032, 0.08);
    tone(493.88, 0.65, 'sine', 0.032, 0.16);
    tone(587.33, 0.75, 'sine', 0.035, 0.24);
    tone(783.99, 0.85, 'triangle', 0.035, 0.34);
  },
};
