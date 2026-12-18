import { AlertTriangle, CalendarDays, Download, FileText, GraduationCap, Link2, RefreshCw, Table2, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ANOMALY_LABELS, type Anomaly } from '../../domain/anomalies';
import { getTodaySarajevoDateKey } from '../../domain/attendanceLogic';
import { exportToPdf, exportToXlsx } from '../../domain/exportUtils';
import {
  CALENDAR_TYPE_LABELS,
  DAY_OFF_LABELS,
  dayStatus,
  legacyDaysToEntries,
  validateEntry,
  type CalendarEntry,
  type CalendarEntryType,
  type CalendarKind,
  type DayOffFor,
  type SchoolCalendar,
} from '../../domain/schoolCalendar';
import {
  formatStaffList,
  parseStaffList,
  STAFF_GROUP_LABELS,
  STAFF_GROUPS,
  teachingMonthSummary,
  type StaffGroup,
} from '../../domain/teachingControl';
import {
  DEFAULT_TIMETABLE_URL,
  diffTimetables,
  matchTeachers,
  normalizeName,
  parseTimetablePage,
  versionFor,
  WEEK_DAY_LABELS,
  WEEK_DAYS,
  type TeacherLink,
  type TimetableData,
} from '../../domain/timetable';
import {
  fetchMonthAttendance,
  saveSchoolCalendar,
  saveTeacherLinks,
  saveTimetableVersion,
} from '../../infrastructure/firestoreRepo';
import { signalFeedback } from '../../lib/feedback';
import type { EmployeeProfile, RecordingRegime } from '../../types';
import { computeMonthAnomalies, daysOfMonth, type MonthData } from './monthAnomalies';
import type { ControlState } from './useControlSources';

type Section = 'control' | 'timetable' | 'calendar' | 'preschool' | 'staff';

interface TeachingCenterProps {
  currentUser: EmployeeProfile;
  employees: EmployeeProfile[];
  regimes: RecordingRegime[];
  readOnly: boolean;
  control: ControlState;
  initialSection?: Section;
}

const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
const monthLabel = (monthKey: string) => `${MONTHS[Number(monthKey.slice(5, 7)) - 1]} ${monthKey.slice(0, 4)}.`;
const bsDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}.`;
const shortDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

const inputCls = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#000000] min-h-[44px]';
const primaryBtn =
  'inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]';
const secondaryBtn =
  'inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 disabled:opacity-50 min-h-[44px]';

/** S04 (DL-022): lesson-start control, timetable and school calendar. */
export function TeachingCenter({ currentUser, employees, regimes, readOnly, control, initialSection = 'control' }: TeachingCenterProps) {
  const [section, setSection] = useState<Section>(initialSection);
  const tabs: Array<{ key: Section; label: string; Icon: typeof Table2 }> = [
    { key: 'control', label: 'Kontrola nastave', Icon: GraduationCap },
    { key: 'timetable', label: 'Raspored časova', Icon: Table2 },
    { key: 'calendar', label: 'Školski kalendar', Icon: CalendarDays },
    { key: 'preschool', label: 'Predškolski kalendar', Icon: CalendarDays },
    { key: 'staff', label: 'Spisak zaposlenih', Icon: Users },
  ];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#000000]">Nastava i kalendar</h2>
          <p className="text-xs text-slate-600">Dolasci nastavnika upoređeni s rasporedom časova i školskim kalendarom.</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-[#F7F8FA] p-1">
          {tabs.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold min-h-[40px] ${
                section === key ? 'bg-[#035EA1] text-white' : 'text-slate-700 hover:text-[#000000]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {control.error && <Alert text={control.error} />}
      {section === 'control' && <ControlSection employees={employees} regimes={regimes} control={control} />}
      {section === 'timetable' && (
        <TimetableSection currentUser={currentUser} employees={employees} readOnly={readOnly} control={control} />
      )}
      {section === 'calendar' && <CalendarSection key="school" currentUser={currentUser} readOnly={readOnly} control={control} kind="school" />}
      {section === 'preschool' && <CalendarSection key="preschool" currentUser={currentUser} readOnly={readOnly} control={control} kind="preschool" />}
      {section === 'staff' && <StaffSection currentUser={currentUser} employees={employees} readOnly={readOnly} control={control} />}
    </section>
  );
}

function Alert({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs text-[#E8262C]">
      {text}
    </p>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-lg border border-[#08ABE6] bg-[#08ABE6]/10 p-3 text-xs text-[#000000]">
      {text}
    </p>
  );
}

// ── Kontrola nastave ──────────────────────────────────────────────────────────

const TEACHING_CODES = new Set(['CAS_KASNIO', 'ODLAZAK_PRIJE_KRAJA_NASTAVE', 'IZLAZAK_TOKOM_CASA', 'NASTAVNI_DAN_BEZ_SKENIRANJA']);

function ControlSection({ employees, regimes, control }: { employees: EmployeeProfile[]; regimes: RecordingRegime[]; control: ControlState }) {
  const todayKey = getTodaySarajevoDateKey();
  const [monthKey, setMonthKey] = useState(todayKey.slice(0, 7));
  const [data, setData] = useState<MonthData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchMonthAttendance(monthKey));
    } catch {
      setError('Podatke za mjesec nije moguće učitati.');
    } finally {
      setLoading(false);
    }
  }, [monthKey]);
  useEffect(() => {
    void load();
  }, [load]);

  const days = useMemo(() => daysOfMonth(monthKey, todayKey), [monthKey, todayKey]);
  const anomalies = useMemo<Anomaly[]>(
    () => (data ? computeMonthAnomalies(data, employees, regimes, monthKey, todayKey, control.sources) : []),
    [data, employees, regimes, monthKey, todayKey, control.sources],
  );
  const rows = useMemo(() => teachingMonthSummary(days, employees, control.sources, anomalies), [days, employees, control.sources, anomalies]);
  const events = useMemo(
    () =>
      anomalies
        .filter((a) => TEACHING_CODES.has(a.code))
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.employeeName.localeCompare(b.employeeName, 'bs')),
    [anomalies],
  );

  const headers = ['Nastavnik', 'Dana s nastavom', 'Časova', 'Dana kašnjenja', 'Kašnjenje ukupno (min)', 'Raniji izlazak', 'Izlazak tokom časa', 'Bez skeniranja'];
  const tableRows = rows.map((r) => [r.fullName, r.lessonDays, r.lessons, r.lateDays, r.lateMinutes, r.earlyDepartures, r.exitsDuringLessons, r.daysWithoutScan]);
  const slug = `IDSS_Kontrola_nastave_${monthKey}`;

  if (control.timetables.length === 0 || control.links.length === 0) {
    return (
      <Notice
        text={
          control.timetables.length === 0
            ? 'Raspored časova još nije učitan. Otvorite „Raspored časova“ i dodirnite „Učitaj raspored“.'
            : 'Nastavnici iz rasporeda još nisu povezani sa zaposlenicima. Otvorite „Raspored časova“ → „Povezivanje nastavnika“.'
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="teach-month" className="text-xs font-semibold text-[#000000]">
          Mjesec:
        </label>
        <input id="teach-month" type="month" value={monthKey} max={todayKey.slice(0, 7)} onChange={(e) => e.target.value && setMonthKey(e.target.value)} className={inputCls} />
        <button type="button" onClick={() => void load()} aria-label="Osvježi" className={secondaryBtn}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <span className="flex-1" />
        <button
          type="button"
          disabled={rows.length === 0}
          onClick={() =>
            void exportToPdf(slug, `Kontrola nastave — ${monthLabel(monthKey)}`, 'Dolasci nastavnika upoređeni s rasporedom časova (DL-022)', headers, tableRows).catch(() =>
              setError('PDF nije moguće napraviti.'),
            )
          }
          className={secondaryBtn}
        >
          <FileText className="h-4 w-4 text-[#E8262C]" /> PDF
        </button>
        <button
          type="button"
          disabled={rows.length === 0}
          onClick={() =>
            exportToXlsx(slug, 'Kontrola_nastave', headers, tableRows, [
              `Kontrola nastave — ${monthLabel(monthKey)}`,
              'Kašnjenje = dolazak skeniran poslije minute početka prvog časa (DL-022).',
            ])
          }
          className={secondaryBtn}
        >
          <Download className="h-4 w-4 text-[#035EA1]" /> Excel
        </button>
      </div>
      {error && <Alert text={error} />}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs text-[#000000]">
          <thead className="bg-[#F7F8FA] text-left">
            <tr>
              {headers.map((h) => (
                <th key={h} className="px-3 py-2 font-bold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={r.uid}>
                <td className="px-3 py-2 font-semibold whitespace-nowrap">
                  {r.fullName}
                  {r.timetableName !== r.fullName && <span className="block text-[10px] font-normal text-slate-500">u rasporedu: {r.timetableName}</span>}
                </td>
                <td className="px-3 py-2 tabular-nums">{r.lessonDays}</td>
                <td className="px-3 py-2 tabular-nums">{r.lessons}</td>
                <td className={`px-3 py-2 tabular-nums ${r.lateDays ? 'font-bold text-[#E8262C]' : ''}`}>{r.lateDays}</td>
                <td className={`px-3 py-2 tabular-nums ${r.lateMinutes ? 'font-bold text-[#E8262C]' : ''}`}>{r.lateMinutes}</td>
                <td className="px-3 py-2 tabular-nums">{r.earlyDepartures}</td>
                <td className="px-3 py-2 tabular-nums">{r.exitsDuringLessons}</td>
                <td className="px-3 py-2 tabular-nums">{r.daysWithoutScan}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h3 className="text-sm font-bold text-[#000000]">Pojedinosti ({events.length})</h3>
        {events.length === 0 ? (
          <p className="mt-2 text-xs text-slate-600">Nema kašnjenja ni drugih odstupanja od rasporeda u ovom mjesecu.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
            {events.map((a, i) => (
              <li key={`${a.dateKey}-${a.employeeId}-${a.code}-${i}`} className="flex items-start gap-2 p-2.5 text-xs text-[#000000]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#E8262C]" />
                <span>
                  <strong>{shortDate(a.dateKey)} · {a.employeeName}</strong> — {ANOMALY_LABELS[a.code]}: {a.detail}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Raspored časova ───────────────────────────────────────────────────────────

function TimetableSection({ currentUser, employees, readOnly, control }: { currentUser: EmployeeProfile; employees: EmployeeProfile[]; readOnly: boolean; control: ControlState }) {
  const todayKey = getTodaySarajevoDateKey();
  const current = versionFor(control.timetables, '9999-12-31');
  const [url, setUrl] = useState(current?.sourceUrl ?? DEFAULT_TIMETABLE_URL);
  const [validFrom, setValidFrom] = useState(todayKey);
  const [preview, setPreview] = useState<{ data: TimetableData; changes: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftLinks, setDraftLinks] = useState<TeacherLink[] | null>(null);
  const [viewTeacher, setViewTeacher] = useState('');

  const teachers = useMemo(
    () => control.staff.filter((p) => p.group !== 'PRATECE').sort((a, b) => a.fullName.localeCompare(b.fullName, 'bs')),
    [control.staff],
  );
  const names = useMemo(() => (current ? current.teachers.map((t) => t.name) : []), [current]);
  const links = draftLinks ?? control.links;
  const hasAccount = (email: string) => employees.some((e) => e.email?.toLowerCase() === email);
  const nameOf = (email: string) => control.staff.find((p) => p.email === email)?.fullName ?? email;

  const load = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setPreview(null);
    try {
      if (!/^https:\/\/\S+$/.test(url)) throw new Error('Adresa mora počinjati sa https://');
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Stranica nije dostupna (HTTP ${res.status}).`);
      const data = parseTimetablePage(await res.text());
      setPreview({ data, changes: diffTimetables(current, data) });
    } catch (e) {
      setError(`Raspored nije učitan: ${e instanceof Error ? e.message : 'nepoznata greška'}`);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await saveTimetableVersion(preview.data, url, validFrom, currentUser.uid);
      const matched = matchTeachers(preview.data.teachers.map((t) => t.name), teachers, control.links);
      await saveTeacherLinks({ links: matched.links, staff: control.staff }, currentUser.uid);
      await control.reload();
      setPreview(null);
      setDraftLinks(null);
      setNotice(
        `Raspored sačuvan, važi od ${bsDate(validFrom)}. Povezano automatski: ${matched.links.length}` +
          (matched.unmatched.length ? `; povežite ručno: ${matched.unmatched.join(', ')}.` : '.'),
      );
      signalFeedback({ kind: 'success', title: 'Raspored sačuvan', detail: `Važi od ${bsDate(validFrom)}` });
    } catch {
      setError('Raspored nije sačuvan. Pokušajte ponovo.');
    } finally {
      setBusy(false);
    }
  };

  const setLink = (name: string, email: string) => {
    const rest = links.filter((l) => l.name !== name);
    setDraftLinks(email ? [...rest, { name, email, manual: true }] : rest);
  };

  const saveLinks = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveTeacherLinks({ links, staff: control.staff }, currentUser.uid);
      await control.reload();
      setDraftLinks(null);
      setNotice('Povezivanje nastavnika sačuvano.');
    } catch {
      setError('Povezivanje nije sačuvano. Pokušajte ponovo.');
    } finally {
      setBusy(false);
    }
  };

  const autoLink = () => {
    const matched = matchTeachers(names, teachers, links);
    setDraftLinks(matched.links);
    setNotice(matched.unmatched.length ? `Nije pronađeno automatski: ${matched.unmatched.join(', ')}.` : 'Svi nastavnici iz rasporeda su povezani.');
  };

  const shown = preview?.data ?? current;
  const hoursWarnings = (shown?.teachers ?? []).filter((t) => Object.values(t.week).flat().filter(Boolean).length !== t.hours);

  return (
    <div className="space-y-5">
      {error && <Alert text={error} />}
      {notice && <Notice text={notice} />}
      {control.staff.length === 0 && <Notice text="Prvo unesite spisak zaposlenih (kartica „Spisak zaposlenih“), da se nastavnici iz rasporeda mogu povezati." />}

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <p className="text-sm font-bold text-[#000000]">
          {current
            ? `Važeći raspored: od ${bsDate(current.validFrom)} · ${current.teachers.length} nastavnika · ${current.periods.length} časova dnevno`
            : 'Raspored časova još nije učitan.'}
        </p>
        {!readOnly && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[240px] text-xs font-semibold text-[#000000]">
              Adresa objavljenog rasporeda
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} className={`${inputCls} mt-1 w-full font-mono`} />
            </label>
            <label className="text-xs font-semibold text-[#000000]">
              Važi od
              <input type="date" value={validFrom} onChange={(e) => e.target.value && setValidFrom(e.target.value)} className={`${inputCls} mt-1 block font-mono`} />
            </label>
            <button type="button" disabled={busy} onClick={() => void load()} className={primaryBtn}>
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Učitaj raspored
            </button>
          </div>
        )}
        {preview && (
          <div className="rounded-lg border border-[#FFCB29] bg-[#FFCB29]/20 p-3 text-xs text-[#000000] space-y-2">
            <p className="font-bold">Promjene u odnosu na važeći raspored:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {preview.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void confirm()} className={primaryBtn}>
                Potvrdi i sačuvaj (važi od {bsDate(validFrom)})
              </button>
              <button type="button" disabled={busy} onClick={() => setPreview(null)} className={secondaryBtn}>
                Odustani
              </button>
            </div>
          </div>
        )}
        {hoursWarnings.length > 0 && (
          <p className="text-[11px] text-slate-600">
            Napomena: kod {hoursWarnings.length} nastavnika broj časova u tabeli nije jednak sedmičnom fondu na stranici ({hoursWarnings.map((t) => t.name).join(', ')}). Kontrola koristi tabelu.
          </p>
        )}
      </div>

      {current && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#000000]">
              <Link2 className="h-4 w-4 text-[#035EA1]" /> Povezivanje nastavnika
            </h3>
            {!readOnly && (
              <div className="flex gap-2">
                <button type="button" disabled={busy || teachers.length === 0} onClick={autoLink} className={secondaryBtn}>
                  Poveži automatski
                </button>
                <button type="button" disabled={busy || !draftLinks} onClick={() => void saveLinks()} className={primaryBtn}>
                  Sačuvaj povezivanje
                </button>
              </div>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Ime iz rasporeda → osoba koja stvarno drži te časove. Za zamjenu (npr. nova nastavnica umjesto osobe koja
            piše u rasporedu) izaberite novu osobu.
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-[#000000]">
              <thead className="bg-[#F7F8FA] text-left">
                <tr>
                  <th className="px-3 py-2 font-bold">U rasporedu</th>
                  <th className="px-3 py-2 font-bold">Časove drži</th>
                  <th className="px-3 py-2 font-bold">Račun</th>
                  <th className="px-3 py-2 font-bold">Sedmica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {names.map((name) => {
                  const link = links.find((l) => l.name === name);
                  return (
                    <tr key={name}>
                      <td className="px-3 py-2 font-semibold whitespace-nowrap">{name}</td>
                      <td className="px-3 py-2">
                        {readOnly ? (
                          link ? nameOf(link.email) : '—'
                        ) : (
                          <select
                            value={link?.email ?? ''}
                            onChange={(e) => setLink(name, e.target.value)}
                            aria-label={`Ko drži časove: ${name}`}
                            className={`${inputCls} w-full max-w-xs ${link ? '' : 'border-[#E8262C]'}`}
                          >
                            <option value="">— nije povezan —</option>
                            {teachers.map((p) => (
                              <option key={p.email} value={p.email}>
                                {p.fullName}
                              </option>
                            ))}
                            {link && !teachers.some((p) => p.email === link.email) && <option value={link.email}>{link.email}</option>}
                          </select>
                        )}
                        {link?.manual && normalizeName(nameOf(link.email)).join(' ') !== normalizeName(name).join(' ') && (
                          <span className="ml-2 rounded-full bg-[#FFCB29]/40 px-2 py-0.5 text-[10px] font-bold">zamjena</span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {link ? (hasAccount(link.email) ? '✓ prijavljen' : 'još se nije prijavio') : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => setViewTeacher(viewTeacher === name ? '' : name)} className="text-[#035EA1] font-semibold hover:underline">
                          {viewTeacher === name ? 'Sakrij' : 'Prikaži'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {viewTeacher && <WeekGrid data={current} name={viewTeacher} />}
        </div>
      )}
    </div>
  );
}

// ── Spisak zaposlenih ─────────────────────────────────────────────────────────

/** Staff directory (Director, 2026-12-16): name + @idss.ba e-mail per group; also for people who sign up later. */
function StaffSection({ currentUser, employees, readOnly, control }: { currentUser: EmployeeProfile; employees: EmployeeProfile[]; readOnly: boolean; control: ControlState }) {
  const [texts, setTexts] = useState<Record<StaffGroup, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const current = texts ?? (Object.fromEntries(STAFF_GROUPS.map((g) => [g, formatStaffList(control.staff, g)])) as Record<StaffGroup, string>);
  const parsed = STAFF_GROUPS.map((g) => ({ group: g, ...parseStaffList(current[g], g) }));
  const all = parsed.flatMap((p) => p.entries);
  const dupes = all.filter((e, i) => all.findIndex((x) => x.email === e.email) !== i).map((e) => e.email);
  const invalidCount = parsed.reduce((n, p) => n + p.invalid.length, 0) + dupes.length;
  const hasAccount = (email: string) => employees.some((e) => e.email?.toLowerCase() === email);
  const unknownAccounts = employees.filter((e) => e.active && !all.some((p) => p.email === e.email?.toLowerCase()));

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await saveTeacherLinks({ links: control.links, staff: all }, currentUser.uid);
      await control.reload();
      setTexts(null);
      setMessage({ ok: true, text: `Spisak sačuvan: ${all.length} osoba.` });
      signalFeedback({ kind: 'success', title: 'Spisak sačuvan', detail: `${all.length} osoba` });
    } catch {
      setMessage({ ok: false, text: 'Spisak nije sačuvan. Pokušajte ponovo.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-600">
        Jedan red po osobi: <strong>Ime Prezime</strong>, zatim tab (ili zarez) i <strong>@idss.ba e-mail</strong> — može se
        zalijepiti iz Excela. Ko ima drugačije radno vrijeme od zajedničkog, u istom redu dobije i treću kolonu, npr.{' '}
        <strong>12:00-16:00</strong>. Sistem osobu prepoznaje po e-mailu, i kada se prijavi kasnije. Nastavnici i odgajatelji rade po
        nastavničkom kalendaru; prateće osoblje po kalendaru ostalih zaposlenih i nikada se ne poredi s rasporedom časova.
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {parsed.map(({ group, entries, invalid }) => (
          <div key={group} className="rounded-xl border border-slate-200 p-3 space-y-2">
            <p className="text-sm font-bold text-[#000000]">
              {STAFF_GROUP_LABELS[group]} <span className="font-normal text-slate-500">({entries.length})</span>
            </p>
            {!readOnly && (
              <textarea
                value={current[group]}
                onChange={(e) => setTexts({ ...current, [group]: e.target.value })}
                rows={Math.min(14, Math.max(4, entries.length + invalid.length + 1))}
                aria-label={STAFF_GROUP_LABELS[group]}
                placeholder={'Ime Prezime\time.prezime@idss.ba'}
                className="w-full rounded-lg border border-slate-300 p-2 font-mono text-[11px] text-[#000000]"
              />
            )}
            <ul className="space-y-0.5 text-[11px]">
              {entries.map((p) => (
                <li key={p.email} className={dupes.includes(p.email) ? 'text-[#E8262C]' : 'text-[#000000]'}>
                  {p.fullName} · <span className="font-mono">{p.email}</span>
                  {p.workStart && p.workEnd && <span className="font-mono"> · {p.workStart}–{p.workEnd}</span>} ·{' '}
                  {dupes.includes(p.email) ? <strong>e-mail i na drugoj listi</strong> : hasAccount(p.email) ? '✓ prijavljen' : 'još se nije prijavio'}
                </li>
              ))}
              {invalid.map((x) => (
                <li key={x.line} className="text-[#E8262C]">
                  ✗ „{x.line}“ — {x.reason}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {!readOnly && <InviteBox pending={all.filter((p) => !hasAccount(p.email))} />}
      {unknownAccounts.length > 0 && (
        <p className="text-xs text-slate-600">
          Prijavljeni, a nisu na spisku ({unknownAccounts.length}): {unknownAccounts.map((e) => e.email).join(', ')} — rade po kalendaru ostalih zaposlenih.
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || texts === null || invalidCount > 0} onClick={() => void save()} className={primaryBtn}>
            Sačuvaj spisak
          </button>
          {invalidCount > 0 && <span className="text-xs font-semibold text-[#E8262C]">Ispravite redove označene crveno ({invalidCount}).</span>}
        </div>
      )}
      {message && (message.ok ? <Notice text={message.text} /> : <Alert text={message.text} />)}
    </div>
  );
}

// S05: invitation for staff on the directory who have not activated an account yet.
export const INVITE_TEXT = `Poštovane kolegice i kolege,

škola uvodi elektronsku evidenciju radnog vremena (IDSS Attendance).

1. Na telefonu otvorite https://attendance-a35ad.web.app
2. Izaberite „Aktivacija“, upišite ime i prezime, svoju službenu @idss.ba adresu i lozinku koju sami odaberete.
3. Potvrdite link koji stigne na Vašu @idss.ba adresu, pa se prijavite.
4. Dodajte aplikaciju na početni ekran telefona (Android: meni → „Dodaj na početni ekran“; iPhone: Dijeli → „Dodaj na početni zaslon“).
5. Uključite obavijesti u kartici „Mjesečni izvještaj“.

Dolazak i izlazak bilježite skeniranjem QR koda na ulazu u školu. Za pitanja se obratite upravi.`;

function InviteBox({ pending }: { pending: Array<{ email: string }> }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  };
  if (pending.length === 0) return <Notice text="Svi sa spiska su aktivirali račun." />;
  return (
    <div className="rounded-xl border border-slate-200 p-3 space-y-2">
      <p className="text-sm font-bold text-[#000000]">Pozivnica — još se nije prijavilo: {pending.length}</p>
      <textarea readOnly value={INVITE_TEXT} rows={9} aria-label="Tekst pozivnice" className="w-full rounded-lg border border-slate-300 p-2 text-[11px] text-[#000000]" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy('text', INVITE_TEXT)} className={primaryBtn}>
          {copied === 'text' ? 'Tekst kopiran ✓' : 'Kopiraj tekst pozivnice'}
        </button>
        <button type="button" onClick={() => void copy('emails', pending.map((p) => p.email).join('; '))} className={primaryBtn}>
          {copied === 'emails' ? 'Adrese kopirane ✓' : `Kopiraj adrese (${pending.length})`}
        </button>
      </div>
      <p className="text-[11px] text-slate-500">Zalijepite adrese u polje „Bcc“ u Outlooku, a tekst u poruku, pa pošaljite sami.</p>
    </div>
  );
}

function WeekGrid({ data, name }: { data: TimetableData; name: string }) {
  const t = data.teachers.find((x) => x.name === name);
  if (!t) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-[11px] text-[#000000]">
        <caption className="bg-[#F7F8FA] px-3 py-2 text-left text-xs font-bold">Sedmični raspored — {name}</caption>
        <thead>
          <tr className="text-left">
            <th className="px-2 py-1.5">Čas</th>
            {WEEK_DAYS.map((d) => (
              <th key={d} className="px-2 py-1.5">
                {WEEK_DAY_LABELS[d]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {data.periods.map((p, i) => (
            <tr key={p.index}>
              <td className="px-2 py-1.5 whitespace-nowrap font-mono">
                {p.index}. {p.start}–{p.end}
              </td>
              {WEEK_DAYS.map((d) => (
                <td key={d} className={`px-2 py-1.5 ${t.week[d][i] ? 'bg-[#08ABE6]/10 font-semibold' : 'text-slate-400'}`}>
                  {t.week[d][i] || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Školski kalendar ──────────────────────────────────────────────────────────

const EMPTY_ENTRY: CalendarEntry = { id: '', from: '', to: '', type: 'NERADNI_DAN', label: '', offFor: 'SVI', noLessons: true };

function CalendarSection({ currentUser, readOnly, control, kind = 'school' }: { currentUser: EmployeeProfile; readOnly: boolean; control: ControlState; kind?: CalendarKind }) {
  const pre = kind === 'preschool';
  const savedCal = pre ? control.preschoolCalendar : control.calendar;
  const isSaved = pre ? control.preschoolSaved : control.calendarSaved;
  const calName = pre ? 'Kalendar predškolske grupe' : 'Školski kalendar';
  const [draft, setDraft] = useState<SchoolCalendar | null>(null);
  const [form, setForm] = useState<CalendarEntry>(EMPTY_ENTRY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmNewYear, setConfirmNewYear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cal = draft ?? savedCal;
  const dirty = draft !== null || !isSaved;
  const update = (next: SchoolCalendar) => setDraft(next);

  const submitEntry = () => {
    const entry = { ...form, id: editingId ?? `e-${Date.now().toString(36)}`, label: form.label.trim() };
    const msg = validateEntry(entry);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    update({ ...cal, entries: [...cal.entries.filter((x) => x.id !== entry.id), entry].sort((a, b) => a.from.localeCompare(b.from)) });
    setForm(EMPTY_ENTRY);
    setEditingId(null);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const withLegacy = isSaved || pre
        ? cal
        : { ...cal, entries: [...cal.entries, ...legacyDaysToEntries(control.legacyDays).filter((l) => !cal.entries.some((x) => x.from <= l.from && x.to >= l.from && x.offFor === 'SVI'))] };
      await saveSchoolCalendar(withLegacy, currentUser.uid, kind);
      await control.reload();
      setDraft(null);
      setNotice(`${calName} sačuvan.`);
      signalFeedback({ kind: 'success', title: 'Kalendar sačuvan' });
    } catch {
      setError('Kalendar nije sačuvan. Pokušajte ponovo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && <Alert text={error} />}
      {notice && <Notice text={notice} />}
      {pre && <Notice text="Ovaj kalendar važi za odgajatelje predškolske grupe (grupa „Odgajatelji“ u Spisku zaposlenih). Svi ostali rade po školskom kalendaru." />}
      {!isSaved && !draft && (
        <Notice text={`Prikazan je ${pre ? 'kalendar predškolske grupe' : 'školski kalendar'} 2026/27 prepisan iz PDF-a. Provjerite ga i dodirnite „Sačuvaj kalendar“.`} />
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label className="text-xs font-semibold text-[#000000]">
          Školska godina
          <input value={cal.schoolYear} disabled={readOnly} onChange={(e) => update({ ...cal, schoolYear: e.target.value.slice(0, 20) })} className={`${inputCls} mt-1 block w-28`} />
        </label>
        <label className="text-xs font-semibold text-[#000000]">
          {pre ? 'Prvi radni dan s djecom' : 'Prvi dan nastave'}
          <input type="date" value={cal.teachingStart} disabled={readOnly} onChange={(e) => e.target.value && update({ ...cal, teachingStart: e.target.value })} className={`${inputCls} mt-1 block font-mono`} />
        </label>
        <label className="text-xs font-semibold text-[#000000]">
          {pre ? 'Zadnji dan prije ljetnog raspusta' : 'Zadnji dan nastave'}
          <input type="date" value={cal.teachingEnd} disabled={readOnly} onChange={(e) => e.target.value && update({ ...cal, teachingEnd: e.target.value })} className={`${inputCls} mt-1 block font-mono`} />
        </label>
        <span className="flex-1" />
        {!readOnly && (
          <>
            {!confirmNewYear ? (
              <button type="button" onClick={() => setConfirmNewYear(true)} className={secondaryBtn}>
                {pre ? 'Novi kalendar predškolske grupe' : 'Novi školski kalendar'}
              </button>
            ) : (
              <span className="flex items-center gap-2 rounded-lg border border-[#FFCB29] bg-[#FFCB29]/20 p-2 text-xs">
                Isprazniti unose za novu godinu?
                <button
                  type="button"
                  onClick={() => {
                    const y = Number(cal.teachingEnd.slice(0, 4));
                    update({ schoolYear: `${y}/${String(y + 1).slice(2)}`, teachingStart: `${y}-09-01`, teachingEnd: `${y + 1}-06-20`, entries: [] });
                    setConfirmNewYear(false);
                  }}
                  className="font-bold text-[#035EA1]"
                >
                  Da
                </button>
                <button type="button" onClick={() => setConfirmNewYear(false)} className="font-semibold">
                  Ne
                </button>
              </span>
            )}
            <button type="button" disabled={busy || !dirty} onClick={() => void save()} className={primaryBtn}>
              Sačuvaj kalendar
            </button>
          </>
        )}
      </div>

      <YearView cal={cal} />

      {!readOnly && (
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <p className="text-sm font-bold text-[#000000]">{editingId ? 'Izmjena unosa' : 'Novi unos'}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold">
              Od
              <input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to || e.target.value })} className={`${inputCls} mt-1 block font-mono`} />
            </label>
            <label className="text-xs font-semibold">
              Do (uključivo)
              <input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className={`${inputCls} mt-1 block font-mono`} />
            </label>
            <label className="text-xs font-semibold flex-1 min-w-[180px]">
              Naziv
              <input value={form.label} maxLength={120} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="npr. Zimski raspust" className={`${inputCls} mt-1 w-full`} />
            </label>
            <label className="text-xs font-semibold">
              Vrsta
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CalendarEntryType })} className={`${inputCls} mt-1 block`}>
                {Object.entries(CALENDAR_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold">
              Slobodan dan za
              <select value={form.offFor} onChange={(e) => setForm({ ...form, offFor: e.target.value as DayOffFor })} className={`${inputCls} mt-1 block`}>
                {Object.entries(DAY_OFF_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold min-h-[44px]">
              <input type="checkbox" checked={form.noLessons} onChange={(e) => setForm({ ...form, noLessons: e.target.checked })} className="h-4 w-4" />
              Nema nastave
            </label>
            <button type="button" onClick={submitEntry} className={primaryBtn}>
              {editingId ? 'Primijeni' : 'Dodaj'}
            </button>
            {editingId && (
              <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY_ENTRY); }} className={secondaryBtn}>
                Odustani
              </button>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs text-[#000000]">
          <thead className="bg-[#F7F8FA] text-left">
            <tr>
              <th className="px-3 py-2 font-bold">Od – do</th>
              <th className="px-3 py-2 font-bold">Naziv</th>
              <th className="px-3 py-2 font-bold">Vrsta</th>
              <th className="px-3 py-2 font-bold">Slobodan dan za</th>
              <th className="px-3 py-2 font-bold">Nastava</th>
              {!readOnly && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {cal.entries.map((x) => (
              <tr key={x.id}>
                <td className="px-3 py-2 whitespace-nowrap font-mono">
                  {x.from === x.to ? bsDate(x.from) : `${bsDate(x.from)} – ${bsDate(x.to)}`}
                </td>
                <td className="px-3 py-2">{x.label}</td>
                <td className="px-3 py-2">{CALENDAR_TYPE_LABELS[x.type]}</td>
                <td className="px-3 py-2 font-semibold">{DAY_OFF_LABELS[x.offFor]}</td>
                <td className="px-3 py-2">{x.noLessons ? 'nema' : 'ima'}</td>
                {!readOnly && (
                  <td className="px-3 py-2 whitespace-nowrap">
                    <button type="button" onClick={() => { setEditingId(x.id); setForm(x); }} className="font-semibold text-[#035EA1] hover:underline">
                      Uredi
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ ...cal, entries: cal.entries.filter((y) => y.id !== x.id) })}
                      className="ml-3 font-semibold text-[#E8262C] hover:underline"
                    >
                      Ukloni
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draft && <p className="text-xs font-semibold text-[#E8262C]">Izmjene još nisu sačuvane.</p>}
    </div>
  );
}

/** Mini calendars September–August; colours: red = off for all, blue = teachers off, yellow = other staff off, light blue = no lessons. */
function YearView({ cal }: { cal: SchoolCalendar }) {
  const startYear = Number(cal.teachingStart.slice(0, 4));
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = (8 + i) % 12;
    const y = startYear + (8 + i >= 12 ? 1 : 0);
    return `${y}-${String(m + 1).padStart(2, '0')}`;
  });
  const colour = (d: string) => {
    const t = dayStatus(cal, d, true);
    const o = dayStatus(cal, d, false);
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd === 0 || wd === 6) return 'text-slate-300';
    if (t.dayOff && o.dayOff) return 'bg-[#E8262C] text-white';
    if (t.dayOff) return 'bg-[#035EA1] text-white';
    if (o.dayOff) return 'bg-[#FFCB29] text-[#000000]';
    if (!t.lessons) return 'bg-[#08ABE6]/25 text-[#000000]';
    return 'text-[#000000]';
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3 text-[11px] text-[#000000]">
        <Legend cls="bg-[#E8262C]" text="slobodno za sve" />
        <Legend cls="bg-[#035EA1]" text="slobodno za nastavnike" />
        <Legend cls="bg-[#FFCB29]" text="slobodno za ostale zaposlene" />
        <Legend cls="bg-[#08ABE6]/25" text="radni dan bez nastave" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {months.map((mk) => {
          const [y, m] = mk.split('-').map(Number);
          const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
          return (
            <div key={mk} className="rounded-lg border border-slate-200 p-2">
              <p className="mb-1 text-[11px] font-bold capitalize text-[#000000]">{monthLabel(mk)}</p>
              <div className="grid grid-cols-7 gap-px text-center text-[10px] tabular-nums">
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`o${i}`} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const d = `${mk}-${String(i + 1).padStart(2, '0')}`;
                  return (
                    <span key={d} title={dayStatus(cal, d, true).reason ?? ''} className={`rounded-sm py-0.5 ${colour(d)}`}>
                      {i + 1}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Legend({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-sm ${cls}`} />
      {text}
    </span>
  );
}
