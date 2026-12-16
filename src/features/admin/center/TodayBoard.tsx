import { Clock, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { sarajevoHHmm } from '../../../domain/anomalies';
import { getTodaySarajevoDateKey } from '../../../domain/attendanceLogic';
import { GROUP_LABELS, TODAY_STATE_LABELS, todayBoard, type TodayRow, type TodayState } from '../../../domain/statistics';
import { saveWorkRules } from '../../../infrastructure/firestoreRepo';
import { signalFeedback } from '../../../lib/feedback';
import type { DailyRecord, EmployeeProfile, QrEventRecord, RecordingRegime } from '../../../types';
import type { ControlState } from '../useControlSources';

type Filter = 'SVI' | TodayState | 'KASNE';

const STATE_STYLE: Record<TodayState, string> = {
  U_SKOLI: 'bg-[#035EA1] text-white',
  OTISAO: 'bg-slate-200 text-[#000000]',
  NIJE_DOSAO: 'bg-[#FFCB29] text-[#000000]',
  SLOBODAN: 'bg-[#08ABE6]/20 text-[#000000]',
};

/** "Danas" (S05, DL-024): who is in, who left, who is not here yet, who is late, who is off and why. */
export function TodayBoard({
  currentUser,
  employees,
  regimes,
  qrEvents,
  dailyRecords,
  control,
  readOnly,
  onRefresh,
  onOpenPerson,
}: {
  currentUser: EmployeeProfile;
  employees: EmployeeProfile[];
  regimes: RecordingRegime[];
  qrEvents: QrEventRecord[];
  dailyRecords: DailyRecord[];
  control: ControlState;
  readOnly: boolean;
  onRefresh: () => Promise<void>;
  onOpenPerson?: (uid: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<Filter>('SVI');
  const [refreshing, setRefreshing] = useState(false);
  const [hours, setHours] = useState<{ start: string; end: string } | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const todayKey = getTodaySarajevoDateKey();
  const nowHHmm = sarajevoHHmm(new Date().toISOString());
  const rows = useMemo(
    () =>
      todayBoard({ todayKey, nowHHmm, employees, regimes, events: qrEvents, records: dailyRecords, sources: control.sources }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayKey, nowHHmm, employees, regimes, qrEvents, dailyRecords, control.sources, tick],
  );
  const count = (f: Filter) => rows.filter((r) => match(r, f)).length;
  const shown = rows.filter((r) => match(r, filter));

  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const h = hours ?? { start: control.workRules.staffStartTime, end: control.workRules.staffEndTime };
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const saveHours = async () => {
    if (!hours || !hhmm.test(hours.start) || !hhmm.test(hours.end) || hours.start >= hours.end) return;
    await saveWorkRules({ staffStartTime: hours.start, staffEndTime: hours.end }, currentUser.uid);
    await control.reload();
    setHours(null);
    signalFeedback({ kind: 'success', title: 'Radno vrijeme sačuvano', detail: `${hours.start}–${hours.end}` });
  };

  const chips: Array<{ key: Filter; label: string }> = [
    { key: 'SVI', label: 'Svi' },
    { key: 'U_SKOLI', label: TODAY_STATE_LABELS.U_SKOLI },
    { key: 'KASNE', label: 'Kasne' },
    { key: 'NIJE_DOSAO', label: TODAY_STATE_LABELS.NIJE_DOSAO },
    { key: 'OTISAO', label: 'Otišli' },
    { key: 'SLOBODAN', label: 'Slobodni' },
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4" aria-label="Danas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#035EA1]" /> Danas · {todayKey.slice(8, 10)}.{todayKey.slice(5, 7)}. · {nowHHmm}
          </h2>
          <p className="text-xs text-slate-600">
            Nastavnici se porede s prvim časom i slobodni su nakon zadnjeg časa. Ostalo osoblje radi {control.workRules.staffStartTime}–
            {control.workRules.staffEndTime}, osim osoba s upisanim vlastitim radnim vremenom u Spisku zaposlenih. Nedostajući
            dolazak nije automatski neopravdano odsustvo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#000000]">
              Radno vrijeme ostalih
              <input
                type="time"
                value={h.start}
                onChange={(e) => setHours({ ...h, start: e.target.value })}
                aria-label="Početak rada"
                className="rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs min-h-[40px]"
              />
              –
              <input
                type="time"
                value={h.end}
                onChange={(e) => setHours({ ...h, end: e.target.value })}
                aria-label="Kraj rada"
                className="rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs min-h-[40px]"
              />
              {hours !== null && (hours.start !== control.workRules.staffStartTime || hours.end !== control.workRules.staffEndTime) && (
                <button type="button" onClick={() => void saveHours()} className="rounded-lg bg-[#035EA1] px-3 py-1.5 text-xs font-semibold text-white min-h-[40px]">
                  Sačuvaj
                </button>
              )}
            </label>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#000000] min-h-[40px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Osvježi
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(['U_SKOLI', 'KASNE', 'NIJE_DOSAO', 'OTISAO', 'SLOBODAN'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(filter === k ? 'SVI' : k)}
            className={`rounded-xl border p-3 text-left min-h-[64px] ${filter === k ? 'border-[#035EA1] ring-2 ring-[#035EA1]/30' : 'border-slate-200'}`}
          >
            <p className="text-[11px] font-semibold text-slate-600">{chips.find((c) => c.key === k)?.label}</p>
            <p className={`text-2xl font-bold tabular-nums ${k === 'KASNE' && count(k) > 0 ? 'text-[#E8262C]' : 'text-[#000000]'}`}>{count(k)}</p>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b-2 border-[#000000] text-[#000000]">
              <th className="py-2 pr-3">Zaposleni</th>
              <th className="py-2 pr-3">Grupa</th>
              <th className="py-2 pr-3">Stanje</th>
              <th className="py-2 pr-3">Treba početi</th>
              <th className="py-2 pr-3">Dolazak</th>
              <th className="py-2 pr-3">Kašnjenje</th>
              <th className="py-2 pr-3">Zadnje skeniranje</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {shown.map((r) => (
              <tr key={r.uid}>
                <td className="py-2 pr-3 font-semibold text-[#000000]">
                  {onOpenPerson ? (
                    <button type="button" onClick={() => onOpenPerson(r.uid)} className="text-left text-[#035EA1] hover:underline">
                      {r.fullName}
                    </button>
                  ) : (
                    r.fullName
                  )}
                </td>
                <td className="py-2 pr-3 text-slate-600">{GROUP_LABELS[r.group]}</td>
                <td className="py-2 pr-3">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE_STYLE[r.state]}`}>{TODAY_STATE_LABELS[r.state]}</span>
                  {r.reason && <span className="ml-1.5 text-[11px] text-slate-600">{r.reason}</span>}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">
                  {r.expectedStart ?? '—'}
                  {r.lessonsToday > 0 && <span className="ml-1 font-sans text-[11px] text-slate-500">({r.lessonsToday} čas.)</span>}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">{r.arrival ?? '—'}</td>
                <td className={`py-2 pr-3 font-semibold tabular-nums ${r.lateMinutes > 0 ? 'text-[#E8262C]' : 'text-slate-500'}`}>
                  {r.lateMinutes > 0 ? `${r.lateMinutes} min` : '—'}
                </td>
                <td className="py-2 pr-3 font-mono tabular-nums">{r.lastEvent ?? '—'}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-slate-500">
                  Nema osoba u ovoj grupi.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function match(r: TodayRow, f: Filter): boolean {
  if (f === 'SVI') return true;
  if (f === 'KASNE') return r.lateMinutes > 0;
  return r.state === f;
}
