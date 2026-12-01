export type HapticPattern = 'tap' | 'detent' | 'confirm' | 'alert';

let audioCtx: AudioContext | null = null;
let hapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

const VIBRATION_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 10,
  detent: 6,
  confirm: [14, 28, 18],
  alert: [25, 35, 25],
};

/**
 * Triggers hardware haptic vibration where supported (mobile/Android/supported browsers)
 * and pairs with a subtle low-latency tactile micro-tick via Web Audio when unlocked.
 */
export function triggerHaptic(pattern: HapticPattern = 'tap', withAudioFallback = false): boolean {
  if (!hapticsEnabled || typeof window === 'undefined') return false;

  let vibrated = false;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      vibrated = navigator.vibrate(VIBRATION_PATTERNS[pattern]);
    } catch {
      vibrated = false;
    }
  }

  if (withAudioFallback && !vibrated) {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const freq = pattern === 'confirm' ? 520 : pattern === 'alert' ? 240 : pattern === 'detent' ? 680 : 420;
        const duration = pattern === 'detent' ? 0.015 : 0.025;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.03, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
      }
    } catch {
      // Ignore blocked audio contexts
    }
  }

  return vibrated;
}
