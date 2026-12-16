import { detectDayAnomalies, type Anomaly } from '../../domain/anomalies';
import { dayControl, displayName, type ControlSources } from '../../domain/teachingControl';
import type { DailyRecord, EmployeeProfile, QrEventRecord, QrRejectedAttempt, RecordingRegime } from '../../types';

export interface MonthData {
  records: DailyRecord[];
  events: QrEventRecord[];
  rejected: QrRejectedAttempt[];
}

/** Every date of a month up to and including today. */
export function daysOfMonth(monthKey: string, todayKey: string): string[] {
  const [y, m] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = 1; d <= last; d += 1) {
    const key = `${monthKey}-${String(d).padStart(2, '0')}`;
    if (key <= todayKey) out.push(key);
  }
  return out;
}

/** All checks of DL-019/020/022/024 for each given day, using calendar + timetable. */
export function computeAnomaliesForDays(
  data: MonthData,
  employees: EmployeeProfile[],
  regimes: RecordingRegime[],
  days: string[],
  todayKey: string,
  sources: ControlSources,
): Anomaly[] {
  const requiresQr = new Map(regimes.map((r) => [r.regimeId, r.requiresQrPresence]));
  const people = employees.map((e) => ({
    uid: e.uid,
    fullName: displayName(e, sources.staff),
    active: e.active,
    requiresQr: requiresQr.get(e.recordingRegimeId) ?? true,
  }));
  const by = <T extends { dateKey?: string }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) if (x.dateKey) m.set(x.dateKey, [...(m.get(x.dateKey) ?? []), x]);
    return m;
  };
  const ev = by(data.events);
  const rej = by(data.rejected);
  const rec = by(data.records);
  return days
    .filter((d) => d <= todayKey)
    .flatMap((dateKey) =>
      detectDayAnomalies({
        dateKey,
        employees: people,
        events: ev.get(dateKey) ?? [],
        rejected: rej.get(dateKey) ?? [],
        records: rec.get(dateKey) ?? [],
        dayOver: dateKey < todayKey,
        ...dayControl(dateKey, employees, sources),
      }),
    );
}

export function computeMonthAnomalies(
  data: MonthData,
  employees: EmployeeProfile[],
  regimes: RecordingRegime[],
  monthKey: string,
  todayKey: string,
  sources: ControlSources,
): Anomaly[] {
  return computeAnomaliesForDays(data, employees, regimes, daysOfMonth(monthKey, todayKey), todayKey, sources);
}
