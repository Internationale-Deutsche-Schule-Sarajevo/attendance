/** S04 (DL-022): timetable page reader, name links, calendar per person, lesson-start control. */
import { describe, expect, it } from 'vitest';
import { detectDayAnomalies } from '../../src/domain/anomalies';
import { dayStatus, PRESCHOOL_CALENDAR_2026_27, SCHOOL_CALENDAR_2026_27 } from '../../src/domain/schoolCalendar';
import { dayControl, parseStaffList, teachingMonthSummary } from '../../src/domain/teachingControl';
import { diffTimetables, lessonsOn, matchTeachers, parseTimetablePage, versionFor, type TimetableVersion } from '../../src/domain/timetable';

// Synthetic page in the published page's format (names are invented).
const PAGE = `<html><script>
  const classData = [{ id: 1, schedule: { 'Mo': ['X<br><span class="teacher-name">A. B.</span>'] } }];
  const teacherData = [
    {
      name: 'Ana Testić',
      hours: 4,
      schedule: {
        'Mo': ['Mathematik 5', 'Mathematik 6', '', '', '', '', ''],
        'Di': ['', '', 'Physik 7', '', '', '', ''], // comment
        'Mi': ['', '', '', '', '', '', ''],
        'Do': ['', '', '', '', '', '', ''],
        'Fr': ['', '', '', '', '', '', 'Nacharbeit 2']
      }
    },
    { name: "Đuro Primjer-Šarić", hours: 1, schedule: { 'Mo': ['', '', '', '', 'Kunst 1', '', ''], 'Di': [], 'Mi': [], 'Do': [], 'Fr': [] } },
  ];
  /* periods */
  const timeLabels = [
    '1. 08:00–08:45', '2. 09:05–09:50', '3. 09:55–10:40', '4. 10:45–11:30',
    '5. 12:15–13:00', '6. 13:05–13:50', '7. 13:55–14:40'
  ];
  function render() { return \`\${x}\`; }
</script></html>`;

const data = parseTimetablePage(PAGE);
const version: TimetableVersion = { ...data, versionId: 'v1', sourceUrl: 'x', validFrom: '2026-09-01', importedBy: 'admin' };
const iso = (dateKey: string, hhmm: string) => new Date(`${dateKey}T${hhmm}:00+01:00`).toISOString();

describe('timetable page', () => {
  it('reads periods and teachers without running the page', () => {
    expect(data.periods.map((p) => p.start)).toEqual(['08:00', '09:05', '09:55', '10:45', '12:15', '13:05', '13:55']);
    expect(data.teachers.map((t) => t.name)).toEqual(['Ana Testić', 'Đuro Primjer-Šarić']);
    expect(data.teachers[1].week.Di).toHaveLength(7);
  });
  it('lessons on a date (Monday 2026-12-14)', () => {
    expect(lessonsOn(data, 'Ana Testić', '2026-12-14')).toEqual([
      { period: 1, start: '08:00', end: '08:45', subject: 'Mathematik 5' },
      { period: 2, start: '09:05', end: '09:50', subject: 'Mathematik 6' },
    ]);
    expect(lessonsOn(data, 'Ana Testić', '2026-12-13')).toEqual([]);
  });
  it('broken page → Bosnian error', () => {
    expect(() => parseTimetablePage('<html>nema</html>')).toThrow(/nije pronađen/);
  });
  it('change list', () => {
    const changed = structuredClone(data);
    changed.teachers[0].week.Mo[0] = '';
    changed.teachers.push({ name: 'Nova Osoba', hours: 0, week: { Mo: [], Di: [], Mi: [], Do: [], Fr: [] } });
    expect(diffTimetables(data, changed)).toEqual(['Novi nastavnik: Nova Osoba.', 'Ana Testić: promijenjeno 1 polje.']);
    expect(diffTimetables(data, data)).toEqual(['Nema promjena u odnosu na trenutni raspored.']);
  });
  it('version that applies on a date', () => {
    const v2 = { ...version, versionId: 'v2', validFrom: '2027-02-01' };
    expect(versionFor([version, v2], '2027-01-15')?.versionId).toBe('v1');
    expect(versionFor([version, v2], '2027-02-01')?.versionId).toBe('v2');
    expect(versionFor([version], '2026-08-01')).toBeNull();
  });
});

describe('teacher links (by e-mail)', () => {
  const staff = [
    { fullName: 'Testić Ana', email: 'ana.testic@idss.ba' },
    { fullName: 'Djuro Primjer Šarić', email: 'djuro.saric@idss.ba' },
    { fullName: 'Zamjena Novak', email: 'zamjena.novak@idss.ba' },
    { fullName: 'Vera Novoprezime', email: 'vera.staro@idss.ba' },
    { fullName: 'Mira Srednje Prezime', email: 'mira.prezime@idss.ba' },
  ];
  it('matches names in any order, with/without diacritics, by mailbox name, or with a middle name', () => {
    const r = matchTeachers(['Ana Testić', 'Đuro Primjer-Šarić', 'Vera Staro', 'Mira Prezime', 'Nepoznat Neko'], staff);
    expect(r.links).toEqual([
      { name: 'Ana Testić', email: 'ana.testic@idss.ba' },
      { name: 'Đuro Primjer-Šarić', email: 'djuro.saric@idss.ba' },
      { name: 'Vera Staro', email: 'vera.staro@idss.ba' },
      { name: 'Mira Prezime', email: 'mira.prezime@idss.ba' },
    ]);
    expect(r.unmatched).toEqual(['Nepoznat Neko']);
  });
  it('a replacement linked by hand is kept (timetable name → the person who actually teaches)', () => {
    const r = matchTeachers(['Nepoznat Neko'], staff, [{ name: 'Nepoznat Neko', email: 'zamjena.novak@idss.ba', manual: true }]);
    expect(r.links).toEqual([{ name: 'Nepoznat Neko', email: 'zamjena.novak@idss.ba', manual: true }]);
  });
  it('staff list pasted from Excel: tab or comma; wrong e-mails are reported, not guessed', () => {
    const r = parseStaffList('Ana Testić\tana.testic@idss.ba\nMaja Primjer, maja primjerić@idss.ba\nBez Maila\nIvo Ivić;ivo@example.com', 'NASTAVNIK');
    expect(r.entries).toEqual([{ fullName: 'Ana Testić', email: 'ana.testic@idss.ba', group: 'NASTAVNIK' }]);
    expect(r.invalid.map((x) => x.reason)).toEqual(['e-mail nije ispravna @idss.ba adresa', 'nedostaje e-mail', 'e-mail nije ispravna @idss.ba adresa']);
  });
});

describe('school calendar 2026/27', () => {
  const cal = SCHOOL_CALENDAR_2026_27;
  it('winter: teachers off until 08.01., other staff until 04.01. (DL-022 q4)', () => {
    expect(dayStatus(cal, '2027-01-05', true).dayOff).toBe(true);
    expect(dayStatus(cal, '2027-01-05', false)).toMatchObject({ dayOff: false, lessons: false });
    expect(dayStatus(cal, '2027-01-04', false).dayOff).toBe(true);
    expect(dayStatus(cal, '2027-01-11', true)).toMatchObject({ dayOff: false, lessons: true });
  });
  it('autumn holidays: working day, no lessons (q2); public holiday off for all', () => {
    expect(dayStatus(cal, '2026-10-20', true)).toMatchObject({ dayOff: false, lessons: false });
    expect(dayStatus(cal, '2026-11-25', false).dayOff).toBe(true);
    expect(dayStatus(cal, '2026-12-16', true)).toMatchObject({ dayOff: false, lessons: true });
    expect(dayStatus(cal, '2026-12-19', true).dayOff).toBe(true); // Saturday
  });
});

describe('lesson-start control', () => {
  const employees = [
    { uid: 'u1', fullName: 'ana.testic', email: 'ana.testic@idss.ba', personCategory: 'ADMINISTRATIVNO_OSOBLJE' },
    { uid: 'u9', fullName: 'Ostali Radnik', email: 'ostali@idss.ba', personCategory: 'ADMINISTRATIVNO_OSOBLJE' },
  ];
  const src = {
    calendar: SCHOOL_CALENDAR_2026_27,
    timetables: [version],
    links: [{ name: 'Ana Testić', email: 'ana.testic@idss.ba' }],
    staff: [{ fullName: 'Ana Testić', email: 'ana.testic@idss.ba', group: 'NASTAVNIK' as const }],
  };
  const people = employees.map((e) => ({ uid: e.uid, fullName: e.fullName, active: true, requiresQr: true }));
  const run = (dateKey: string, events: Array<[string, string]>, dayOver = true) =>
    detectDayAnomalies({
      dateKey,
      employees: people,
      events: events.map(([t, type]) => ({ employeeId: 'u1', eventType: type as 'DOLAZAK', serverTimestampIso: iso(dateKey, t) })),
      rejected: [],
      records: [],
      dayOver,
      ...dayControl(dateKey, employees, src),
    }).filter((a) => a.employeeId === 'u1');

  it('first lesson 08:00, scan 08:01 → 1 min late (Director example)', () => {
    const a = run('2026-12-14', [['08:01', 'DOLAZAK'], ['15:00', 'IZLAZAK']]);
    expect(a.map((x) => x.code)).toEqual(['CAS_KASNIO']);
    expect(a[0].detail).toBe('1. čas počinje u 08:00, dolazak u 08:01 — kašnjenje 1 min.');
  });
  it('scan 08:00 is on time', () => {
    expect(run('2026-12-14', [['08:00', 'DOLAZAK'], ['15:00', 'IZLAZAK']])).toEqual([]);
  });
  it('exit during own lesson and departure before the end of the last lesson', () => {
    const a = run('2026-12-14', [['07:50', 'DOLAZAK'], ['08:20', 'IZLAZAK'], ['08:40', 'POVRATAK'], ['09:30', 'IZLAZAK']]);
    expect(a.map((x) => x.code)).toEqual(['IZLAZAK_TOKOM_CASA', 'ODLAZAK_PRIJE_KRAJA_NASTAVE']);
    expect(a[0].detail).toContain('1. časa (08:00–08:45), povratak u 08:40');
  });
  it('no scan on a lesson day → dan s nastavom bez skeniranja; other staff → radni dan bez evidencije', () => {
    const all = detectDayAnomalies({
      dateKey: '2026-12-14', employees: people, events: [], rejected: [], records: [], dayOver: true,
      ...dayControl('2026-12-14', employees, src),
    });
    expect(all.map((a) => `${a.employeeId}:${a.code}`)).toEqual(['u1:NASTAVNI_DAN_BEZ_SKENIRANJA', 'u9:RADNI_DAN_BEZ_EVIDENCIJE']);
  });
  it('teacher on winter holiday 05.01. is not flagged, other staff is', () => {
    const all = detectDayAnomalies({
      dateKey: '2027-01-05', employees: people, events: [], rejected: [], records: [], dayOver: true,
      ...dayControl('2027-01-05', employees, src),
    });
    expect(all.map((a) => a.employeeId)).toEqual(['u9']);
  });
  it('monthly overview', () => {
    const days = ['2026-12-14', '2026-12-15'];
    const anomalies = [...run('2026-12-14', [['08:07', 'DOLAZAK'], ['15:00', 'IZLAZAK']])];
    const [row] = teachingMonthSummary(days, employees, src, anomalies);
    expect(row).toMatchObject({ uid: 'u1', fullName: 'Ana Testić', lessonDays: 2, lessons: 3, lateDays: 1, lateMinutes: 7 });
  });
});

describe('staff directory groups (Director 2026-12-16)', () => {
  const employees = [
    { uid: 'p1', fullName: 'odgajatelj', email: 'odg@idss.ba', personCategory: 'ADMINISTRATIVNO_OSOBLJE' },
    { uid: 's1', fullName: 'info', email: 'info@idss.ba', personCategory: 'NASTAVNO_OSOBLJE' },
  ];
  const src = {
    calendar: SCHOOL_CALENDAR_2026_27,
    timetables: [version],
    links: [],
    staff: [
      { fullName: 'Odgajateljica Primjer', email: 'odg@idss.ba', group: 'ODGAJATELJ' as const },
      { fullName: 'Prateći Radnik', email: 'info@idss.ba', group: 'PRATECE' as const },
    ],
  };
  it('educator without timetable follows the teachers calendar; support staff the other-staff calendar (by e-mail)', () => {
    const c = dayControl('2027-01-05', employees, src);
    expect(c.dayStatusFor?.('p1').dayOff).toBe(true);
    expect(c.dayStatusFor?.('s1').dayOff).toBe(false);
    expect(c.lessonsBy?.size).toBe(0);
  });
});

describe('pre-school calendar (Director 2026-12-16)', () => {
  const employees = [
    { uid: 'p1', fullName: 'x', email: 'odg@idss.ba' },
    { uid: 't1', fullName: 'y', email: 'nast@idss.ba' },
    { uid: 's1', fullName: 'z', email: 'prat@idss.ba' },
  ];
  const src = {
    calendar: SCHOOL_CALENDAR_2026_27,
    preschoolCalendar: PRESCHOOL_CALENDAR_2026_27,
    timetables: [],
    links: [],
    staff: [
      { fullName: 'Odg Primjer', email: 'odg@idss.ba', group: 'ODGAJATELJ' as const },
      { fullName: 'Nast Primjer', email: 'nast@idss.ba', group: 'NASTAVNIK' as const },
      { fullName: 'Prat Primjer', email: 'prat@idss.ba', group: 'PRATECE' as const },
    ],
  };
  const off = (date: string, uid: string) => dayControl(date, employees, src).dayStatusFor?.(uid).dayOff;
  it('educators follow the pre-school calendar, others the school calendar', () => {
    // 04.01.2027: pre-school back; school teachers still off; other staff still off (inclusive)
    expect(off('2027-01-04', 'p1')).toBe(false);
    expect(off('2027-01-04', 't1')).toBe(true);
    expect(off('2027-01-04', 's1')).toBe(true);
    // 25.09.2026 staff training: working day for educators
    expect(off('2026-09-25', 'p1')).toBe(false);
    // 23.12.2026 winter holidays for everybody
    expect(off('2026-12-23', 'p1')).toBe(true);
  });
});

describe('working hours of other staff (Director 2026-12-16)', () => {
  const employees = [
    { uid: 'w1', fullName: 'w1', email: 'pola.radnog@idss.ba', personCategory: 'ADMINISTRATIVNO_OSOBLJE', recordingRegimeId: 'r-fixed' },
    { uid: 'w2', fullName: 'w2', email: 'redovno@idss.ba', personCategory: 'ADMINISTRATIVNO_OSOBLJE', recordingRegimeId: 'r-fixed' },
    { uid: 't1', fullName: 't1', email: 'ana.testic@idss.ba', personCategory: 'NASTAVNO_OSOBLJE', recordingRegimeId: 'r-fixed' },
  ];
  const src = {
    calendar: SCHOOL_CALENDAR_2026_27,
    timetables: [version],
    links: [{ name: 'Ana Testić', email: 'ana.testic@idss.ba' }],
    staff: [
      { fullName: 'Pola Radnog', email: 'pola.radnog@idss.ba', group: 'PRATECE' as const, workStart: '12:00', workEnd: '16:00' },
      { fullName: 'Redovno Radi', email: 'redovno@idss.ba', group: 'PRATECE' as const },
      { fullName: 'Ana Testić', email: 'ana.testic@idss.ba', group: 'NASTAVNIK' as const },
    ],
    fixedRegimes: new Set(['r-fixed']),
  };
  const run = (uid: string, events: Array<[string, string]>) =>
    detectDayAnomalies({
      dateKey: '2026-12-14',
      employees: employees.map((e) => ({ uid: e.uid, fullName: e.fullName, active: true, requiresQr: true })),
      events: events.map(([t, type]) => ({ employeeId: uid, eventType: type as 'DOLAZAK', serverTimestampIso: iso('2026-12-14', t) })),
      rejected: [],
      records: [],
      dayOver: true,
      ...dayControl('2026-12-14', employees, src),
    }).filter((a) => a.employeeId === uid);

  it('own hours from the directory, else 08:00–16:00; teachers are not on staff hours', () => {
    const c = dayControl('2026-12-14', employees, src);
    expect(c.workStartBy?.get('w1')).toBe('12:00');
    expect(c.workEndBy?.get('w1')).toBe('16:00');
    expect(c.workStartBy?.get('w2')).toBe('08:00');
    expect(c.workEndBy?.get('w2')).toBe('16:00');
    expect(c.workStartBy?.has('t1')).toBe(false);
  });
  it('12:00 start: arrival 11:55 on time, 12:10 → 10 min late', () => {
    expect(run('w1', [['11:55', 'DOLAZAK'], ['16:00', 'IZLAZAK']]).map((a) => a.code)).toEqual([]);
    expect(run('w1', [['12:10', 'DOLAZAK'], ['16:00', 'IZLAZAK']]).find((a) => a.code === 'KASNI_DOLAZAK')?.detail).toContain('kašnjenje 10 min');
  });
  it('leaving 15:30 instead of 16:00 → early departure 30 min', () => {
    const a = run('w2', [['07:58', 'DOLAZAK'], ['15:30', 'IZLAZAK']]);
    expect(a.map((x) => x.code)).toEqual(['RANIJI_ODLAZAK']);
    expect(a[0].detail).toContain('30 min ranije');
  });
  it('teacher leaving after the last lesson is not an early departure', () => {
    expect(run('t1', [['07:55', 'DOLAZAK'], ['13:00', 'IZLAZAK']]).some((x) => x.code === 'RANIJI_ODLAZAK')).toBe(false);
  });
  it('directory line may carry own hours: "Ime\\te-mail\\t12:00-16:00"', () => {
    const r = parseStaffList('Pola Radnog\tpola.radnog@idss.ba\t12:00-16:00\nRedovno Radi\tredovno@idss.ba\nLoše Vrijeme\tlose@idss.ba\t16:00-12:00', 'PRATECE');
    expect(r.entries).toEqual([
      { fullName: 'Pola Radnog', email: 'pola.radnog@idss.ba', group: 'PRATECE', workStart: '12:00', workEnd: '16:00' },
      { fullName: 'Redovno Radi', email: 'redovno@idss.ba', group: 'PRATECE' },
    ]);
    expect(r.invalid).toEqual([{ line: 'Loše Vrijeme\tlose@idss.ba\t16:00-12:00', reason: 'radno vrijeme nije u obliku 08:00-16:00' }]);
  });
});
