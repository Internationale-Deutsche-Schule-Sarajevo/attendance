import { Maximize, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IdssAccentStripe, IdssLogo } from '../../components/IdssBrandBar';
import { useKioskToken } from './useKioskToken';

const SCHOOL_NAME = 'Internationale Deutsche Schule Sarajevo';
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
    <div className="fixed inset-0 flex flex-col bg-white text-[#000000] select-none">
      <IdssAccentStripe className="h-2" />
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-4 sm:gap-6 sm:p-6 landscape:flex-row landscape:gap-12 landscape:px-12">
        <section className="flex flex-col items-center text-center landscape:flex-1 landscape:items-start landscape:text-left">
          <IdssLogo className="h-16 w-auto sm:h-20" />
          <p className="mt-4 text-lg font-semibold text-[#035EA1] sm:text-2xl">{SCHOOL_NAME}</p>
          <h1 className="mt-4 text-3xl landscape:mt-6 font-extrabold leading-tight sm:text-5xl">Evidencija radnog vremena</h1>
          <p className="mt-1 text-2xl font-bold text-slate-600 sm:text-4xl" lang="de">
            Arbeitszeiterfassung
          </p>
          <div className="mt-4 space-y-2 text-base sm:text-xl landscape:mt-8">
            <p>Skenirajte kod aplikacijom IDSS Attendance pri dolasku i odlasku.</p>
            <p className="text-slate-600" lang="de">
              Scannen Sie den Code mit der App IDSS Attendance beim Kommen und Gehen.
            </p>
          </div>
          <p className="mt-4 text-5xl font-extrabold tabular-nums sm:text-6xl landscape:mt-8">{time}</p>
          <p className="mt-1 text-base text-slate-600 sm:text-lg">{date}</p>
        </section>

        <section className="flex flex-col items-center">
          <div className={`rounded-2xl border-4 bg-white p-3 ${error ? 'border-[#E8262C]' : 'border-[#000000]'}`}>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR kod za evidenciju dolaska i odlaska"
                className={`h-[min(46vh,80vw)] w-[min(46vh,80vw)] landscape:h-[min(72vh,44vw)] landscape:w-[min(72vh,44vw)] ${error && secondsLeft === 0 ? 'opacity-20' : ''}`}
              />
            ) : (
              <div className="flex h-[min(46vh,80vw)] w-[min(46vh,80vw)] items-center justify-center text-xl text-slate-600 landscape:h-[min(72vh,44vw)] landscape:w-[min(72vh,44vw)]">
                Učitavanje… / Wird geladen…
              </div>
            )}
          </div>
          <div className="mt-4 w-full max-w-md">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full transition-all duration-300 ${low ? 'bg-[#E8262C]' : 'bg-[#035EA1]'}`} style={{ width: `${progressPct}%` }} />
            </div>
            <p className="mt-2 text-center text-sm text-slate-600 tabular-nums">Kod se mijenja automatski · Der Code wechselt automatisch</p>
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-[#E8262C] px-4 py-2 text-center text-sm font-bold text-white">
              Nema veze sa serverom, pokušavam ponovo… · Keine Verbindung, neuer Versuch…
            </p>
          )}
        </section>
      </main>

      <footer className="flex items-center justify-end gap-3 px-4 pb-3 text-xs text-slate-500">
        {!isFullscreen && (
          <button type="button" onClick={goFullscreen} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3">
            <Maximize className="h-4 w-4" /> Puni ekran
          </button>
        )}
        <button
          type="button"
          onClick={() => (confirmSignOut ? void onSignOut() : setConfirmSignOut(true))}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 ${confirmSignOut ? 'bg-[#E8262C] font-bold text-white' : 'border border-slate-300'}`}
        >
          <LogOut className="h-4 w-4" /> {confirmSignOut ? 'Dodirnite ponovo za odjavu' : 'Odjava'}
        </button>
      </footer>
    </div>
  );
}
