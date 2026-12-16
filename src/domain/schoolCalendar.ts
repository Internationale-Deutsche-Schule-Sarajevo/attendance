/**
 * School calendar (S04, DL-022): which days are working days, and for whom; on which days
 * lessons take place. Shared by the app and the Worker.
 */

export type CalendarEntryType = 'NERADNI_DAN' | 'RASPUST' | 'NENASTAVNI_DAN' | 'PROJEKTNA_SEDMICA' | 'DOGADJAJ';
/** Who has the day off. NIKO = working day for everybody (e.g. holidays without lessons). */
export type DayOffFor = 'SVI' | 'NASTAVNICI' | 'OSTALI' | 'NIKO';

export interface CalendarEntry {
  id: string;
  from: string;
  to: string;
  type: CalendarEntryType;
  label: string;
  offFor: DayOffFor;
  /** No lessons on these days (no lesson-start control). */
  noLessons: boolean;
}

export interface SchoolCalendar {
  schoolYear: string;
  /** First and last teaching day. */
  teachingStart: string;
  teachingEnd: string;
  entries: CalendarEntry[];
}

export const CALENDAR_TYPE_LABELS: Record<CalendarEntryType, string> = {
  NERADNI_DAN: 'Neradni dan (praznik)',
  RASPUST: 'Raspust',
  NENASTAVNI_DAN: 'Nenastavni dan',
  PROJEKTNA_SEDMICA: 'Projektna sedmica',
  DOGADJAJ: 'Događaj',
};

export const DAY_OFF_LABELS: Record<DayOffFor, string> = {
  SVI: 'Svi zaposleni',
  NASTAVNICI: 'Nastavnici',
  OSTALI: 'Ostali zaposleni',
  NIKO: 'Niko (radni dan)',
};

const e = (
  id: string,
  from: string,
  to: string,
  type: CalendarEntryType,
  label: string,
  offFor: DayOffFor,
  noLessons = true,
): CalendarEntry => ({ id, from, to, type, label, offFor, noLessons });

/** IDSS_School_Calendar_2026-2027.pdf, transcribed 2026-12-16; answers to S04 questions 2 and 4. */
export const SCHOOL_CALENDAR_2026_27: SchoolCalendar = {
  schoolYear: '2026/27',
  teachingStart: '2026-09-01',
  teachingEnd: '2027-06-21',
  entries: [
    e('autumn', '2026-10-19', '2026-10-23', 'NENASTAVNI_DAN', 'Jesenji raspust', 'NIKO'),
    e('statehood', '2026-11-25', '2026-11-25', 'NERADNI_DAN', 'Dan državnosti BiH', 'SVI'),
    e('winter-teachers', '2026-12-21', '2027-01-08', 'RASPUST', 'Zimski raspust — nastavnici', 'NASTAVNICI'),
    e('winter-staff', '2026-12-21', '2027-01-04', 'RASPUST', 'Zimski odmor — ostali zaposleni', 'OSTALI'),
    e('christmas-catholic', '2026-12-25', '2026-12-25', 'NERADNI_DAN', 'Katolički Božić', 'SVI'),
    e('new-year', '2027-01-01', '2027-01-02', 'NERADNI_DAN', 'Nova godina', 'SVI'),
    e('christmas-orthodox', '2027-01-07', '2027-01-07', 'NERADNI_DAN', 'Pravoslavni Božić', 'SVI'),
    e('independence', '2027-03-01', '2027-03-01', 'NERADNI_DAN', 'Dan nezavisnosti BiH', 'SVI'),
    e('eid-fitr', '2027-03-09', '2027-03-09', 'NERADNI_DAN', 'Ramazanski bajram', 'SVI'),
    e('project-week', '2027-03-22', '2027-03-26', 'PROJEKTNA_SEDMICA', 'Projektna sedmica', 'NIKO'),
    e('easter-catholic', '2027-03-28', '2027-03-28', 'NERADNI_DAN', 'Katolički Uskrs', 'SVI'),
    e('spring', '2027-03-29', '2027-04-02', 'NENASTAVNI_DAN', 'Proljetni raspust', 'NIKO'),
    e('labour-day', '2027-05-01', '2027-05-03', 'NERADNI_DAN', 'Praznik rada', 'SVI'),
    e('eid-adha', '2027-05-16', '2027-05-17', 'NERADNI_DAN', 'Kurban-bajram', 'SVI'),
    e('summer', '2027-06-22', '2027-08-31', 'RASPUST', 'Ljetni raspust (ljetna škola, pripremna sedmica)', 'NIKO'),
  ],
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Checks one entry; returns a Bosnian message or null. */
export function validateEntry(x: CalendarEntry): string | null {
  if (!DATE.test(x.from) || !DATE.test(x.to)) return 'Datum nije ispravan.';
  if (x.to < x.from) return 'Datum „do“ je prije datuma „od“.';
  if (x.label.trim().length < 2 || x.label.length > 120) return 'Naziv mora imati 2–120 znakova.';
  return null;
}

export interface DayStatus {
  /** No work expected from this person. */
  dayOff: boolean;
  /** Lessons take place (for teachers). */
  lessons: boolean;
  /** Why (first matching entry), for display. */
  reason?: string;
}

const isWeekend = (dateKey: string) => {
  const d = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
};

/**
 * Status of a day for one person. `legacyNonWorking` keeps the S03 list and the fixed public
 * holidays effective outside the calendar's entries.
 */
export function dayStatus(
  calendar: SchoolCalendar | null,
  dateKey: string,
  isTeacher: boolean,
  legacyNonWorking?: ReadonlySet<string>,
): DayStatus {
  if (isWeekend(dateKey)) return { dayOff: true, lessons: false, reason: 'Vikend' };
  if (legacyNonWorking?.has(dateKey)) return { dayOff: true, lessons: false, reason: 'Neradni dan' };
  let lessons = Boolean(calendar && dateKey >= calendar.teachingStart && dateKey <= calendar.teachingEnd);
  let reason: string | undefined;
  for (const x of calendar?.entries ?? []) {
    if (dateKey < x.from || dateKey > x.to) continue;
    const off = x.offFor === 'SVI' || (x.offFor === 'NASTAVNICI' && isTeacher) || (x.offFor === 'OSTALI' && !isTeacher);
    if (off) return { dayOff: true, lessons: false, reason: x.label };
    if (x.noLessons || x.offFor === 'NASTAVNICI') lessons = false;
    reason ??= x.label;
  }
  return { dayOff: false, lessons, reason };
}

/** Entries of the old S03 "Neradni dani" list, as calendar entries (for the move-over). */
export function legacyDaysToEntries(days: string[]): CalendarEntry[] {
  return days
    .filter((d) => DATE.test(d))
    .map((d) => e(`legacy-${d}`, d, d, 'NERADNI_DAN', 'Neradni dan', 'SVI'));
}
