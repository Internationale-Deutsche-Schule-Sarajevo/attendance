import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FEEDBACK_EVENT, installAudioUnlock, type FeedbackSignal } from '../lib/feedback';

/** Full-screen colour signal after sign-in and scan: blue = success, red = error. Tap to close. */
export function FeedbackOverlay() {
  const [signal, setSignal] = useState<FeedbackSignal | null>(null);

  useEffect(() => installAudioUnlock(), []);

  useEffect(() => {
    const onSignal = (e: Event) => setSignal((e as CustomEvent<FeedbackSignal>).detail);
    window.addEventListener(FEEDBACK_EVENT, onSignal);
    return () => window.removeEventListener(FEEDBACK_EVENT, onSignal);
  }, []);

  useEffect(() => {
    if (!signal) return;
    const t = window.setTimeout(() => setSignal(null), signal.kind === 'success' ? 1800 : 3500);
    return () => window.clearTimeout(t);
  }, [signal]);

  if (!signal) return null;
  const ok = signal.kind === 'success';
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <div
      role={ok ? 'status' : 'alert'}
      aria-live="assertive"
      onClick={() => setSignal(null)}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 p-8 text-center text-white cursor-pointer ${
        ok ? 'bg-[#035EA1]/95' : 'bg-[#E8262C]/95'
      }`}
    >
      <Icon className="h-28 w-28 sm:h-36 sm:w-36" strokeWidth={2.2} aria-hidden="true" />
      <p className="text-3xl sm:text-4xl font-extrabold tracking-tight">{signal.title}</p>
      {signal.detail && <p className="max-w-md text-lg sm:text-xl font-medium leading-snug">{signal.detail}</p>}
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider opacity-80">Dodirnite za nastavak</p>
    </div>
  );
}
