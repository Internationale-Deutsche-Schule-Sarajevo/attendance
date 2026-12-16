/**
 * Sound, vibration and a full-screen signal for the outcomes that matter: sign-in and scan
 * (Director, 2026-12-16: "zvuk kao potvrda … i mora se vizuelno označiti").
 * Tones are generated with Web Audio — no audio files, nothing to download.
 */

export type FeedbackKind = 'success' | 'error';

export interface FeedbackSignal {
  kind: FeedbackKind;
  title: string;
  detail?: string;
}

export const FEEDBACK_EVENT = 'idss-feedback';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Phones allow sound only after a tap: unlock the audio on the first touch anywhere. */
export function installAudioUnlock(): () => void {
  const unlock = () => {
    const a = audio();
    if (a) {
      // A silent blip makes iOS treat the context as started by the user.
      const o = a.createOscillator();
      const g = a.createGain();
      g.gain.value = 0;
      o.connect(g).connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.01);
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

function tone(a: AudioContext, freq: number, start: number, length: number, type: OscillatorType, peak: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, start + length);
  o.connect(g).connect(a.destination);
  o.start(start);
  o.stop(start + length + 0.02);
}

/** Success: two rising notes. Error: two low buzzes. */
export function playFeedbackSound(kind: FeedbackKind): void {
  try {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + 0.01;
    if (kind === 'success') {
      tone(a, 880, t, 0.14, 'sine', 0.35);
      tone(a, 1320, t + 0.13, 0.22, 'sine', 0.35);
    } else {
      tone(a, 220, t, 0.2, 'square', 0.18);
      tone(a, 180, t + 0.26, 0.32, 'square', 0.18);
    }
  } catch {
    // Sound is a convenience; the visual signal always shows.
  }
}

/** Plays the sound, vibrates and shows the full-screen signal. */
export function signalFeedback(signal: FeedbackSignal): void {
  playFeedbackSound(signal.kind);
  try {
    navigator.vibrate?.(signal.kind === 'success' ? 120 : [90, 70, 90, 70, 160]);
  } catch {
    // not supported (iPhone): fine
  }
  window.dispatchEvent(new CustomEvent<FeedbackSignal>(FEEDBACK_EVENT, { detail: signal }));
}
