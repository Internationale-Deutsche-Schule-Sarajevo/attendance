import { BellRing } from 'lucide-react';
import { useMemo, useState } from 'react';
import { sarajevoHHmm } from '../../domain/anomalies';
import { hoursLabel } from '../../domain/statistics';
import { enablePushOnThisDevice, pushPermission, pushSupport } from '../../lib/push';
import type { QrEventRecord } from '../../types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

/** "Moja statistika" (S05): the employee's own figures per month, from own scans only. */
export function MyStatistics({ events }: { events: QrEventRecord[] }) {
  const rows = useMemo(() => {
    const byDay = new Map<string, QrEventRecord[]>();
    for (const e of events) byDay.set(e.dateKey, [...(byDay.get(e.dateKey) ?? []), e]);
    const byMonth = new Map<string, { days: number; minutes: number; arrivals: number[]; departures: number[] }>();
    for (const [d, evs] of byDay) {
      const sorted = [...evs].sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));
      const first = sorted.find((e) => e.eventType === 'DOLAZAK');
      const last = [...sorted].reverse().find((e) => e.eventType === 'IZLAZAK');
      const m = byMonth.get(d.slice(0, 7)) ?? { days: 0, minutes: 0, arrivals: [], departures: [] };
      if (first) {
        m.days += 1;
        m.arrivals.push(toMin(sarajevoHHmm(first.serverTimestampIso)));
      }
      if (last) m.departures.push(toMin(sarajevoHHmm(last.serverTimestampIso)));
      if (first && last) m.minutes += Math.max(0, Date.parse(last.serverTimestampIso) - Date.parse(first.serverTimestampIso)) / 60000;
      byMonth.set(d.slice(0, 7), m);
    }
    const avg = (xs: number[]) => (xs.length ? fromMin(xs.reduce((a, b) => a + b, 0) / xs.length) : '—');
    return [...byMonth.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([k, m]) => ({
        month: `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}.`,
        days: m.days,
        time: hoursLabel(Math.round(m.minutes)),
        arrival: avg(m.arrivals),
        departure: avg(m.departures),
      }));
  }, [events]);

  return (
    <section className="w-full rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 className="text-xl font-bold text-[#000000]">Moja statistika</h2>
      <p className="mt-1 text-xs text-slate-600">Vaši podaci iz skeniranja, po mjesecima. Ocjenu kašnjenja vidi uprava prema Vašem rasporedu.</p>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Još nema skeniranja.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b-2 border-[#000000]">
                <th className="py-2 pr-3">Mjesec</th>
                <th className="py-2 pr-3">Dana prisustva</th>
                <th className="py-2 pr-3">Evidentirano vrijeme</th>
                <th className="py-2 pr-3">Prosječan dolazak</th>
                <th className="py-2">Prosječan odlazak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {rows.map((r) => (
                <tr key={r.month}>
                  <td className="py-2 pr-3 font-semibold">{r.month}</td>
                  <td className="py-2 pr-3">{r.days}</td>
                  <td className="py-2 pr-3">{r.time}</td>
                  <td className="py-2 pr-3 font-mono">{r.arrival}</td>
                  <td className="py-2 font-mono">{r.departure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Employee devices: push for the monthly report and its reminder (S05). */
export function EmployeePushPanel({ uid }: { uid: string }) {
  const support = pushSupport();
  const [permission, setPermission] = useState(pushPermission());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (support !== 'SUPPORTED') return null;
  const enable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await enablePushOnThisDevice(uid);
      setPermission(pushPermission());
      setMessage(
        r === 'ENABLED'
          ? { ok: true, text: 'Obavijesti su uključene na ovom uređaju.' }
          : { ok: false, text: 'Obavijesti su odbijene. Dozvolite ih u postavkama preglednika, pa pokušajte ponovo.' },
      );
    } catch {
      setMessage({ ok: false, text: 'Uključivanje obavijesti nije uspjelo. Pokušajte ponovo.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="w-full rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="flex items-start gap-2">
        <BellRing className="h-5 w-5 shrink-0 text-[#035EA1]" />
        <div>
          <p className="text-sm font-bold text-[#000000]">Obavijest o mjesečnom izvještaju</p>
          <p className="text-xs text-slate-600">Prvog radnog dana u mjesecu dobit ćete obavijest da je izvještaj za prethodni mjesec spreman.</p>
        </div>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void enable()}
        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold min-h-[44px] disabled:opacity-50 ${
          permission === 'granted' ? 'border border-slate-300 bg-white text-[#000000]' : 'bg-[#035EA1] text-white'
        }`}
      >
        <BellRing className="h-4 w-4" />
        {permission === 'granted' ? 'Ponovo poveži ovaj uređaj' : 'Uključi obavijesti'}
      </button>
      {message && <p className={`text-xs font-semibold ${message.ok ? 'text-[#035EA1]' : 'text-[#E8262C]'}`}>{message.text}</p>}
    </section>
  );
}
