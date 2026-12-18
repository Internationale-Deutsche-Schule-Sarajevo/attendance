/**
 * Days that need attention (DL-019) and the five daily checks pushed to admins at 18:00
 * (DL-020). Pure functions, shared by the app and the QR Worker's cron.
 */
import type { DailyRecord, QrEventRecord } from '../types';
import type { LessonSlot } from './timetable';

export type AnomalyCode =
  | 'DOLAZAK_BEZ_IZLASKA'
  | 'DAN_DUZI_OD_12H'
  | 'VISE_ODBIJENIH_SKENOVA'
  | 'SKEN_IZVAN_VREMENA'
  | 'RADNI_DAN_BEZ_EVIDENCIJE'
  | 'ZAPIS_NEPOTPUN'
  // S04 (DL-022): lesson-start control
  | 'CAS_KASNIO'
  | 'ODLAZAK_PRIJE_KRAJA_NASTAVE'
  | 'IZLAZAK_TOKOM_CASA'
  | 'NASTAVNI_DAN_BEZ_SKENIRANJA'
  // S05 (DL-024 answer 3): staff without lessons on a fixed regime
  | 'KASNI_DOLAZAK'
  | 'RANIJI_ODLAZAK';

/** The five checks the Director confirmed for push (DL-020). ZAPIS_NEPOTPUN is list-only. */
export const PUSH_ANOMALY_CODES: readonly AnomalyCode[] = [
  'DOLAZAK_BEZ_IZLASKA',
  'DAN_DUZI_OD_12H',
  'VISE_ODBIJENIH_SKENOVA',
  'SKEN_IZVAN_VREMENA',
  'RADNI_DAN_BEZ_EVIDENCIJE',
  'CAS_KASNIO',
  'ODLAZAK_PRIJE_KRAJA_NASTAVE',
  'IZLAZAK_TOKOM_CASA',
  'NASTAVNI_DAN_BEZ_SKENIRANJA',
  'KASNI_DOLAZAK',
  'RANIJI_ODLAZAK',
];

export const ANOMALY_LABELS: Record<AnomalyCode, string> = {
  DOLAZAK_BEZ_IZLASKA: 'Dolazak bez izlaska',
  DAN_DUZI_OD_12H: 'Radni dan duži od 12 sati',
  VISE_ODBIJENIH_SKENOVA: 'Tri ili više odbijenih skeniranja',
  SKEN_IZVAN_VREMENA: 'Skeniranje izvan 06:00–22:00',
  RADNI_DAN_BEZ_EVIDENCIJE: 'Radni dan bez skeniranja i bez upisanog odsustva',
  ZAPIS_NEPOTPUN: 'Zapis nepotpun ili zahtijeva ispravku',
  CAS_KASNIO: 'Čas kasnio s početkom',
  ODLAZAK_PRIJE_KRAJA_NASTAVE: 'Izlazak prije kraja zadnjeg časa',
  IZLAZAK_TOKOM_CASA: 'Izlazak tokom vlastitog časa',
  NASTAVNI_DAN_BEZ_SKENIRANJA: 'Dan s nastavom bez skeniranja',
  KASNI_DOLAZAK: 'Kasni dolazak na posao',
  RANIJI_ODLAZAK: 'Izlazak prije kraja radnog vremena',
};

export interface Anomaly {
  code: AnomalyCode;
  employeeId: string;
  employeeName: string;
  dateKey: string;
  detail: string;
}

export interface DayCheckInput {
  dateKey: string;
  employees: Array<{ uid: string; fullName: string; active: boolean; requiresQr: boolean }>;
  /** Accepted QR events of that day. */
  events: Array<Pick<QrEventRecord, 'employeeId' | 'eventType' | 'serverTimestampIso'>>;
  /** Rejected scans of that day. */
  rejected: Array<{ employeeId: string }>;
  /** Daily records of that day. */
  records: DailyRecord[];
  /** true once the working day is over (the 18:00 check, or any past day). */
  dayOver: boolean;
  /** Days with no work expected besides weekends (public holidays), as YYYY-MM-DD. */
  nonWorkingDays?: ReadonlySet<string>;
  /** S04: per-person day status from the school calendar (overrides `nonWorkingDays`). */
  dayStatusFor?: (uid: string) => { dayOff: boolean; reason?: string };
  /** S04: lessons of each teacher on this day (only teachers with lessons). */
  lessonsBy?: ReadonlyMap<string, LessonSlot[]>;
  /** S05: work start (HH:mm) of staff without lessons on a fixed regime, on working days. */
  workStartBy?: ReadonlyMap<string, string>;
  /** S05: work end (HH:mm) of the same staff. */
  workEndBy?: ReadonlyMap<string, string>;
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export const MAX_DAY_MINUTES = 12 * 60;
export const REJECTED_SCAN_THRESHOLD = 3;
export const EARLIEST_SCAN = '06:00';
export const LATEST_SCAN = '22:00';

export function sarajevoHHmm(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Sarajevo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${h === '24' ? '00' : h}:${m}`;
}

/** Monday–Friday and not a listed non-working day. */
export function isWorkingDay(dateKey: string, nonWorkingDays?: ReadonlySet<string>): boolean {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5 && !nonWorkingDays?.has(dateKey);
}

/** True when any absence/non-presence category of the record was actually entered. */
export function hasEnteredAbsence(rec: DailyRecord | undefined): boolean {
  if (!rec) return false;
  return Object.values(rec.categoryStates ?? {}).some((e) => e?.status === 'UNESENO_VERIFICIRANO');
}

export function detectDayAnomalies(input: DayCheckInput): Anomaly[] {
  const out: Anomaly[] = [];
  const nameOf = new Map(input.employees.map((e) => [e.uid, e.fullName]));
  const push = (code: AnomalyCode, employeeId: string, detail: string) =>
    out.push({ code, employeeId, employeeName: nameOf.get(employeeId) ?? employeeId, dateKey: input.dateKey, detail });

  const eventsBy = new Map<string, DayCheckInput['events']>();
  for (const ev of input.events) {
    const list = eventsBy.get(ev.employeeId) ?? [];
    list.push(ev);
    eventsBy.set(ev.employeeId, list);
  }
  const recordBy = new Map(input.records.map((r) => [r.employeeId, r]));

  for (const [uid, list] of eventsBy) {
    const sorted = [...list].sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));
    const last = sorted[sorted.length - 1];
    if (input.dayOver && (last.eventType === 'DOLAZAK' || last.eventType === 'POVRATAK')) {
      push('DOLAZAK_BEZ_IZLASKA', uid, `Posljednji događaj: ${last.eventType === 'DOLAZAK' ? 'dolazak' : 'povratak'} u ${sarajevoHHmm(last.serverTimestampIso)}, bez izlaska.`);
    }
    const outside = sorted
      .map((e) => sarajevoHHmm(e.serverTimestampIso))
      .filter((t) => t < EARLIEST_SCAN || t >= LATEST_SCAN);
    if (outside.length) push('SKEN_IZVAN_VREMENA', uid, `Skeniranje u ${outside.join(', ')}.`);

    // S05 (DL-024): staff without lessons — arrival after the work start.
    const workStart = input.lessonsBy?.get(uid)?.length ? undefined : input.workStartBy?.get(uid);
    if (workStart) {
      const arrival = sorted.find((e) => e.eventType === 'DOLAZAK');
      if (arrival) {
        const t = sarajevoHHmm(arrival.serverTimestampIso);
        const late = toMin(t) - toMin(workStart);
        if (late > 0) push('KASNI_DOLAZAK', uid, `Početak rada u ${workStart}, dolazak u ${t} — kašnjenje ${late} min.`);
      }
    }
    const workEnd = input.lessonsBy?.get(uid)?.length ? undefined : input.workEndBy?.get(uid);
    if (workEnd && input.dayOver && last.eventType === 'IZLAZAK') {
      const t = sarajevoHHmm(last.serverTimestampIso);
      const early = toMin(workEnd) - toMin(t);
      if (early > 0) push('RANIJI_ODLAZAK', uid, `Kraj rada u ${workEnd}, izlazak u ${t} — ${early} min ranije.`);
    }

    // S04 (DL-022): compare with the teacher's lessons of the day.
    const lessons = input.lessonsBy?.get(uid);
    if (lessons?.length) {
      const first = lessons[0];
      const lastLesson = lessons[lessons.length - 1];
      const arrival = sorted.find((e) => e.eventType === 'DOLAZAK');
      if (arrival) {
        const t = sarajevoHHmm(arrival.serverTimestampIso);
        const late = toMin(t) - toMin(first.start);
        if (late > 0) {
          push('CAS_KASNIO', uid, `${first.period}. čas počinje u ${first.start}, dolazak u ${t} — kašnjenje ${late} min.`);
        }
      }
      sorted.forEach((ev, i) => {
        if (ev.eventType !== 'IZLAZAK') return;
        const t = sarajevoHHmm(ev.serverTimestampIso);
        const isFinal = i === sorted.length - 1;
        if (isFinal) {
          if (input.dayOver && t < lastLesson.end) {
            push('ODLAZAK_PRIJE_KRAJA_NASTAVE', uid, `Izlazak u ${t}, zadnji (${lastLesson.period}.) čas traje do ${lastLesson.end}.`);
          }
          return;
        }
        const during = lessons.find((l) => t >= l.start && t < l.end);
        if (during) {
          const back = sorted.slice(i + 1).find((x) => x.eventType === 'POVRATAK');
          const backAt = back ? `, povratak u ${sarajevoHHmm(back.serverTimestampIso)}` : '';
          push('IZLAZAK_TOKOM_CASA', uid, `Izlazak u ${t} tokom ${during.period}. časa (${during.start}–${during.end})${backAt}.`);
        }
      });
    }
  }

  for (const rec of input.records) {
    if (rec.hasRecordedTotalTime && rec.totalWorkingMinutes > MAX_DAY_MINUTES) {
      const h = Math.floor(rec.totalWorkingMinutes / 60);
      const m = rec.totalWorkingMinutes % 60;
      push('DAN_DUZI_OD_12H', rec.employeeId, `Ukupno ${h}h ${m}min.`);
    }
    if (
      rec.completenessStatus === 'NEPOTPUNO' ||
      rec.completenessStatus === 'SPORNO' ||
      rec.verificationStatus === 'ZAHTIJEVA_ISPRAVKU'
    ) {
      push('ZAPIS_NEPOTPUN', rec.employeeId, rec.completenessFlags?.join(' ') || 'Zapis treba provjeriti.');
    }
  }

  const rejectedCount = new Map<string, number>();
  for (const r of input.rejected) rejectedCount.set(r.employeeId, (rejectedCount.get(r.employeeId) ?? 0) + 1);
  for (const [uid, n] of rejectedCount) {
    if (n >= REJECTED_SCAN_THRESHOLD) push('VISE_ODBIJENIH_SKENOVA', uid, `${n} odbijenih skeniranja.`);
  }

  if (input.dayOver) {
    for (const emp of input.employees) {
      if (!emp.active || !emp.requiresQr) continue;
      const working = input.dayStatusFor
        ? !input.dayStatusFor(emp.uid).dayOff
        : isWorkingDay(input.dateKey, input.nonWorkingDays);
      if (!working || eventsBy.has(emp.uid)) continue;
      const rec = recordBy.get(emp.uid);
      if (hasEnteredAbsence(rec) || (rec && rec.hasRecordedTotalTime)) continue;
      const lessons = input.lessonsBy?.get(emp.uid);
      if (lessons?.length) {
        push('NASTAVNI_DAN_BEZ_SKENIRANJA', emp.uid, `${lessons.length} ${lessons.length === 1 ? 'čas' : 'časova'} po rasporedu (${lessons[0].start}–${lessons[lessons.length - 1].end}), nema skeniranja ni upisanog odsustva.`);
      } else {
        push('RADNI_DAN_BEZ_EVIDENCIJE', emp.uid, 'Nema skeniranja ni upisanog odsustva.');
      }
    }
  }

  return out;
}

/** Push text for admins: one short line per problem type, counts only (no personal detail on the lock screen). */
export function anomalyPushSummary(anomalies: Anomaly[]): { title: string; body: string } | null {
  const relevant = anomalies.filter((a) => PUSH_ANOMALY_CODES.includes(a.code));
  if (relevant.length === 0) return null;
  const counts = new Map<AnomalyCode, number>();
  for (const a of relevant) counts.set(a.code, (counts.get(a.code) ?? 0) + 1);
  const body = [...counts]
    .map(([code, n]) => `${ANOMALY_LABELS[code]}: ${n}`)
    .join(' · ');
  return { title: `Attendance: ${relevant.length} ${relevant.length === 1 ? 'stavka traži' : 'stavki traži'} pažnju`, body };
}

export interface MonthLockPlan {
  lock: DailyRecord[];
  skipped: Array<{ record: DailyRecord; reasons: string[] }>;
}

/**
 * "Zaključaj mjesec" (DL-019): every complete, unverified record of the month before `todayKey`
 * with no open anomaly gets VERIFICIRANO; everything else stays open with its reasons.
 */
export function planMonthLock(
  records: DailyRecord[],
  monthKey: string,
  todayKey: string,
  anomalies: Anomaly[],
): MonthLockPlan {
  const flagged = new Map<string, string[]>();
  for (const a of anomalies) {
    const key = `${a.employeeId}_${a.dateKey}`;
    flagged.set(key, [...(flagged.get(key) ?? []), ANOMALY_LABELS[a.code]]);
  }
  const plan: MonthLockPlan = { lock: [], skipped: [] };
  for (const r of records) {
    if (!r.dateKey.startsWith(`${monthKey}-`) || r.verificationStatus === 'VERIFICIRANO') continue;
    const reasons: string[] = [];
    if (r.dateKey >= todayKey) reasons.push('Dan još nije završen');
    if (r.completenessStatus !== 'KOMPLETNO') reasons.push('Zapis nije kompletan');
    if (r.verificationStatus === 'ZAHTIJEVA_ISPRAVKU') reasons.push('Zahtijeva ispravku');
    reasons.push(...(flagged.get(`${r.employeeId}_${r.dateKey}`) ?? []));
    if (reasons.length) plan.skipped.push({ record: r, reasons: [...new Set(reasons)] });
    else plan.lock.push(r);
  }
  return plan;
}

/** Fixed-date public holidays in the Federation of BiH (movable religious holidays are added by the admin). */
export function fixedPublicHolidays(year: number): string[] {
  return ['01-01', '01-02', '03-01', '05-01', '05-02', '11-25'].map((md) => `${year}-${md}`);
}
