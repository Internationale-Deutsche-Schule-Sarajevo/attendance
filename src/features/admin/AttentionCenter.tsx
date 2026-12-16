import { AlertTriangle, BellRing, CalendarX, CheckCircle2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ANOMALY_LABELS,
  detectDayAnomalies,
  fixedPublicHolidays,
  planMonthLock,
  type Anomaly,
} from '../../domain/anomalies';
import { getTodaySarajevoDateKey } from '../../domain/attendanceLogic';
import {
  fetchMonthAttendance,
  fetchNonWorkingDays,
  lockMonthRecords,
  saveNonWorkingDays,
} from '../../infrastructure/firestoreRepo';
import { enablePushOnThisDevice, pushPermission, pushSupport, sendTestPush } from '../../lib/push';
import type { DailyRecord, EmployeeProfile, QrEventRecord, QrRejectedAttempt, RecordingRegime } from '../../types';

interface AttentionCenterProps {
  currentUser: EmployeeProfile;
  employees: EmployeeProfile[];
  regimes: RecordingRegime[];
  readOnly: boolean;
  onOpenDay: (employee: EmployeeProfile, record: DailyRecord | null, dateKey: string) => void;
  onChanged: () => Promise<void>;
}

/** Every date of a month up to (not including) today, plus today when `includeToday`. */
function daysOfMonth(monthKey: string, todayKey: string): string[] {
  const [y, m] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = 1; d <= last; d += 1) {
    const key = `${monthKey}-${String(d).padStart(2, '0')}`;
    if (key <= todayKey) out.push(key);
  }
  return out;
}

const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
const monthLabel = (monthKey: string) => {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}.`;
};
const shortDate = (dateKey: string) => `${dateKey.slice(8, 10)}.${dateKey.slice(5, 7)}.`;

/** DL-019: only the days that need a look, and the whole month closed in one step. */
export function AttentionCenter({ currentUser, employees, regimes, readOnly, onOpenDay, onChanged }: AttentionCenterProps) {
  const todayKey = getTodaySarajevoDateKey();
  const [monthKey, setMonthKey] = useState(todayKey.slice(0, 7));
  const [data, setData] = useState<{ records: DailyRecord[]; events: QrEventRecord[]; rejected: QrRejectedAttempt[] } | null>(null);
  const [nonWorking, setNonWorking] = useState<string[]>([]);
  const [newDay, setNewDay] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmLock, setConfirmLock] = useState(false);
  const [locking, setLocking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [month, days] = await Promise.all([fetchMonthAttendance(monthKey), fetchNonWorkingDays()]);
      setData(month);
      setNonWorking(days);
    } catch {
      setError('Podatke za mjesec nije moguće učitati. Pokušajte ponovo.');
    } finally {
      setLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const nonWorkingSet = useMemo(
    () => new Set([...nonWorking, ...fixedPublicHolidays(Number(monthKey.slice(0, 4)))]),
    [nonWorking, monthKey],
  );

  const anomalies = useMemo<Anomaly[]>(() => {
    if (!data) return [];
    const requiresQr = new Map(regimes.map((r) => [r.regimeId, r.requiresQrPresence]));
    const people = employees.map((e) => ({
      uid: e.uid,
      fullName: e.fullName,
      active: e.active,
      requiresQr: requiresQr.get(e.recordingRegimeId) ?? true,
    }));
    return daysOfMonth(monthKey, todayKey).flatMap((dateKey) =>
      detectDayAnomalies({
        dateKey,
        employees: people,
        events: data.events.filter((e) => e.dateKey === dateKey),
        rejected: data.rejected.filter((r) => r.dateKey === dateKey),
        records: data.records.filter((r) => r.dateKey === dateKey),
        dayOver: dateKey < todayKey,
        nonWorkingDays: nonWorkingSet,
      }),
    );
  }, [data, employees, regimes, monthKey, todayKey, nonWorkingSet]);

  const plan = useMemo(
    () => (data ? planMonthLock(data.records, monthKey, todayKey, anomalies) : { lock: [], skipped: [] }),
    [data, monthKey, todayKey, anomalies],
  );

  const grouped = useMemo(() => {
    const byKey = new Map<string, Anomaly[]>();
    for (const a of anomalies) {
      const k = `${a.dateKey}|${a.employeeId}`;
      byKey.set(k, [...(byKey.get(k) ?? []), a]);
    }
    return [...byKey.values()].sort(
      (x, y) => y[0].dateKey.localeCompare(x[0].dateKey) || x[0].employeeName.localeCompare(y[0].employeeName, 'bs'),
    );
  }, [anomalies]);

  const handleLock = async () => {
    setLocking(true);
    setError(null);
    try {
      const n = await lockMonthRecords(plan.lock, currentUser, monthKey);
      setNotice(`Zaključano ${n} ${n === 1 ? 'dan' : 'dana'} za ${monthLabel(monthKey)}. Otvoreno ostaje: ${plan.skipped.length}.`);
      setConfirmLock(false);
      await Promise.all([load(), onChanged()]);
    } catch {
      setError('Zaključavanje nije uspjelo. Ništa od neuspjelog dijela nije promijenjeno; pokušajte ponovo.');
    } finally {
      setLocking(false);
    }
  };

  const updateNonWorking = async (next: string[]) => {
    setError(null);
    try {
      await saveNonWorkingDays(next, currentUser.uid);
      setNonWorking([...new Set(next)].sort());
    } catch {
      setError('Neradni dani nisu sačuvani. Pokušajte ponovo.');
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#000000]">Zahtijeva pažnju</h2>
          <p className="text-xs text-slate-600">
            Kompletni QR dani ne traže ništa. Ovdje su samo dani koje treba pogledati.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="attention-month" className="text-xs font-semibold text-[#000000]">
            Mjesec:
          </label>
          <input
            id="attention-month"
            type="month"
            value={monthKey}
            max={todayKey.slice(0, 7)}
            onChange={(e) => e.target.value && setMonthKey(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-[#000000] min-h-[44px]"
          />
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Osvježi"
            className="rounded-lg border border-slate-300 p-2 text-[#035EA1] hover:bg-slate-50 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs text-[#E8262C]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-[#08ABE6] bg-[#08ABE6]/10 p-3 text-xs text-[#000000]">
          {notice}
        </p>
      )}

      {!readOnly && <PushPanel uid={currentUser.uid} />}

      {/* Month lock */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#000000]">
            <p className="font-bold">Zaključavanje mjeseca — {monthLabel(monthKey)}</p>
            <p className="text-xs text-slate-600">
              Spremno za zaključavanje: <strong>{plan.lock.length}</strong> · Ostaje otvoreno:{' '}
              <strong>{plan.skipped.length}</strong>
            </p>
          </div>
          {!readOnly && !confirmLock && (
            <button
              type="button"
              disabled={plan.lock.length === 0 || loading}
              onClick={() => setConfirmLock(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
            >
              <Lock className="h-4 w-4" />
              Zaključaj mjesec
            </button>
          )}
        </div>
        {confirmLock && (
          <div className="mt-3 rounded-lg border border-[#FFCB29] bg-[#FFCB29]/20 p-3 text-xs text-[#000000] space-y-2">
            <p>
              Biće verificirano <strong>{plan.lock.length}</strong> kompletnih dana bez otvorenih problema. Svaka promjena
              upisuje se u revizijski trag. Dani s problemom ostaju otvoreni.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={locking}
                onClick={() => void handleLock()}
                className="rounded-lg bg-[#035EA1] px-4 py-2 font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
              >
                {locking ? 'Zaključavanje...' : 'Potvrdi zaključavanje'}
              </button>
              <button
                type="button"
                disabled={locking}
                onClick={() => setConfirmLock(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-[#000000] hover:bg-slate-50 min-h-[44px]"
              >
                Odustani
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Attention list */}
      {loading && !data ? (
        <p className="text-sm text-slate-600">Učitavanje...</p>
      ) : grouped.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-slate-200 p-4 text-sm text-[#000000]">
          <CheckCircle2 className="h-5 w-5 text-[#035EA1]" />
          Nema dana koji traže pažnju u ovom mjesecu.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {grouped.map((items) => {
            const { dateKey, employeeId, employeeName } = items[0];
            const emp = employees.find((e) => e.uid === employeeId);
            const rec = data?.records.find((r) => r.employeeId === employeeId && r.dateKey === dateKey) ?? null;
            return (
              <li key={`${dateKey}|${employeeId}`} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#000000]">
                    {shortDate(dateKey)} · {employeeName}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {items.map((a) => (
                      <li key={a.code} className="flex items-start gap-1.5 text-xs text-[#000000]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#E8262C]" />
                        <span>
                          <strong>{ANOMALY_LABELS[a.code]}</strong> — {a.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                {!readOnly && emp && (
                  <button
                    type="button"
                    onClick={() => onOpenDay(emp, rec, dateKey)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#035EA1] hover:bg-slate-50 min-h-[40px]"
                  >
                    Otvori dan
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Non-working days */}
      <div className="rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-start gap-2">
          <CalendarX className="h-5 w-5 shrink-0 text-[#035EA1]" />
          <div>
            <p className="text-sm font-bold text-[#000000]">Neradni dani</p>
            <p className="text-xs text-slate-600">
              Državni praznici sa stalnim datumom ugrađeni su. Ovdje dodajte vjerske praznike i školski raspust, da
              sistem ne javlja „radni dan bez evidencije“ kada se ne radi.
            </p>
          </div>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={newDay}
              onChange={(e) => setNewDay(e.target.value)}
              aria-label="Neradni dan"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-[#000000] min-h-[44px]"
            />
            <button
              type="button"
              disabled={!newDay}
              onClick={() => {
                void updateNonWorking([...nonWorking, newDay]);
                setNewDay('');
              }}
              className="rounded-lg bg-[#035EA1] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
            >
              Dodaj
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {nonWorking
            .filter((d) => d.startsWith(monthKey.slice(0, 4)))
            .map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-2.5 py-1 text-[11px] text-[#000000]">
                {shortDate(d)}
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Ukloni ${d}`}
                    onClick={() => void updateNonWorking(nonWorking.filter((x) => x !== d))}
                    className="text-[#E8262C] font-bold px-1"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
        </div>
      </div>
    </section>
  );
}

const PUSH_SUPPORT_TEXT: Record<Exclude<ReturnType<typeof pushSupport>, 'SUPPORTED'>, string> = {
  NEEDS_HOME_SCREEN:
    'Na iPhoneu obavijesti rade samo iz aplikacije na početnom ekranu: u Safariju dodirnite „Dijeli“ → „Dodaj na početni ekran“, otvorite aplikaciju odatle i vratite se ovdje.',
  UNSUPPORTED: 'Ovaj preglednik ne podržava obavijesti. Koristite Chrome, Edge, Firefox ili Safari (iOS 16.4+).',
  INSECURE_PAGE: 'Obavijesti rade samo na službenoj https adresi aplikacije.',
};

/** DL-020: the admin switches daily notifications on for this device, once. */
function PushPanel({ uid }: { uid: string }) {
  const support = pushSupport();
  const [permission, setPermission] = useState(pushPermission());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const enable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await enablePushOnThisDevice(uid);
      setPermission(pushPermission());
      setMessage(
        r === 'ENABLED'
          ? { ok: true, text: 'Obavijesti su uključene na ovom uređaju.' }
          : { ok: false, text: 'Obavijesti su odbijene. Dozvolite ih u postavkama preglednika za ovu stranicu, pa pokušajte ponovo.' },
      );
    } catch {
      setMessage({ ok: false, text: 'Uključivanje obavijesti nije uspjelo. Pokušajte ponovo.' });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await sendTestPush();
      setMessage({ ok: r.ok, text: r.message });
    } catch {
      setMessage({ ok: false, text: 'Probna obavijest nije poslana. Provjerite internet vezu.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <BellRing className="h-5 w-5 shrink-0 text-[#035EA1]" />
        <div>
          <p className="text-sm font-bold text-[#000000]">Obavijesti na ovom uređaju</p>
          <p className="text-xs text-slate-600">
            Svaki dan u 18:00 dobijate obavijest samo ako nešto traži pažnju. Obavijest sadrži broj stavki, bez imena.
          </p>
        </div>
      </div>
      {support !== 'SUPPORTED' ? (
        <p className="rounded-lg border border-[#FFCB29] bg-[#FFCB29]/20 p-3 text-xs text-[#000000]">{PUSH_SUPPORT_TEXT[support]}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {permission !== 'granted' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void enable()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
            >
              <BellRing className="h-4 w-4" />
              Uključi obavijesti
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void enable()}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 disabled:opacity-50 min-h-[44px]"
              >
                Ponovo poveži ovaj uređaj
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void test()}
                className="rounded-lg bg-[#035EA1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
              >
                Pošalji probnu obavijest
              </button>
            </>
          )}
        </div>
      )}
      {message && (
        <p
          role="status"
          className={`rounded-lg border p-3 text-xs ${message.ok ? 'border-[#08ABE6] bg-[#08ABE6]/10 text-[#000000]' : 'border-[#E8262C]/40 bg-[#E8262C]/5 text-[#E8262C]'}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
