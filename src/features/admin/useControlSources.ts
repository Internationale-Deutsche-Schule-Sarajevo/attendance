import { useCallback, useEffect, useMemo, useState } from 'react';
import { fixedPublicHolidays } from '../../domain/anomalies';
import { PRESCHOOL_CALENDAR_2026_27, SCHOOL_CALENDAR_2026_27, type SchoolCalendar } from '../../domain/schoolCalendar';
import type { ControlSources, StaffEntry } from '../../domain/teachingControl';
import type { TeacherLink, TimetableVersion } from '../../domain/timetable';
import {
  DEFAULT_WORK_RULES,
  fetchNonWorkingDays,
  fetchRecordingRegimes,
  fetchWorkRules,
  fetchSchoolCalendar,
  fetchTeacherLinks,
  fetchTimetableVersions,
  type WorkRules,
} from '../../infrastructure/firestoreRepo';

export interface ControlState {
  /** Saved calendar, or the 2026/27 calendar from the PDF until one is saved. */
  calendar: SchoolCalendar;
  calendarSaved: boolean;
  /** Saved pre-school calendar, or the 2026/27 one from the PDF until one is saved. */
  preschoolCalendar: SchoolCalendar;
  preschoolSaved: boolean;
  legacyDays: string[];
  timetables: TimetableVersion[];
  links: TeacherLink[];
  staff: StaffEntry[];
  workRules: WorkRules;
  sources: ControlSources;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Calendar, timetable versions and teacher links for the admin screens (S04, DL-022). */
export function useControlSources(): ControlState {
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null);
  const [preschool, setPreschool] = useState<SchoolCalendar | null>(null);
  const [legacyDays, setLegacyDays] = useState<string[]>([]);
  const [timetables, setTimetables] = useState<TimetableVersion[]>([]);
  const [links, setLinks] = useState<TeacherLink[]>([]);
  const [staff, setStaff] = useState<StaffEntry[]>([]);
  const [workRules, setWorkRules] = useState<WorkRules>(DEFAULT_WORK_RULES);
  const [fixedRegimes, setFixedRegimes] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cal, pre, legacy, tts, lks, rules, regimes] = await Promise.all([
        fetchSchoolCalendar(),
        fetchSchoolCalendar('preschool'),
        fetchNonWorkingDays(),
        fetchTimetableVersions(),
        fetchTeacherLinks(),
        fetchWorkRules(),
        fetchRecordingRegimes(),
      ]);
      setCalendar(cal);
      setPreschool(pre);
      setLegacyDays(legacy);
      setTimetables(tts);
      setLinks(lks.links);
      setStaff(lks.staff);
      setWorkRules(rules);
      setFixedRegimes(new Set(regimes.filter((r) => r.regimeType === 'REDOVNO').map((r) => r.regimeId)));
    } catch {
      setError('Kalendar i raspored nije moguće učitati. Pokušajte ponovo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const effective = calendar ?? SCHOOL_CALENDAR_2026_27;
  const effectivePre = preschool ?? PRESCHOOL_CALENDAR_2026_27;
  const sources = useMemo<ControlSources>(() => {
    const years = new Set([Number(effective.teachingStart.slice(0, 4)), Number(effective.teachingEnd.slice(0, 4)), new Date().getFullYear()]);
    return {
      calendar: effective,
      legacyNonWorking: new Set([...legacyDays, ...[...years].flatMap((y) => fixedPublicHolidays(y))]),
      timetables,
      links,
      staff,
      preschoolCalendar: effectivePre,
      staffStart: workRules.staffStartTime,
      staffEnd: workRules.staffEndTime,
      fixedRegimes,
    };
  }, [effective, effectivePre, legacyDays, timetables, links, staff, workRules, fixedRegimes]);

  return {
    calendar: effective,
    calendarSaved: calendar !== null,
    preschoolCalendar: effectivePre,
    preschoolSaved: preschool !== null,
    legacyDays,
    timetables,
    links,
    staff,
    workRules,
    sources,
    loading,
    error,
    reload,
  };
}
