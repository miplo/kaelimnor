// Subtle Web Audio API feedback synthesizer for Kaelimnor board interactions

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getCtx(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  endFreq?: number,
  delay = 0,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // Ignore audio context errors on restricted autoplay
  }
}

export const sfx = {
  click: () => playTone(520, 0.06, 'triangle', 0.04, 420),
  move: () => {
    playTone(260, 0.09, 'triangle', 0.06, 330);
    playTone(390, 0.08, 'sine', 0.04, 440, 0.05);
  },
  influence: () => {
    playTone(440, 0.14, 'sine', 0.07);
    playTone(554.37, 0.16, 'sine', 0.07, undefined, 0.08);
    playTone(659.25, 0.24, 'triangle', 0.06, undefined, 0.16);
  },
  card: () => {
    playTone(340, 0.08, 'sine', 0.05, 510);
  },
  balance: () => {
    playTone(293.66, 0.18, 'triangle', 0.06, 440);
  },
  combat: () => {
    playTone(150, 0.14, 'sawtooth', 0.07, 75);
    playTone(220, 0.16, 'square', 0.05, 110, 0.07);
  },
  breach: () => {
    playTone(180, 0.25, 'sawtooth', 0.08, 90);
    playTone(130, 0.3, 'sawtooth', 0.07, 65, 0.12);
  },
  turnEnd: () => {
    playTone(392, 0.12, 'sine', 0.05);
    playTone(523.25, 0.18, 'sine', 0.06, undefined, 0.09);
  },
  victory: () => {
    playTone(440, 0.16, 'triangle', 0.08);
    playTone(554.37, 0.16, 'triangle', 0.08, undefined, 0.14);
    playTone(659.25, 0.18, 'triangle', 0.08, undefined, 0.28);
    playTone(880, 0.45, 'triangle', 0.09, undefined, 0.42);
  },
};
