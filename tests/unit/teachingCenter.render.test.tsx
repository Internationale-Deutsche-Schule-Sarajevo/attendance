import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/infrastructure/firestoreRepo', () => ({}));
vi.mock('../../src/lib/feedback', () => ({ signalFeedback: () => undefined }));
vi.mock('../../src/lib/adminApi', () => ({ runPersonAction: async () => ({ devicesRemoved: 0 }) }));

import { PRESCHOOL_CALENDAR_2026_27, SCHOOL_CALENDAR_2026_27 } from '../../src/domain/schoolCalendar';
import type { ControlState } from '../../src/features/admin/useControlSources';
import { TeachingCenter } from '../../src/features/admin/TeachingCenter';
import { PersonCard } from '../../src/features/admin/center/PersonCard';
import { StatisticsCenter } from '../../src/features/admin/center/StatisticsCenter';
import { TodayBoard } from '../../src/features/admin/center/TodayBoard';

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
  workRules: { staffStartTime: '08:00', staffEndTime: '16:00' },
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
      if (section === 'staff') {
        expect(html).toContain('Prateće osoblje');
        expect(html).toContain('Kopiraj adrese (2)');
      }
      if (section === 'preschool') expect(html).toContain('predškolske grupe');
      if (section === 'timetable') expect(html).toContain('Povezivanje nastavnika');
    });
  }
});

describe('S05 admin screens render', () => {
  const emp = {
    uid: 'e1',
    email: 'ivo@idss.ba',
    fullName: 'ivo',
    personCategory: 'ADMINISTRATIVNO_OSOBLJE',
    role: 'employee',
    recordingRegimeId: 'r1',
    department: '',
    active: true,
    isSynthetic: false,
  } as never;
  it('Danas board', () => {
    const html = renderToString(
      <TodayBoard currentUser={admin} employees={[emp]} regimes={[]} qrEvents={[]} dailyRecords={[]} control={control} readOnly={false} onRefresh={async () => undefined} />,
    );
    expect(html).toContain('Radno vrijeme ostalih');
    expect(html).toContain('Ivo Prateći');
  });
  it('Statistika', () => {
    const html = renderToString(<StatisticsCenter employees={[emp]} regimes={[]} correctionRequests={[]} control={control} />);
    expect(html).toContain('Puna arhiva');
  });
  it('Kartica osobe: powers for admin, none for management', () => {
    const props = {
      employee: emp,
      currentUser: admin,
      regimes: [],
      control,
      qrEvents: [],
      dailyRecords: [],
      rejectedAttempts: [],
      correctionRequests: [],
      monthlyDeliveries: [],
      onResolveRequest: async () => undefined,
      onClose: () => undefined,
      onChanged: async () => undefined,
    };
    const html = renderToString(<PersonCard {...props} readOnly={false} />);
    expect(html).toContain('Ivo Prateći');
    expect(html).toContain('Blokiraj');
    expect(html).toContain('Obriši profil');
    expect(renderToString(<PersonCard {...props} readOnly />)).not.toContain('Blokiraj');
  });
});
