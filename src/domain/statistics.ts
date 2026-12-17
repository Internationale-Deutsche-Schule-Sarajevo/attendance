/**
 * Admin centre (S05, DL-024): the "Danas" board and statistics for any date range.
 * Pure functions over data the admin screens already load; nothing here writes.
 */
import { hasEnteredAbsence, sarajevoHHmm, type Anomaly } from './anomalies';
import { dayControl, isTeacher, staffEntryFor, displayName, type ControlEmployee, type ControlSources, type StaffGroup } from './teachingControl';
import type { DailyRecord, QrEventRecord } from '../types';

export interface StatsEmployee extends ControlEmployee {
  active: boolean;
  archived?: boolean;
  role?: string;
}

export interface StatsRegime {
  regimeId: string;
  expectedDailyMinutes: number;
  requiresQrPresence: boolean;
}

export interface StatsData {
  records: DailyRecord[];
  events: Array<Pick<QrEventRecord, 'employeeId' | 'dateKey' | 'eventType' | 'serverTimestampIso'>>;
  rejected: Array<{ employeeId: string; dateKey?: string }>;
}

export interface StatsRequest {
  employeeId: string;
  dateKey: string;
  status: string;
}

export type GroupKey = StaffGroup | 'BEZ_GRUPE';

export const GROUP_LABELS: Record<GroupKey, string> = {
  NASTAVNIK: 'Nastavnici',
  ODGAJATELJ: 'Odgajatelji',
  PRATECE: 'Prateće osoblje',
  BEZ_GRUPE: 'Nisu na spisku',
};

export interface PersonStats {
  uid: string;
  fullName: string;
  group: GroupKey;
  /** Working days up to and including the last day of the range that is already over. */
  workingDays: number;
  presentDays: number;
  /** Working days with an entered absence (sick leave, holiday, …). */
  absenceDays: number;
  /** Working days with neither a scan nor an entered absence. */
  missingDays: number;
  lateDays: number;
  lateMinutes: number;
  /** % of present days without lateness; null without present days. */
  punctuality: number | null;
  workedMinutes: number;
  normMinutes: number;
  lessonsLate: number;
  earlyDepartures: number;
  exitsDuringLessons: number;
  requests: number;
  requestsApproved: number;
  rejectedScans: number;
}

const LATE = /kašnjenje (\d+) min/;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : null);

/** Statistics per person for `days` (dates before `todayKey` count as finished). */
export function computeStats(params: {
  days: string[];
  todayKey: string;
  employees: StatsEmployee[];
  regimes: StatsRegime[];
  data: StatsData;
  requests: StatsRequest[];
  anomalies: Anomaly[];
  sources: ControlSources;
}): PersonStats[] {
  const { days, todayKey, employees, regimes, data, requests, anomalies, sources } = params;
  const daySet = new Set(days);
  const regimeOf = new Map(regimes.map((r) => [r.regimeId, r]));
  const people = employees.filter((e) => !e.archived);
  const rows = new Map<string, PersonStats>(
    people.map((e) => [
      e.uid,
      {
        uid: e.uid,
        fullName: displayName(e, sources.staff),
        group: staffEntryFor(e, sources.staff)?.group ?? 'BEZ_GRUPE',
        workingDays: 0,
        presentDays: 0,
        absenceDays: 0,
        missingDays: 0,
        lateDays: 0,
        lateMinutes: 0,
        punctuality: null,
        workedMinutes: 0,
        normMinutes: 0,
        lessonsLate: 0,
        earlyDepartures: 0,
        exitsDuringLessons: 0,
        requests: 0,
        requestsApproved: 0,
        rejectedScans: 0,
      },
    ]),
  );

  const scanned = new Set(data.events.filter((e) => daySet.has(e.dateKey)).map((e) => `${e.employeeId}_${e.dateKey}`));
  const recordOf = new Map(data.records.filter((r) => daySet.has(r.dateKey)).map((r) => [`${r.employeeId}_${r.dateKey}`, r]));

  for (const d of days) {
    if (d > todayKey) continue;
    const { dayStatusFor, workStartBy, workEndBy } = dayControl(d, people, sources);
    for (const e of people) {
      const row = rows.get(e.uid);
      if (!row || !e.active) continue;
      const key = `${e.uid}_${d}`;
      const rec = recordOf.get(key);
      const present = scanned.has(key) || Boolean(rec?.hasRecordedTotalTime);
      if (present) row.presentDays += 1;
      if (rec?.hasRecordedTotalTime) row.workedMinutes += rec.totalWorkingMinutes;
      if (dayStatusFor?.(e.uid).dayOff) continue;
      if (d === todayKey && !present) continue; // today is not over
      row.workingDays += 1;
      // Norm (Director, 2026-12-16): staff by their working hours; teachers and educators are free
      // after their last lesson, so no 8-hour presence norm for them.
      const ws = workStartBy?.get(e.uid);
      const we = workEndBy?.get(e.uid);
      if (ws && we) row.normMinutes += toMin(we) - toMin(ws);
      else if (!isTeacher(e, sources)) row.normMinutes += regimeOf.get(e.recordingRegimeId ?? '')?.expectedDailyMinutes ?? 0;
      if (!present && hasEnteredAbsence(rec)) row.absenceDays += 1;
    }
  }

  for (const a of anomalies) {
    const row = rows.get(a.employeeId);
    if (!row || !daySet.has(a.dateKey)) continue;
    if (a.code === 'CAS_KASNIO' || a.code === 'KASNI_DOLAZAK') {
      row.lateDays += 1;
      row.lateMinutes += Number(LATE.exec(a.detail)?.[1] ?? 0);
      if (a.code === 'CAS_KASNIO') row.lessonsLate += 1;
    }
    if (a.code === 'RADNI_DAN_BEZ_EVIDENCIJE' || a.code === 'NASTAVNI_DAN_BEZ_SKENIRANJA') row.missingDays += 1;
    if (a.code === 'ODLAZAK_PRIJE_KRAJA_NASTAVE') row.earlyDepartures += 1;
    if (a.code === 'IZLAZAK_TOKOM_CASA') row.exitsDuringLessons += 1;
  }
  for (const r of requests) {
    const row = rows.get(r.employeeId);
    if (!row || !daySet.has(r.dateKey)) continue;
    row.requests += 1;
    if (r.status === 'ODOBREN') row.requestsApproved += 1;
  }
  for (const r of data.rejected) {
    const row = rows.get(r.employeeId);
    if (row && r.dateKey && daySet.has(r.dateKey)) row.rejectedScans += 1;
  }
  for (const row of rows.values()) row.punctuality = pct(row.presentDays - row.lateDays, row.presentDays);
  return [...rows.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'bs'));
}

export type StatsTotals = Omit<PersonStats, 'uid' | 'fullName' | 'group'> & { people: number; label: string };

/** Sum of rows (whole school, or one group). */
export function totalsOf(rows: PersonStats[], label: string): StatsTotals {
  const t: StatsTotals = {
    label,
    people: rows.length,
    workingDays: 0,
    presentDays: 0,
    absenceDays: 0,
    missingDays: 0,
    lateDays: 0,
    lateMinutes: 0,
    punctuality: null,
    workedMinutes: 0,
    normMinutes: 0,
    lessonsLate: 0,
    earlyDepartures: 0,
    exitsDuringLessons: 0,
    requests: 0,
    requestsApproved: 0,
    rejectedScans: 0,
  };
  for (const r of rows) {
    for (const k of Object.keys(t) as Array<keyof StatsTotals>) {
      if (k === 'label' || k === 'people' || k === 'punctuality') continue;
      (t[k] as number) += r[k] as number;
    }
  }
  t.punctuality = pct(t.presentDays - t.lateDays, t.presentDays);
  return t;
}

export function groupTotals(rows: PersonStats[]): StatsTotals[] {
  const keys: GroupKey[] = ['NASTAVNIK', 'ODGAJATELJ', 'PRATECE', 'BEZ_GRUPE'];
  return keys
    .map((g) => totalsOf(rows.filter((r) => r.group === g), GROUP_LABELS[g]))
    .filter((t) => t.people > 0);
}

/** Top `n` by a figure (only rows where it is above zero). */
export function topBy(rows: PersonStats[], key: 'lateMinutes' | 'missingDays' | 'lateDays' | 'lessonsLate', n = 10): PersonStats[] {
  return rows.filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key] || a.fullName.localeCompare(b.fullName, 'bs')).slice(0, n);
}

/** YYYY-MM keys of the days, in order. */
export function monthsOf(days: string[]): string[] {
  return [...new Set(days.map((d) => d.slice(0, 7)))].sort();
}

/** Every date from `from` to `to` inclusive. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (d <= end && out.length < 800) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** School year containing `dateKey`: 1 Sep – 31 Aug. */
export function schoolYearRange(dateKey: string): [string, string] {
  const y = Number(dateKey.slice(0, 4));
  const startYear = Number(dateKey.slice(5, 7)) >= 9 ? y : y - 1;
  return [`${startYear}-09-01`, `${startYear + 1}-08-31`];
}

// ── "Danas" ─────────────────────────────────────────────────────────────────

export type TodayState = 'U_SKOLI' | 'OTISAO' | 'NIJE_DOSAO' | 'SLOBODAN';

export const TODAY_STATE_LABELS: Record<TodayState, string> = {
  U_SKOLI: 'U školi',
  OTISAO: 'Otišao',
  NIJE_DOSAO: 'Još nije došao',
  SLOBODAN: 'Slobodan dan',
};

export interface TodayRow {
  uid: string;
  fullName: string;
  group: GroupKey;
  state: TodayState;
  /** Why free (holiday, sick leave …). */
  reason?: string;
  arrival?: string;
  lastEvent?: string;
  /** Expected start: first lesson or work start. */
  expectedStart?: string;
  /** Minutes late (arrived late, or not arrived and already past the start). */
  lateMinutes: number;
  lessonsToday: number;
}

export function todayBoard(params: {
  todayKey: string;
  nowHHmm: string;
  employees: StatsEmployee[];
  regimes: StatsRegime[];
  events: StatsData['events'];
  records: DailyRecord[];
  sources: ControlSources;
}): TodayRow[] {
  const { todayKey, nowHHmm, regimes, sources } = params;
  const people = params.employees.filter((e) => e.active && !e.archived && e.role !== 'kiosk');
  const requiresQr = new Map(regimes.map((r) => [r.regimeId, r.requiresQrPresence]));
  const { dayStatusFor, lessonsBy, workStartBy } = dayControl(todayKey, people, sources);
  const eventsOf = new Map<string, StatsData['events']>();
  for (const ev of params.events) {
    if (ev.dateKey !== todayKey) continue;
    eventsOf.set(ev.employeeId, [...(eventsOf.get(ev.employeeId) ?? []), ev]);
  }
  const recordOf = new Map(params.records.filter((r) => r.dateKey === todayKey).map((r) => [r.employeeId, r]));
  return people
    .map((e): TodayRow => {
      const evs = [...(eventsOf.get(e.uid) ?? [])].sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));
      const lessons = lessonsBy?.get(e.uid) ?? [];
      const expectedStart = lessons[0]?.start ?? workStartBy?.get(e.uid);
      const base = {
        uid: e.uid,
        fullName: displayName(e, sources.staff),
        group: (staffEntryFor(e, sources.staff)?.group ?? 'BEZ_GRUPE') as GroupKey,
        expectedStart,
        lessonsToday: lessons.length,
        lateMinutes: 0,
      };
      if (evs.length) {
        const arrival = evs.find((x) => x.eventType === 'DOLAZAK') ?? evs[0];
        const last = evs[evs.length - 1];
        const arrivalAt = sarajevoHHmm(arrival.serverTimestampIso);
        return {
          ...base,
          state: last.eventType === 'IZLAZAK' ? 'OTISAO' : 'U_SKOLI',
          arrival: arrivalAt,
          lastEvent: sarajevoHHmm(last.serverTimestampIso),
          lateMinutes: expectedStart ? Math.max(0, toMin(arrivalAt) - toMin(expectedStart)) : 0,
        };
      }
      const status = dayStatusFor?.(e.uid);
      const rec = recordOf.get(e.uid);
      if (status?.dayOff) return { ...base, state: 'SLOBODAN', reason: status.reason };
      if (hasEnteredAbsence(rec)) return { ...base, state: 'SLOBODAN', reason: 'Upisano odsustvo' };
      if (requiresQr.get(e.recordingRegimeId ?? '') === false) return { ...base, state: 'SLOBODAN', reason: 'Bez obaveze skeniranja' };
      return {
        ...base,
        state: 'NIJE_DOSAO',
        lateMinutes: expectedStart ? Math.max(0, toMin(nowHHmm) - toMin(expectedStart)) : 0,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'bs'));
}

/** Hours and minutes, e.g. 7:45 h. */
export function hoursLabel(minutes: number): string {
  const sign = minutes < 0 ? '−' : '';
  const m = Math.abs(minutes);
  return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
}
