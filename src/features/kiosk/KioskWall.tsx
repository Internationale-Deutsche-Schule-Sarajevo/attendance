import { Maximize, LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IdssAccentStripe, IdssLogo } from '../../components/IdssBrandBar';
import { useKioskToken } from './useKioskToken';

const SIGN_OUT_CONFIRM_MS = 5_000;

const DAYS = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];

/** Wall clock in Sarajevo time with Bosnian names (browsers often lack the bs locale). */
export function sarajevoClock(d: Date): { time: string; date: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Sarajevo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(String(parts.weekday));
  const hour = String(parts.hour) === '24' ? '00' : String(parts.hour);
  return {
    time: `${hour}:${String(parts.minute)}`,
    date: `${DAYS[weekday] ?? ''}, ${Number(parts.day)}. ${MONTHS[Number(parts.month) - 1] ?? ''} ${String(parts.year)}.`,
  };
}

/**
 * S06: full-screen entrance screen for the wall tablet. Signed in as the wall screen account
 * (role `kiosk`), it only shows the rotating entrance QR code: no staff data, no menus.
 * Keeps the display awake where the browser allows it.
 */
export function KioskWall({ onSignOut }: { onSignOut: () => void | Promise<void> }) {
  const { qrDataUrl, secondsLeft, progressPct, error } = useKioskToken(720);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  // The QR is the largest square that fits in the space left after the text (any screen).
  const qrBox = useRef<HTMLDivElement>(null);
  const [qrSize, setQrSize] = useState(0);
  useEffect(() => {
    const el = qrBox.current;
    if (!el) return;
    const fit = () => setQrSize(Math.max(120, Math.floor(Math.min(el.clientWidth, el.clientHeight))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(t);
  }, []);

  // Keep the screen on (Screen Wake Lock; re-acquired when the page becomes visible again).
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };
    let lock: Sentinel | null = null;
    const acquire = async () => {
      try {
        if (nav.wakeLock && document.visibilityState === 'visible') lock = await nav.wakeLock.request('screen');
      } catch {
        lock = null;
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!confirmSignOut) return;
    const t = window.setTimeout(() => setConfirmSignOut(false), SIGN_OUT_CONFIRM_MS);
    return () => window.clearTimeout(t);
  }, [confirmSignOut]);

  const goFullscreen = () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const { time, date } = sarajevoClock(now);
  const low = secondsLeft <= 10;

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-white text-[#000000] select-none">
      <IdssAccentStripe className="h-2 flex-none" />
      <main className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:gap-5 sm:p-6 landscape:flex-row landscape:items-center landscape:gap-10 landscape:px-10 [@media(max-height:520px)]:py-2">
        {/* Text: always its natural height; the QR takes whatever space is left */}
        <section className="flex flex-none flex-col items-center text-center landscape:min-w-0 landscape:flex-1 landscape:items-start landscape:text-left landscape:max-h-full landscape:overflow-hidden">
          <div className="flex w-full items-center justify-between gap-3 landscape:block">
            <IdssLogo className="h-10 w-auto sm:h-16 landscape:h-16 xl:landscape:h-20 [@media(max-height:520px)]:h-9" />
            <div className="text-right tabular-nums landscape:hidden">
              <p className="text-3xl font-extrabold leading-none sm:text-5xl">{time}</p>
              <p className="mt-1 text-[11px] text-slate-600 sm:text-sm">{date}</p>
            </div>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold leading-tight sm:text-4xl landscape:mt-6 landscape:text-4xl xl:landscape:text-5xl [@media(max-height:520px)]:mt-2 [@media(max-height:520px)]:text-2xl">
            Evidencija radnog vremena
          </h1>
          <p className="text-xl font-bold text-slate-600 sm:text-3xl landscape:text-3xl xl:landscape:text-4xl [@media(max-height:520px)]:text-lg" lang="de">
            Arbeitszeiterfassung
          </p>
          <div className="mt-2 space-y-1 text-sm sm:mt-4 sm:text-lg landscape:mt-6 xl:landscape:text-xl [@media(max-height:520px)]:mt-2 [@media(max-height:520px)]:text-xs">
            <p>Skenirajte kod aplikacijom IDSS Attendance pri dolasku i odlasku.</p>
            <p className="text-slate-600 [@media(max-height:520px)]:hidden" lang="de">
              Scannen Sie den Code mit der App IDSS Attendance beim Kommen und Gehen.
            </p>
          </div>
          <div className="hidden tabular-nums landscape:mt-6 landscape:block [@media(max-height:520px)]:mt-2">
            <p className="text-5xl font-extrabold xl:text-6xl [@media(max-height:520px)]:text-3xl">{time}</p>
            <p className="mt-1 text-base text-slate-600 xl:text-lg [@media(max-height:520px)]:text-xs">{date}</p>
          </div>
        </section>

        <section className="flex min-h-0 flex-1 flex-col items-center landscape:h-full landscape:flex-none landscape:basis-[48%] landscape:justify-center">
          <div ref={qrBox} className="flex min-h-0 w-full flex-1 items-center justify-center">
            <div
              className={`flex items-center justify-center rounded-2xl border-4 bg-white p-2 ${error ? 'border-[#E8262C]' : 'border-[#000000]'}`}
              style={{ width: qrSize, height: qrSize }}
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR kod za evidenciju dolaska i odlaska"
                  className={`h-full w-full ${error && secondsLeft === 0 ? 'opacity-20' : ''}`}
                />
              ) : (
                <p className="text-center text-lg text-slate-600">Učitavanje… / Wird geladen…</p>
              )}
            </div>
          </div>
          <div className="mt-2 w-full max-w-md flex-none" style={{ maxWidth: qrSize || undefined }}>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full transition-all duration-300 ${low ? 'bg-[#E8262C]' : 'bg-[#035EA1]'}`} style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-2 flex-none rounded-lg bg-[#E8262C] px-3 py-1.5 text-center text-xs font-bold text-white sm:text-sm">
              Nema veze sa serverom, pokušavam ponovo… · Keine Verbindung, neuer Versuch…
            </p>
          )}
        </section>
      </main>

      <footer className="flex flex-none items-center justify-end gap-2 px-3 pb-2 text-xs text-slate-500">
        {!isFullscreen && (
          <button type="button" onClick={goFullscreen} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3">
            <Maximize className="h-4 w-4" /> Puni ekran
          </button>
        )}
        <button
          type="button"
          onClick={() => (confirmSignOut ? void onSignOut() : setConfirmSignOut(true))}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 ${confirmSignOut ? 'bg-[#E8262C] font-bold text-white' : 'border border-slate-300'}`}
        >
          <LogOut className="h-4 w-4" /> {confirmSignOut ? 'Dodirnite ponovo za odjavu' : 'Odjava'}
        </button>
      </footer>
    </div>
  );
}
