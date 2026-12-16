import { useCallback, useEffect, useMemo, useState } from 'react';
import { fixedPublicHolidays } from '../../domain/anomalies';
import { SCHOOL_CALENDAR_2026_27, type SchoolCalendar } from '../../domain/schoolCalendar';
import type { ControlSources, StaffEntry } from '../../domain/teachingControl';
import type { TeacherLink, TimetableVersion } from '../../domain/timetable';
import {
  fetchNonWorkingDays,
  fetchSchoolCalendar,
  fetchTeacherLinks,
  fetchTimetableVersions,
} from '../../infrastructure/firestoreRepo';

export interface ControlState {
  /** Saved calendar, or the 2026/27 calendar from the PDF until one is saved. */
  calendar: SchoolCalendar;
  calendarSaved: boolean;
  legacyDays: string[];
  timetables: TimetableVersion[];
  links: TeacherLink[];
  staff: StaffEntry[];
  sources: ControlSources;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Calendar, timetable versions and teacher links for the admin screens (S04, DL-022). */
export function useControlSources(): ControlState {
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null);
  const [legacyDays, setLegacyDays] = useState<string[]>([]);
  const [timetables, setTimetables] = useState<TimetableVersion[]>([]);
  const [links, setLinks] = useState<TeacherLink[]>([]);
  const [staff, setStaff] = useState<StaffEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cal, legacy, tts, lks] = await Promise.all([
        fetchSchoolCalendar(),
        fetchNonWorkingDays(),
        fetchTimetableVersions(),
        fetchTeacherLinks(),
      ]);
      setCalendar(cal);
      setLegacyDays(legacy);
      setTimetables(tts);
      setLinks(lks.links);
      setStaff(lks.staff);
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
  const sources = useMemo<ControlSources>(() => {
    const years = new Set([Number(effective.teachingStart.slice(0, 4)), Number(effective.teachingEnd.slice(0, 4)), new Date().getFullYear()]);
    return {
      calendar: effective,
      legacyNonWorking: new Set([...legacyDays, ...[...years].flatMap((y) => fixedPublicHolidays(y))]),
      timetables,
      links,
      staff,
    };
  }, [effective, legacyDays, timetables, links, staff]);

  return {
    calendar: effective,
    calendarSaved: calendar !== null,
    legacyDays,
    timetables,
    links,
    staff,
    sources,
    loading,
    error,
    reload,
  };
}
