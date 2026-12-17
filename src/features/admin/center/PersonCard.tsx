import { Archive, Ban, CheckCircle2, LogOut, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sarajevoHHmm } from '../../../domain/anomalies';
import { getCurrentMonthKey, getTodaySarajevoDateKey } from '../../../domain/attendanceLogic';
import { DELIVERY_METHOD_LABELS, ROLE_LABELS, SIGNATURE_STATUS_LABELS } from '../../../domain/bosnianDictionary';
import { computeStats, GROUP_LABELS, hoursLabel } from '../../../domain/statistics';
import { displayName, staffEntryFor } from '../../../domain/teachingControl';
import { fetchAdminActions, type AdminActionLog } from '../../../infrastructure/firestoreRepo';
import { runPersonAction, type PersonAction } from '../../../lib/adminApi';
import { signalFeedback } from '../../../lib/feedback';
import type {
  CorrectionRequest,
  DailyRecord,
  EmployeeProfile,
  MonthlyDelivery,
  QrEventRecord,
  QrRejectedAttempt,
  RecordingRegime,
  UserRole,
} from '../../../types';
import { computeAnomaliesForDays, daysOfMonth } from '../monthAnomalies';
import type { ControlState } from '../useControlSources';

const CONFIRM: Partial<Record<PersonAction, string>> = {
  block: 'Blokirati račun? Osoba se više ne može prijaviti niti skenirati dok je ne odblokirate.',
  archive: 'Arhivirati osobu? Račun se blokira i skriva s lista; svi zapisi ostaju sačuvani.',
  signout: 'Odjaviti osobu sa svih uređaja? Morat će se ponovo prijaviti; obavijesti na njenim uređajima se gase.',
  delete: 'Obrisati profil? Moguće je samo ako osoba nema nijedan zapis; inače je arhivirajte.',
};

const DONE: Record<PersonAction, string> = {
  block: 'Račun blokiran.',
  unblock: 'Račun odblokiran.',
  role: 'Uloga promijenjena.',
  archive: 'Osoba arhivirana.',
  restore: 'Osoba vraćena iz arhive (račun ostaje blokiran).',
  signout: 'Osoba odjavljena sa svih uređaja.',
  delete: 'Profil obrisan.',
};

/** Person card (S05, DL-024): everything about one person and every admin power in one place. */
export function PersonCard({
  employee,
  currentUser,
  readOnly,
  regimes,
  control,
  qrEvents,
  dailyRecords,
  rejectedAttempts,
  correctionRequests,
  monthlyDeliveries,
  onResolveRequest,
  onClose,
  onChanged,
}: {
  employee: EmployeeProfile;
  currentUser: EmployeeProfile;
  readOnly: boolean;
  regimes: RecordingRegime[];
  control: ControlState;
  qrEvents: QrEventRecord[];
  dailyRecords: DailyRecord[];
  rejectedAttempts: QrRejectedAttempt[];
  correctionRequests: CorrectionRequest[];
  monthlyDeliveries: MonthlyDelivery[];
  onResolveRequest: (req: CorrectionRequest, status: 'ODOBREN' | 'ODBIJEN') => Promise<void>;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<PersonAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [role, setRole] = useState<UserRole>(employee.role);
  const [history, setHistory] = useState<AdminActionLog[] | null>(null);
  const self = employee.uid === currentUser.uid;
  const entry = staffEntryFor(employee, control.staff);
  const name = displayName(employee, control.staff);
  const todayKey = getTodaySarajevoDateKey();
  const monthKey = getCurrentMonthKey();

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await fetchAdminActions(employee.uid, 50));
    } catch {
      setHistory([]);
    }
  }, [employee.uid]);
  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const mine = useMemo(
    () => ({
      events: qrEvents.filter((e) => e.employeeId === employee.uid),
      records: dailyRecords.filter((r) => r.employeeId === employee.uid),
      rejected: rejectedAttempts.filter((r) => r.employeeId === employee.uid),
    }),
    [qrEvents, dailyRecords, rejectedAttempts, employee.uid],
  );
  const month = useMemo(() => {
    const days = daysOfMonth(monthKey, todayKey);
    const anomalies = computeAnomaliesForDays(mine, [employee], regimes, days, todayKey, control.sources);
    const [s] = computeStats({ days, todayKey, employees: [employee], regimes, data: mine, requests: correctionRequests, anomalies, sources: control.sources });
    return { s, anomalies };
  }, [mine, employee, regimes, monthKey, todayKey, control.sources, correctionRequests]);
  const recentDays = useMemo(() => {
    const by = new Map<string, QrEventRecord[]>();
    for (const e of mine.events) by.set(e.dateKey, [...(by.get(e.dateKey) ?? []), e]);
    return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10);
  }, [mine.events]);
  const openRequests = correctionRequests.filter((r) => r.employeeId === employee.uid && (r.status === 'PODNESEN' || r.status === 'U_RAZMATRANJU'));
  const deliveries = monthlyDeliveries.filter((d) => d.employeeId === employee.uid).sort((a, b) => b.monthKey.localeCompare(a.monthKey)).slice(0, 6);
  const hasRecords = mine.events.length + mine.records.length + mine.rejected.length + deliveries.length > 0 || correctionRequests.some((r) => r.employeeId === employee.uid);

  const run = async (action: PersonAction) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await runPersonAction(employee.uid, action, action === 'role' ? role : undefined);
      const extra = r.devicesRemoved ? ` Uklonjenih uređaja za obavijesti: ${r.devicesRemoved}.` : '';
      setMessage({ ok: true, text: DONE[action] + extra });
      signalFeedback({ kind: 'success', title: DONE[action] });
      setConfirm(null);
      await onChanged();
      if (action === 'delete') onClose();
      else await loadHistory();
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Radnja nije izvršena.';
      setMessage({ ok: false, text });
      signalFeedback({ kind: 'error', title: 'Radnja nije izvršena', detail: text });
    } finally {
      setBusy(false);
    }
  };

  const ask = (action: PersonAction) => (CONFIRM[action] ? setConfirm(action) : void run(action));
  const status = employee.archived ? 'Arhiviran' : employee.active ? 'Aktivan' : 'Blokiran';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold min-h-[44px] disabled:opacity-50';
  const s = month.s;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#000000]/65 p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={`Kartica osobe: ${name}`}>
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#000000]">{name}</h2>
            <p className="text-xs text-slate-600">
              <span className="font-mono">{employee.email}</span> · {entry ? GROUP_LABELS[entry.group] : 'nije na spisku zaposlenih'} ·{' '}
              {ROLE_LABELS[employee.role]}
              {entry?.workStart && entry.workEnd ? ` · radno vrijeme ${entry.workStart}–${entry.workEnd}` : ''}
            </p>
            <span
              className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                status === 'Aktivan' ? 'bg-[#035EA1] text-white' : status === 'Blokiran' ? 'bg-[#E8262C] text-white' : 'bg-slate-200 text-[#000000]'
              }`}
            >
              {status}
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="Zatvori" className="rounded-lg p-2 hover:bg-slate-100 min-h-[44px] min-w-[44px]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {message && (
          <p role="status" className={`rounded-lg px-3 py-2 text-xs font-semibold ${message.ok ? 'bg-[#08ABE6]/10 text-[#000000]' : 'bg-[#E8262C]/10 text-[#E8262C]'}`}>
            {message.text}
          </p>
        )}

        {s && (
          <section>
            <h3 className="text-sm font-bold text-[#000000]">Ovaj mjesec</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
              <Fig label="Prisutan / radnih dana" value={`${s.presentDays} / ${s.workingDays}`} />
              <Fig label="Kašnjenje" value={`${s.lateMinutes} min (${s.lateDays} d)`} alert={s.lateMinutes > 0} />
              <Fig label="Tačnost" value={s.punctuality === null ? '—' : `${s.punctuality} %`} />
              <Fig label="Radno vrijeme" value={`${hoursLabel(s.workedMinutes)}${s.normMinutes ? ` / ${hoursLabel(s.normMinutes)}` : ''}`} />
              <Fig label="Bez evidencije" value={String(s.missingDays)} alert={s.missingDays > 0} />
              <Fig label="Upisano odsustvo" value={String(s.absenceDays)} />
              <Fig label="Zahtjevi (odobreno)" value={`${s.requests} (${s.requestsApproved})`} />
              <Fig label="Odbijeni skenovi" value={String(s.rejectedScans)} />
            </div>
            {month.anomalies.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-[11px] text-slate-700">
                {month.anomalies.slice(-8).map((a) => (
                  <li key={`${a.code}-${a.dateKey}`}>
                    {a.dateKey.slice(8, 10)}.{a.dateKey.slice(5, 7)}. — {a.detail}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section>
          <h3 className="text-sm font-bold text-[#000000]">Zadnji dani</h3>
          {recentDays.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">Nema skeniranja u učitanom periodu.</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-xs">
              {recentDays.map(([d, evs]) => (
                <li key={d} className="font-mono tabular-nums">
                  {d.slice(8, 10)}.{d.slice(5, 7)}.{' '}
                  {[...evs]
                    .sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso))
                    .map((e) => `${e.eventType === 'DOLAZAK' ? '↘' : e.eventType === 'IZLAZAK' ? '↗' : '↩'} ${sarajevoHHmm(e.serverTimestampIso)}`)
                    .join('  ')}
                </li>
              ))}
            </ul>
          )}
        </section>

        {openRequests.length > 0 && (
          <section>
            <h3 className="text-sm font-bold text-[#000000]">Otvoreni zahtjevi za ispravku</h3>
            <div className="mt-2 space-y-2">
              {openRequests.map((r) => (
                <div key={r.requestId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs">
                  <div>
                    <p className="font-semibold">{r.dateKey} · {r.requestedChange}</p>
                    <p className="text-slate-600">{r.description}</p>
                  </div>
                  {!readOnly && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void onResolveRequest(r, 'ODOBREN')} className={`${btn} border-[#035EA1] bg-[#035EA1] text-white`}>
                        <CheckCircle2 className="h-4 w-4" /> Odobri
                      </button>
                      <button type="button" onClick={() => void onResolveRequest(r, 'ODBIJEN')} className={`${btn} border-[#E8262C]/40 text-[#E8262C]`}>
                        Odbij
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <h3 className="text-sm font-bold text-[#000000]">Mjesečni izvještaji</h3>
          {deliveries.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">Još nema uručenih izvještaja.</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-xs">
              {deliveries.map((d) => (
                <li key={d.deliveryId}>
                  {d.monthKey}: {DELIVERY_METHOD_LABELS[d.deliveryMethod]} · {d.deliveryDate || '—'} · <strong>{SIGNATURE_STATUS_LABELS[d.signatureStatus]}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!readOnly && (
          <section className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#000000]">Ovlasti</h3>
            {confirm ? (
              <div className="rounded-lg border border-[#FFCB29] bg-[#FFCB29]/20 p-3 text-xs space-y-2">
                <p className="font-semibold text-[#000000]">{CONFIRM[confirm]}</p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void run(confirm)} className={`${btn} border-[#E8262C] bg-[#E8262C] text-white`}>
                    Da, izvrši
                  </button>
                  <button type="button" disabled={busy} onClick={() => setConfirm(null)} className={`${btn} border-slate-300`}>
                    Odustani
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {!self &&
                  !employee.archived &&
                  (employee.active ? (
                    <button type="button" disabled={busy} onClick={() => ask('block')} className={`${btn} border-[#E8262C]/40 text-[#E8262C]`}>
                      <Ban className="h-4 w-4" /> Blokiraj
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => ask('unblock')} className={`${btn} border-[#035EA1] text-[#035EA1]`}>
                      <ShieldCheck className="h-4 w-4" /> Odblokiraj
                    </button>
                  ))}
                <button type="button" disabled={busy} onClick={() => ask('signout')} className={`${btn} border-slate-300 text-[#000000]`}>
                  <LogOut className="h-4 w-4" /> Odjavi sa svih uređaja
                </button>
                {!self &&
                  (employee.archived ? (
                    <button type="button" disabled={busy} onClick={() => ask('restore')} className={`${btn} border-slate-300 text-[#000000]`}>
                      <RotateCcw className="h-4 w-4" /> Vrati iz arhive
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => ask('archive')} className={`${btn} border-slate-300 text-[#000000]`}>
                      <Archive className="h-4 w-4" /> Arhiviraj
                    </button>
                  ))}
                {!self && !hasRecords && (
                  <button type="button" disabled={busy} onClick={() => ask('delete')} className={`${btn} border-[#E8262C]/40 text-[#E8262C]`}>
                    <Trash2 className="h-4 w-4" /> Obriši profil (nema zapisa)
                  </button>
                )}
              </div>
            )}
            {!self && (
              <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#000000]">
                Uloga
                <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs min-h-[44px]">
                  {(['employee', 'management', 'admin', 'kiosk'] as const).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                {role !== employee.role && (
                  <button type="button" disabled={busy} onClick={() => void run('role')} className={`${btn} border-[#035EA1] bg-[#035EA1] text-white`}>
                    Sačuvaj ulogu
                  </button>
                )}
              </label>
            )}
            <p className="text-[11px] text-slate-500">
              Zapisi o radnom vremenu se nikad ne brišu; greške se ispravljaju uz trag u reviziji. Svaka radnja ovdje se bilježi.
            </p>
          </section>
        )}

        <section>
          <h3 className="text-sm font-bold text-[#000000]">Historija radnji</h3>
          {history === null ? (
            <p className="mt-1 text-xs text-slate-500">Učitavanje…</p>
          ) : history.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">Nema zabilježenih radnji.</p>
          ) : (
            <ul className="mt-1 space-y-0.5 text-xs">
              {history.map((h) => (
                <li key={h.actionId}>
                  {formatAt(h.at)} — {h.label}
                  {h.detail ? ` (${h.detail})` : ''} · <span className="font-mono">{h.byEmail}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Fig({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 p-2">
      <p className="text-[11px] text-slate-600">{label}</p>
      <p className={`font-bold tabular-nums ${alert ? 'text-[#E8262C]' : 'text-[#000000]'}`}>{value}</p>
    </div>
  );
}

function formatAt(at: AdminActionLog['at']): string {
  const d = typeof at === 'string' ? new Date(at) : at?.toDate?.();
  if (!d || Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('bs-BA', { timeZone: 'Europe/Sarajevo', dateStyle: 'short', timeStyle: 'short' }).format(d);
}
