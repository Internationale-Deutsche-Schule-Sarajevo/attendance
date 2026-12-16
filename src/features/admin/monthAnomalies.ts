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

/** All checks of DL-019/020/022 for each day of the month, using calendar + timetable. */
export function computeMonthAnomalies(
  data: MonthData,
  employees: EmployeeProfile[],
  regimes: RecordingRegime[],
  monthKey: string,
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
  return daysOfMonth(monthKey, todayKey).flatMap((dateKey) =>
    detectDayAnomalies({
      dateKey,
      employees: people,
      events: data.events.filter((e) => e.dateKey === dateKey),
      rejected: data.rejected.filter((r) => r.dateKey === dateKey),
      records: data.records.filter((r) => r.dateKey === dateKey),
      dayOver: dateKey < todayKey,
      ...dayControl(dateKey, employees, sources),
    }),
  );
}
