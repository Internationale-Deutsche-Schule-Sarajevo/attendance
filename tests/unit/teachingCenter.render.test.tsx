import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/infrastructure/firestoreRepo', () => ({}));
vi.mock('../../src/lib/feedback', () => ({ signalFeedback: () => undefined }));

import { PRESCHOOL_CALENDAR_2026_27, SCHOOL_CALENDAR_2026_27 } from '../../src/domain/schoolCalendar';
import type { ControlState } from '../../src/features/admin/useControlSources';
import { TeachingCenter } from '../../src/features/admin/TeachingCenter';

const staff = [
  { fullName: 'Ana Testić', email: 'ana.testic@idss.ba', group: 'NASTAVNIK' as const },
  { fullName: 'Ivo Prateći', email: 'ivo@idss.ba', group: 'PRATECE' as const },
];
const control: ControlState = {
  calendar: SCHOOL_CALENDAR_2026_27,
  calendarSaved: false,
  preschoolCalendar: PRESCHOOL_CALENDAR_2026_27,
  preschoolSaved: false,
  legacyDays: [],
  timetables: [
    {
      versionId: 'tt-1',
      sourceUrl: 'https://example.com/raspored',
      validFrom: '2026-09-01',
      importedBy: 'a',
      periods: [{ index: 1, start: '08:00', end: '08:45' }],
      teachers: [{ name: 'Ana Testić', hours: 1, week: { Mo: ['Mat 5a'], Di: [], Mi: [], Do: [], Fr: [] } }],
    },
  ],
  links: [{ name: 'Ana Testić', email: 'ana.testic@idss.ba' }],
  staff,
  sources: { calendar: SCHOOL_CALENDAR_2026_27, timetables: [], links: [], staff },
  loading: false,
  error: null,
  reload: async () => undefined,
};
const admin = { uid: 'a', email: 'admin@idss.ba', fullName: 'Admin', role: 'admin' } as never;

describe('TeachingCenter renders every tab (admin screen smoke test)', () => {
  for (const section of ['control', 'timetable', 'calendar', 'preschool', 'staff'] as const) {
    it(section, () => {
      const html = renderToString(
        <TeachingCenter currentUser={admin} employees={[]} regimes={[]} readOnly={false} control={control} initialSection={section} />,
      );
      expect(html.length).toBeGreaterThan(500);
      if (section === 'staff') expect(html).toContain('Prateće osoblje');
      if (section === 'preschool') expect(html).toContain('predškolske grupe');
      if (section === 'timetable') expect(html).toContain('Povezivanje nastavnika');
    });
  }
});
