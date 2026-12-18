import { BarChart3, Download, FileText } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ANOMALY_LABELS } from '../../../domain/anomalies';
import { getCurrentMonthKey, getTodaySarajevoDateKey } from '../../../domain/attendanceLogic';
import { archiveJson, archiveSheet } from '../../../domain/archiveExport';
import { downloadBlob, downloadXlsx, exportToPdf } from '../../../domain/exportUtils';
import {
  computeStats,
  daysBetween,
  GROUP_LABELS,
  groupTotals,
  hoursLabel,
  monthsOf,
  schoolYearRange,
  topBy,
  totalsOf,
  type PersonStats,
  type StatsTotals,
} from '../../../domain/statistics';
import { backupJson } from '../../../domain/backup';
import { fetchArchive, fetchAttendanceRange, fetchBackupStatus, fetchFullBackup, markBackupDone } from '../../../infrastructure/firestoreRepo';
import { auth } from '../../../lib/firebase/client';
import type { CorrectionRequest, EmployeeProfile, RecordingRegime } from '../../../types';
import { computeAnomaliesForDays, type MonthData } from '../monthAnomalies';
import type { ControlState } from '../useControlSources';
import { MonthBars } from './MonthBars';

type Period = 'month' | 'year' | 'custom';
type SortKey = keyof PersonStats;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const monthShort = (mk: string) => `${MONTHS[Number(mk.slice(5, 7)) - 1]} ${mk.slice(2, 4)}`;
const bs = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}.`;
const pctLabel = (v: number | null) => (v === null ? '—' : `${v} %`);

const COLUMNS: Array<{ key: SortKey; label: string; value: (r: PersonStats | StatsTotals) => string | number }> = [
  { key: 'workingDays', label: 'Radnih dana', value: (r) => r.workingDays },
  { key: 'presentDays', label: 'Prisutan', value: (r) => r.presentDays },
  { key: 'absenceDays', label: 'Upisano odsustvo', value: (r) => r.absenceDays },
  { key: 'missingDays', label: 'Bez evidencije', value: (r) => r.missingDays },
  { key: 'lateDays', label: 'Dana kašnjenja', value: (r) => r.lateDays },
  { key: 'lateMinutes', label: 'Kašnjenje (min)', value: (r) => r.lateMinutes },
  { key: 'punctuality', label: 'Tačnost', value: (r) => pctLabel(r.punctuality) },
  { key: 'workedMinutes', label: 'Radno vrijeme', value: (r) => hoursLabel(r.workedMinutes) },
  { key: 'normMinutes', label: 'Norma (ostalo osoblje)', value: (r) => (r.normMinutes > 0 ? hoursLabel(r.normMinutes) : '—') },
  { key: 'lessonsLate', label: 'Časova kasnilo', value: (r) => r.lessonsLate },
  { key: 'earlyDepartures', label: 'Raniji odlazak', value: (r) => r.earlyDepartures },
  { key: 'exitsDuringLessons', label: 'Izlazak tokom časa', value: (r) => r.exitsDuringLessons },
  { key: 'requests', label: 'Zahtjevi (odobreno)', value: (r) => `${r.requests} (${r.requestsApproved})` },
  { key: 'rejectedScans', label: 'Odbijeni skenovi', value: (r) => r.rejectedScans },
];

/** "Statistika" (S05, DL-024): any month, the school year or a chosen range; per person, group and school. */
export function StatisticsCenter({
  employees,
  regimes,
  correctionRequests,
  control,
  onOpenPerson,
}: {
  employees: EmployeeProfile[];
  regimes: RecordingRegime[];
  correctionRequests: CorrectionRequest[];
  control: ControlState;
  onOpenPerson?: (uid: string) => void;
}) {
  const todayKey = getTodaySarajevoDateKey();
  const [period, setPeriod] = useState<Period>('month');
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [custom, setCustom] = useState<[string, string]>([`${getCurrentMonthKey()}-01`, todayKey]);
  const [data, setData] = useState<MonthData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'lateMinutes', desc: true });

  const [from, to] = useMemo((): [string, string] => {
    if (period === 'year') return schoolYearRange(todayKey);
    if (period === 'custom') return custom[0] <= custom[1] ? custom : [custom[1], custom[0]];
    return [`${monthKey}-01`, daysBetween(`${monthKey}-01`, `${monthKey}-31`).filter((d) => d.startsWith(monthKey)).at(-1) ?? `${monthKey}-28`];
  }, [period, monthKey, custom, todayKey]);
  const lastDay = to < todayKey ? to : todayKey;
  const days = useMemo(() => (from <= lastDay ? daysBetween(from, lastDay) : []), [from, lastDay]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(from <= lastDay ? await fetchAttendanceRange(from, lastDay) : { records: [], events: [], rejected: [] });
    } catch {
      setError('Podatke nije moguće učitati. Pokušajte ponovo.');
    } finally {
      setLoading(false);
    }
  }, [from, lastDay]);

  useEffect(() => {
    void load();
  }, [load]);

  const anomalies = useMemo(
    () => (data ? computeAnomaliesForDays(data, employees, regimes, days, todayKey, control.sources) : []),
    [data, employees, regimes, days, todayKey, control.sources],
  );
  const statsFor = useCallback(
    (ds: string[]) =>
      data
        ? computeStats({ days: ds, todayKey, employees, regimes, data, requests: correctionRequests, anomalies, sources: control.sources })
        : [],
    [data, todayKey, employees, regimes, correctionRequests, anomalies, control.sources],
  );
  const rows = useMemo(() => statsFor(days), [statsFor, days]);
  const school = useMemo(() => totalsOf(rows, 'Cijela škola'), [rows]);
  const groups = useMemo(() => groupTotals(rows), [rows]);
  const trend = useMemo(
    () => monthsOf(days).map((mk) => ({ mk, t: totalsOf(statsFor(days.filter((d) => d.startsWith(mk))), mk) })),
    [days, statsFor],
  );
  const sorted = useMemo(() => {
    const v = (r: PersonStats) => (r[sort.key] ?? -1) as number | string;
    return [...rows].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      const c = typeof x === 'string' ? String(x).localeCompare(String(y), 'bs') : (x as number) - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, sort]);
  const periodLabel = `${bs(from)} – ${bs(lastDay)}`;

  const exportExcel = () => {
    const cols = ['Ime i prezime', 'Grupa', ...COLUMNS.map((c) => c.label)];
    downloadXlsx(`statistika_${from}_${lastDay}`, [
      {
        name: 'Osobe',
        preamble: [`Statistika prisustva · ${periodLabel}`],
        headers: cols,
        rows: sorted.map((r) => [r.fullName, GROUP_LABELS[r.group], ...COLUMNS.map((c) => c.value(r))]),
      },
      {
        name: 'Grupe',
        preamble: [`Po grupama · ${periodLabel}`],
        headers: ['Grupa', 'Osoba', ...COLUMNS.map((c) => c.label)],
        rows: [...groups, school].map((g) => [g.label, g.people, ...COLUMNS.map((c) => c.value(g))]),
      },
      {
        name: 'Po mjesecima',
        preamble: [`Cijela škola po mjesecima · ${periodLabel}`],
        headers: ['Mjesec', ...COLUMNS.map((c) => c.label)],
        rows: trend.map(({ mk, t }) => [mk, ...COLUMNS.map((c) => c.value(t))]),
      },
      {
        name: 'Detalji',
        preamble: [`Sve stavke provjera · ${periodLabel}`],
        headers: ['Datum', 'Zaposleni', 'Vrsta', 'Opis'],
        rows: [...anomalies].sort((a, b) => a.dateKey.localeCompare(b.dateKey)).map((a) => [a.dateKey, a.employeeName, ANOMALY_LABELS[a.code], a.detail]),
      },
    ]);
  };

  const [archiving, setArchiving] = useState(false);
  const exportArchive = async () => {
    setArchiving(true);
    setError(null);
    try {
      const a = await fetchArchive(from, lastDay);
      const name = `arhiva_${from}_${lastDay}`;
      const { from: _f, to: _t, ...collections } = a;
      downloadXlsx(name, Object.entries(collections).map(([k, rows]) => archiveSheet(k, rows as unknown as Array<Record<string, unknown>>)));
      downloadBlob(new Blob([archiveJson({ exportedAt: new Date().toISOString(), ...a })], { type: 'application/json' }), `${name}.json`);
    } catch {
      setError('Arhiva nije preuzeta. Provjerite internet vezu i pokušajte ponovo.');
    } finally {
      setArchiving(false);
    }
  };

  // Audit F-03 (DL-029): full, restorable backup of the whole database; reminded monthly.
  const [backingUp, setBackingUp] = useState(false);
  const [lastBackup, setLastBackup] = useState<Date | null | undefined>(undefined);
  useEffect(() => {
    void fetchBackupStatus().then((s) => setLastBackup(s?.lastBackupAt ?? null));
  }, []);
  const exportBackup = async () => {
    setBackingUp(true);
    setError(null);
    try {
      const docs = await fetchFullBackup();
      const stamp = getTodaySarajevoDateKey();
      downloadBlob(new Blob([backupJson(docs, new Date().toISOString())], { type: 'application/json' }), `idss_attendance_kopija_${stamp}.json`);
      const uid = auth.currentUser?.uid;
      if (uid) await markBackupDone(uid, Object.keys(docs).length).catch(() => undefined);
      setLastBackup(new Date());
    } catch {
      setError('Rezervna kopija nije preuzeta. Provjerite internet vezu i pokušajte ponovo.');
    } finally {
      setBackingUp(false);
    }
  };

  const exportPdf = () =>
    void exportToPdf(
      `statistika_${from}_${lastDay}`,
      'Statistika prisustva',
      periodLabel,
      ['Ime i prezime', 'Grupa', 'Radnih d.', 'Prisutan', 'Bez evid.', 'Kašnj. (d)', 'Kašnj. (min)', 'Tačnost', 'Radno vr.', 'Norma'],
      sorted.map((r) => [
        r.fullName,
        GROUP_LABELS[r.group],
        r.workingDays,
        r.presentDays,
        r.missingDays,
        r.lateDays,
        r.lateMinutes,
        pctLabel(r.punctuality),
        hoursLabel(r.workedMinutes),
        r.normMinutes > 0 ? hoursLabel(r.normMinutes) : '—',
      ]),
    );

  const input = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#000000] min-h-[44px]';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 min-h-[44px] disabled:opacity-50';

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#035EA1]" /> Statistika · {periodLabel}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportExcel} disabled={!data || loading} className={btn}>
              <Download className="h-4 w-4" /> Excel (sve tabele)
            </button>
            <button type="button" onClick={exportPdf} disabled={!data || loading} className={btn}>
              <FileText className="h-4 w-4" /> PDF
            </button>
            <button type="button" onClick={() => void exportArchive()} disabled={archiving} className={btn} title="Svi zapisi perioda: Excel (svaka zbirka svoja tabela) i JSON">
              <Download className="h-4 w-4" /> {archiving ? 'Pripremam arhivu…' : 'Puna arhiva (Excel + JSON)'}
            </button>
            <button
              type="button"
              onClick={() => void exportBackup()}
              disabled={backingUp}
              className={btn}
              title="Cijela baza u jednoj datoteci, iz koje se sistem može obnoviti. Čuvajte je na školskom računaru."
            >
              <Download className="h-4 w-4" /> {backingUp ? 'Pripremam kopiju…' : 'Rezervna kopija baze'}
            </button>
            {lastBackup !== undefined && (
              <span className={`self-center text-xs ${!lastBackup || Date.now() - lastBackup.getTime() > 31 * 86_400_000 ? 'font-bold text-[#E8262C]' : 'text-slate-600'}`}>
                {lastBackup ? `Zadnja kopija: ${lastBackup.toLocaleDateString('de-DE')}` : 'Kopija još nije preuzeta'}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Period">
          {(['month', 'year', 'custom'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold min-h-[44px] ${period === p ? 'bg-[#035EA1] text-white' : 'border border-slate-300 text-[#000000]'}`}
            >
              {p === 'month' ? 'Mjesec' : p === 'year' ? 'Školska godina' : 'Od – do'}
            </button>
          ))}
          {period === 'month' && (
            <input type="month" value={monthKey} onChange={(e) => e.target.value && setMonthKey(e.target.value)} className={input} aria-label="Mjesec" />
          )}
          {period === 'custom' && (
            <>
              <input type="date" value={custom[0]} onChange={(e) => e.target.value && setCustom([e.target.value, custom[1]])} className={input} aria-label="Od" />
              <input type="date" value={custom[1]} onChange={(e) => e.target.value && setCustom([custom[0], e.target.value])} className={input} aria-label="Do" />
            </>
          )}
          {loading && <span className="text-xs text-slate-500">Učitavanje…</span>}
        </div>
        {error && <p className="text-xs font-semibold text-[#E8262C]">{error}</p>}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Tačnost dolazaka" value={pctLabel(school.punctuality)} hint={`${school.presentDays} dolazaka, ${school.lateDays} s kašnjenjem`} />
        <Tile label="Kašnjenje ukupno" value={`${school.lateMinutes} min`} hint={`od toga časova kasnilo: ${school.lessonsLate}`} alert={school.lateMinutes > 0} />
        <Tile label="Radno vrijeme" value={hoursLabel(school.workedMinutes)} hint={`norma ${hoursLabel(school.normMinutes)}`} />
        <Tile label="Dani bez evidencije" value={String(school.missingDays)} hint={`upisano odsustvo: ${school.absenceDays}`} alert={school.missingDays > 0} />
        <Tile label="Zahtjevi za ispravku" value={String(school.requests)} hint={`odobreno: ${school.requestsApproved}`} />
      </div>

      {trend.length > 1 && (
        <div className="grid gap-3 lg:grid-cols-2">
          <MonthBars title="Tačnost dolazaka po mjesecima (%)" points={trend.map(({ mk, t }) => ({ label: monthShort(mk), value: t.punctuality }))} format={(v) => `${v} %`} max={100} />
          <MonthBars title="Kašnjenje po mjesecima (minuta, cijela škola)" points={trend.map(({ mk, t }) => ({ label: monthShort(mk), value: t.lateMinutes }))} format={(v) => `${v}`} />
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-bold text-[#000000]">Po grupama</h3>
        <StatsTable first="Grupa" rows={[...groups, school].map((g) => ({ id: g.label, name: g.label, sub: `${g.people} osoba`, r: g }))} />
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <TopList title="Najviše kašnjenja (minuta)" rows={topBy(rows, 'lateMinutes')} value={(r) => `${r.lateMinutes} min · ${r.lateDays} d`} onOpen={onOpenPerson} />
        <TopList title="Najviše dana bez evidencije" rows={topBy(rows, 'missingDays')} value={(r) => `${r.missingDays} d`} onOpen={onOpenPerson} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-bold text-[#000000]">Po osobama</h3>
        <p className="text-xs text-slate-600">Dodirnite naslov kolone za sortiranje, ime za karticu osobe.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b-2 border-[#000000] text-[#000000]">
                <Th label="Ime i prezime" k="fullName" sort={sort} setSort={setSort} />
                <Th label="Grupa" k="group" sort={sort} setSort={setSort} />
                {COLUMNS.map((c) => (
                  <Th key={c.key} label={c.label} k={c.key} sort={sort} setSort={setSort} />
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sorted.map((r) => (
                <tr key={r.uid}>
                  <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                    {onOpenPerson ? (
                      <button type="button" onClick={() => onOpenPerson(r.uid)} className="text-[#035EA1] hover:underline">
                        {r.fullName}
                      </button>
                    ) : (
                      r.fullName
                    )}
                  </td>
                  <td className="py-2 pr-3 text-slate-600 whitespace-nowrap">{GROUP_LABELS[r.group]}</td>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="py-2 pr-3 tabular-nums whitespace-nowrap">
                      {c.value(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value, hint, alert }: { label: string; value: string; hint: string; alert?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-[11px] font-semibold text-slate-600">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${alert ? 'text-[#E8262C]' : 'text-[#000000]'}`}>{value}</p>
      <p className="text-[11px] text-slate-500">{hint}</p>
    </div>
  );
}

function Th({ label, k, sort, setSort }: { label: string; k: SortKey; sort: { key: SortKey; desc: boolean }; setSort: (s: { key: SortKey; desc: boolean }) => void }) {
  const active = sort.key === k;
  return (
    <th className="py-2 pr-3 whitespace-nowrap">
      <button type="button" onClick={() => setSort({ key: k, desc: active ? !sort.desc : true })} className="font-bold hover:text-[#035EA1]">
        {label}
        {active ? (sort.desc ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  );
}

function StatsTable({ first, rows }: { first: string; rows: Array<{ id: string; name: string; sub?: string; r: StatsTotals }> }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b-2 border-[#000000] text-[#000000]">
            <th className="py-2 pr-3">{first}</th>
            {COLUMNS.map((c) => (
              <th key={c.key} className="py-2 pr-3 whitespace-nowrap">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map((x) => (
            <tr key={x.id}>
              <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                {x.name} {x.sub && <span className="font-normal text-slate-500">· {x.sub}</span>}
              </td>
              {COLUMNS.map((c) => (
                <td key={c.key} className="py-2 pr-3 tabular-nums whitespace-nowrap">
                  {c.value(x.r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopList({ title, rows, value, onOpen }: { title: string; rows: PersonStats[]; value: (r: PersonStats) => string; onOpen?: (uid: string) => void }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-[#000000]">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">Nema stavki u ovom periodu.</p>
      ) : (
        <ol className="mt-2 space-y-1 text-xs">
          {rows.map((r, i) => (
            <li key={r.uid} className="flex items-center justify-between gap-2">
              <span>
                {i + 1}.{' '}
                {onOpen ? (
                  <button type="button" onClick={() => onOpen(r.uid)} className="font-semibold text-[#035EA1] hover:underline">
                    {r.fullName}
                  </button>
                ) : (
                  r.fullName
                )}
              </span>
              <span className="tabular-nums font-semibold">{value(r)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
