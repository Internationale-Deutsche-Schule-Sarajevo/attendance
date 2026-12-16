/**
 * Puts calendar + timetable + staff directory together for one day (S04, DL-022), and the
 * monthly "Kontrola nastave" overview. Shared by the app and the Worker's 18:00 check.
 *
 * People are recognised by their @idss.ba e-mail (the profile name may be just the mailbox
 * name, e.g. "info"); the staff directory gives the real name and the group.
 */
import type { Anomaly, AnomalyCode, DayCheckInput } from './anomalies';
import { dayStatus, type SchoolCalendar } from './schoolCalendar';
import { lessonsOn, normalizeName, versionFor, type LessonSlot, type TeacherLink, type TimetableVersion } from './timetable';

export type StaffGroup = 'NASTAVNIK' | 'ODGAJATELJ' | 'PRATECE';

export const STAFF_GROUPS: readonly StaffGroup[] = ['NASTAVNIK', 'ODGAJATELJ', 'PRATECE'];

export const STAFF_GROUP_LABELS: Record<StaffGroup, string> = {
  NASTAVNIK: 'Nastavnici',
  ODGAJATELJ: 'Odgajatelji (predškolska grupa)',
  PRATECE: 'Prateće osoblje',
};

/** One person in the staff directory (Director, 2026-12-16). */
export interface StaffEntry {
  fullName: string;
  email: string;
  group: StaffGroup;
  /** Individual working hours (HH:mm), when they differ from the school's default. */
  workStart?: string;
  workEnd?: string;
}

export interface ControlEmployee {
  uid: string;
  fullName: string;
  email?: string;
  personCategory?: string;
  recordingRegimeId?: string;
}

export interface ControlSources {
  calendar: SchoolCalendar | null;
  /** S03 list + fixed public holidays. */
  legacyNonWorking?: ReadonlySet<string>;
  timetables: TimetableVersion[];
  /** Timetable name → e-mail of the person who teaches those lessons. */
  links: TeacherLink[];
  staff?: StaffEntry[];
  /** Pre-school group's calendar; applies to educators (group ODGAJATELJ). */
  preschoolCalendar?: SchoolCalendar | null;
  /** S05: work start of staff without lessons (default 08:00) and the fixed-time regimes it applies to. */
  staffStart?: string;
  staffEnd?: string;
  fixedRegimes?: ReadonlySet<string>;
}

export const DEFAULT_STAFF_START = '08:00';
export const DEFAULT_STAFF_END = '16:00';

export const STAFF_EMAIL = /^[a-z0-9._%+-]+@idss\.ba$/;
const HOURS = /^((?:[01]\d|2[0-3]):[0-5]\d)[-–]((?:[01]\d|2[0-3]):[0-5]\d)$/;

const sameName = (a: string, b: string) => {
  const x = normalizeName(a);
  const y = normalizeName(b);
  return x.length > 0 && x.length === y.length && x.every((t) => y.includes(t));
};

const emailOf = (emp: ControlEmployee) => emp.email?.trim().toLowerCase() ?? '';

/** Directory entry of an employee: by e-mail, else by exact name. */
export function staffEntryFor(emp: ControlEmployee, staff: StaffEntry[] = []): StaffEntry | undefined {
  const email = emailOf(emp);
  return (email ? staff.find((s) => s.email === email) : undefined) ?? staff.find((s) => sameName(s.fullName, emp.fullName));
}

/** Name to show: the directory name when known (the profile may only say "info"). */
export function displayName(emp: ControlEmployee, staff: StaffEntry[] = []): string {
  return staffEntryFor(emp, staff)?.fullName ?? emp.fullName;
}

/**
 * Teachers' calendar applies to teachers and educators. The directory decides; without an
 * entry: linked to the timetable or category "Nastavno osoblje".
 */
export function isTeacher(emp: ControlEmployee, src: Pick<ControlSources, 'links' | 'staff'>): boolean {
  const entry = staffEntryFor(emp, src.staff);
  if (entry) return entry.group !== 'PRATECE';
  const email = emailOf(emp);
  return emp.personCategory === 'NASTAVNO_OSOBLJE' || (email !== '' && src.links.some((l) => l.email === email));
}

/** `dayStatusFor` and `lessonsBy` for `detectDayAnomalies` on one date. */
export function dayControl(
  dateKey: string,
  employees: ControlEmployee[],
  src: ControlSources,
): Pick<DayCheckInput, 'dayStatusFor' | 'lessonsBy' | 'workStartBy' | 'workEndBy'> {
  const byUid = new Map(employees.map((e) => [e.uid, e]));
  const byEmail = new Map(employees.filter((e) => emailOf(e)).map((e) => [emailOf(e), e]));
  const statusCache = new Map<string, ReturnType<typeof dayStatus>>();
  const status = (uid: string) => {
    let s = statusCache.get(uid);
    if (!s) {
      const emp = byUid.get(uid);
      const educator = emp ? staffEntryFor(emp, src.staff)?.group === 'ODGAJATELJ' : false;
      s = educator && src.preschoolCalendar
        ? dayStatus(src.preschoolCalendar, dateKey, true, src.legacyNonWorking)
        : dayStatus(src.calendar, dateKey, emp ? isTeacher(emp, src) : false, src.legacyNonWorking);
      statusCache.set(uid, s);
    }
    return s;
  };
  const lessonsBy = new Map<string, LessonSlot[]>();
  const version = versionFor(src.timetables, dateKey);
  if (version) {
    for (const link of src.links) {
      const emp = byEmail.get(link.email);
      if (!emp || !status(emp.uid).lessons) continue;
      const lessons = lessonsOn(version, link.name, dateKey);
      if (lessons.length) {
        lessonsBy.set(emp.uid, [...(lessonsBy.get(emp.uid) ?? []), ...lessons].sort((a, b) => a.start.localeCompare(b.start)));
      }
    }
  }
  // S05 (DL-024): staff without lessons — individual hours from the directory, else the school's
  // default for fixed-time regimes.
  const workStartBy = new Map<string, string>();
  const workEndBy = new Map<string, string>();
  for (const emp of employees) {
    if (lessonsBy.has(emp.uid) || isTeacher(emp, src)) continue;
    const entry = staffEntryFor(emp, src.staff);
    const individual = Boolean(entry?.workStart || entry?.workEnd);
    const fixed = Boolean(emp.recordingRegimeId && src.fixedRegimes?.has(emp.recordingRegimeId));
    if (!individual && !fixed) continue;
    if (status(emp.uid).dayOff) continue;
    workStartBy.set(emp.uid, entry?.workStart ?? src.staffStart ?? DEFAULT_STAFF_START);
    workEndBy.set(emp.uid, entry?.workEnd ?? src.staffEnd ?? DEFAULT_STAFF_END);
  }
  return { dayStatusFor: status, lessonsBy, workStartBy, workEndBy };
}

export interface TeacherMonthRow {
  uid: string;
  fullName: string;
  timetableName: string;
  lessonDays: number;
  lessons: number;
  lateDays: number;
  lateMinutes: number;
  earlyDepartures: number;
  exitsDuringLessons: number;
  daysWithoutScan: number;
}

const LATE_MIN = /kašnjenje (\d+) min/;

/** Per linked teacher with an account: days with lessons in the given days and what the checks found. */
export function teachingMonthSummary(
  days: string[],
  employees: ControlEmployee[],
  src: ControlSources,
  anomalies: Anomaly[],
): TeacherMonthRow[] {
  const rows = new Map<string, TeacherMonthRow>();
  for (const link of src.links) {
    const emp = employees.find((e) => emailOf(e) === link.email);
    if (!emp) continue;
    const existing = rows.get(emp.uid);
    if (existing) {
      existing.timetableName += `, ${link.name}`;
      continue;
    }
    rows.set(emp.uid, {
      uid: emp.uid,
      fullName: displayName(emp, src.staff),
      timetableName: link.name,
      lessonDays: 0,
      lessons: 0,
      lateDays: 0,
      lateMinutes: 0,
      earlyDepartures: 0,
      exitsDuringLessons: 0,
      daysWithoutScan: 0,
    });
  }
  for (const d of days) {
    const { lessonsBy } = dayControl(d, employees, src);
    for (const [uid, lessons] of lessonsBy ?? []) {
      const r = rows.get(uid);
      if (!r) continue;
      r.lessonDays += 1;
      r.lessons += lessons.length;
    }
  }
  const count: Partial<Record<AnomalyCode, keyof TeacherMonthRow>> = {
    ODLAZAK_PRIJE_KRAJA_NASTAVE: 'earlyDepartures',
    IZLAZAK_TOKOM_CASA: 'exitsDuringLessons',
    NASTAVNI_DAN_BEZ_SKENIRANJA: 'daysWithoutScan',
  };
  for (const a of anomalies) {
    const r = rows.get(a.employeeId);
    if (!r || !days.includes(a.dateKey)) continue;
    if (a.code === 'CAS_KASNIO') {
      r.lateDays += 1;
      r.lateMinutes += Number(LATE_MIN.exec(a.detail)?.[1] ?? 0);
    }
    const key = count[a.code];
    if (key) (r[key] as number) += 1;
  }
  return [...rows.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'bs'));
}

/**
 * Reads pasted lines "Ime Prezime<TAB>email" (also ";" "," or 2+ spaces). Invalid lines are
 * returned with a Bosnian reason, never guessed.
 */
export function parseStaffList(
  text: string,
  group: StaffGroup,
): { entries: StaffEntry[]; invalid: Array<{ line: string; reason: string }> } {
  const entries: StaffEntry[] = [];
  const invalid: Array<{ line: string; reason: string }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(.+?)(?:\t+|\s*[;,]\s*|\s{2,})(\S+?)(?:(?:\t+|\s*[;,]\s*|\s+)(\S.*))?$/.exec(line);
    if (!m) {
      invalid.push({ line, reason: 'nedostaje e-mail' });
      continue;
    }
    const fullName = m[1].trim().replace(/\s+/g, ' ');
    const email = m[2].trim().toLowerCase();
    const hours = m[3]?.trim();
    const h = hours ? HOURS.exec(hours.replace(/\s+/g, '')) : null;
    if (fullName.length < 3) invalid.push({ line, reason: 'ime nije ispravno' });
    else if (!STAFF_EMAIL.test(email)) invalid.push({ line, reason: 'e-mail nije ispravna @idss.ba adresa' });
    else if (entries.some((e) => e.email === email)) invalid.push({ line, reason: 'e-mail se ponavlja' });
    else if (hours && (!h || h[1] >= h[2])) invalid.push({ line, reason: 'radno vrijeme nije u obliku 08:00-16:00' });
    else entries.push(h ? { fullName, email, group, workStart: h[1], workEnd: h[2] } : { fullName, email, group });
  }
  return { entries, invalid };
}

/** Back to the pasted form, for editing. */
export function formatStaffList(staff: StaffEntry[], group: StaffGroup): string {
  return staff
    .filter((s) => s.group === group)
    .map((s) => `${s.fullName}\t${s.email}${s.workStart && s.workEnd ? `\t${s.workStart}-${s.workEnd}` : ''}`)
    .join('\n');
}
