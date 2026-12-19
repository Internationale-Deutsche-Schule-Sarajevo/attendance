import { describe, expect, it } from 'vitest';
import {
  anomalyPushSummary,
  detectDayAnomalies,
  isWorkingDay,
  planMonthLock,
  type DayCheckInput,
} from '../../src/domain/anomalies';
import type { DailyRecord } from '../../src/types';

const DAY = '2026-12-16'; // Wednesday
const rec = (uid: string, over: Partial<DailyRecord> = {}): DailyRecord => ({
  recordId: `${uid}_${over.dateKey ?? DAY}`,
  employeeId: uid,
  employeeName: uid,
  personCategory: 'ADMINISTRATIVNO_OSOBLJE',
  dateKey: DAY,
  regimeId: 'reg-redovno-08h',
  workStart: '07:30',
  workEnd: '15:30',
  totalWorkingMinutes: 480,
  hasRecordedTotalTime: true,
  interruptionSummary: '',
  interruptionMinutes: 0,
  fieldWorkSummary: '',
  fieldWorkMinutes: 0,
  standbySummary: '',
  standbyMinutes: 0,
  absenceSummary: '',
  categoryStates: {},
  completenessStatus: 'KOMPLETNO',
  completenessFlags: [],
  verificationStatus: 'NIJE_VERIFICIRANO',
  notes: '',
  evidenceRef: '',
  enteredBy: 'qr',
  enteredByName: 'QR server',
  ...over,
});
const emp = (uid: string, over: Partial<DayCheckInput['employees'][number]> = {}) => ({
  uid,
  fullName: `Ime ${uid}`,
  active: true,
  requiresQr: true,
  ...over,
});
const ev = (uid: string, eventType: 'DOLAZAK' | 'IZLAZAK' | 'POVRATAK', utc: string) => ({
  employeeId: uid,
  eventType,
  serverTimestampIso: `${DAY}T${utc}:00.000Z`,
});
const base = (over: Partial<DayCheckInput>): DayCheckInput => ({
  dateKey: DAY,
  employees: [],
  events: [],
  rejected: [],
  records: [],
  dayOver: true,
  ...over,
});
const codes = (input: DayCheckInput) => detectDayAnomalies(input).map((a) => `${a.code}:${a.employeeId}`).sort();

describe('the five daily checks (DL-020)', () => {
  it('a normal day produces nothing', () => {
    expect(
      codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '06:30'), ev('a', 'IZLAZAK', '14:30')], records: [rec('a')] })),
    ).toEqual([]);
  });
  it('1. arrival without departure — only once the day is over', () => {
    const input = base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '06:30')], records: [rec('a', { hasRecordedTotalTime: false })] });
    expect(codes(input)).toEqual(['DOLAZAK_BEZ_IZLASKA:a']);
    expect(codes({ ...input, dayOver: false })).toEqual([]);
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '06:30'), ev('a', 'IZLAZAK', '10:00'), ev('a', 'POVRATAK', '10:30')] }))).toEqual(['DOLAZAK_BEZ_IZLASKA:a']);
  });
  it('2. working day over 12 h', () => {
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '05:30'), ev('a', 'IZLAZAK', '18:00')], records: [rec('a', { totalWorkingMinutes: 12 * 60 + 30 })] }))).toEqual(['DAN_DUZI_OD_12H:a']);
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '05:30'), ev('a', 'IZLAZAK', '17:30')], records: [rec('a', { totalWorkingMinutes: 12 * 60 })] }))).toEqual([]);
  });
  it('3. three or more rejected scans', () => {
    const r = (n: number) => Array.from({ length: n }, () => ({ employeeId: 'a' }));
    expect(codes(base({ employees: [emp('a', { requiresQr: false })], rejected: r(2) }))).toEqual([]);
    expect(codes(base({ employees: [emp('a', { requiresQr: false })], rejected: r(3) }))).toEqual(['VISE_ODBIJENIH_SKENOVA:a']);
  });
  it('4. scan outside 06:00–22:00 Sarajevo time (UTC+1 in December)', () => {
    // 04:59Z = 05:59 local → outside; 05:00Z = 06:00 local → inside; 21:00Z = 22:00 local → outside
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '04:59'), ev('a', 'IZLAZAK', '12:00')], records: [rec('a')] }))).toEqual(['SKEN_IZVAN_VREMENA:a']);
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '05:00'), ev('a', 'IZLAZAK', '20:59')], records: [rec('a')] }))).toEqual([]);
    expect(codes(base({ employees: [emp('a')], events: [ev('a', 'DOLAZAK', '07:00'), ev('a', 'IZLAZAK', '21:00')], records: [rec('a')] }))).toEqual(['SKEN_IZVAN_VREMENA:a']);
  });
  it('5. working day with no scan and no entered absence', () => {
    const employees = [emp('a'), emp('b'), emp('c'), emp('gone', { active: false }), emp('teacher', { requiresQr: false })];
    const records = [
      rec('b', { hasRecordedTotalTime: false, categoryStates: { GODISNJI_ODMOR: { status: 'UNESENO_VERIFICIRANO', minutes: 480, note: '', evidenceRef: '' } } }),
      rec('c', { hasRecordedTotalTime: false, categoryStates: { GODISNJI_ODMOR: { status: 'NIJE_UNESENO', minutes: null, note: '', evidenceRef: '' } } }),
    ];
    expect(codes(base({ employees, records }))).toEqual(['RADNI_DAN_BEZ_EVIDENCIJE:a', 'RADNI_DAN_BEZ_EVIDENCIJE:c']);
    expect(codes(base({ dateKey: '2026-12-19', employees, records: [] }))).toEqual([]); // Saturday
    expect(codes(base({ employees, records, nonWorkingDays: new Set([DAY]) }))).toEqual([]);
    expect(isWorkingDay('2026-12-21')).toBe(true);
  });
});

describe('push text', () => {
  it('counts only, no names; nothing to send when all is well', () => {
    const anomalies = detectDayAnomalies(base({ employees: [emp('a'), emp('b')] }));
    const s = anomalyPushSummary(anomalies);
    expect(s?.title).toBe('Attendance: 2 stavki traži pažnju');
    expect(s?.body).toBe('Radni dan bez skeniranja i bez upisanog odsustva: 2');
    expect(s?.body).not.toContain('Ime');
    expect(anomalyPushSummary([])).toBeNull();
  });
});

describe('Zaključaj mjesec (DL-019)', () => {
  it('locks complete past days without problems; leaves the rest open with reasons', () => {
    const records = [
      rec('a', { dateKey: '2026-12-01' }),
      rec('a', { dateKey: '2026-12-02', completenessStatus: 'NEPOTPUNO' }),
      rec('a', { dateKey: '2026-12-03', verificationStatus: 'VERIFICIRANO' }),
      rec('a', { dateKey: '2026-12-04' }),
      rec('a', { dateKey: '2026-12-16' }),
      rec('a', { dateKey: '2026-11-30' }),
    ];
    const anomalies = [{ code: 'DAN_DUZI_OD_12H' as const, employeeId: 'a', employeeName: 'a', dateKey: '2026-12-04', detail: '' }];
    const plan = planMonthLock(records, '2026-12', '2026-12-16', anomalies);
    expect(plan.lock.map((r) => r.dateKey)).toEqual(['2026-12-01']);
    expect(Object.fromEntries(plan.skipped.map((s) => [s.record.dateKey, s.reasons]))).toEqual({
      '2026-12-02': ['Zapis nije kompletan'],
      '2026-12-04': ['Radni dan duži od 12 sati'],
      '2026-12-16': ['Dan još nije završen'],
    });
  });
});

describe('DL-019: a QR-recorded day needs no verification click', async () => {
  const { evaluateDailyCompleteness, normalizeDailyRecord, createInitialCategoryStates } = await import('../../src/domain/attendanceLogic');
  it('a closed, valid day is complete without the old "waiting for verification" message', () => {
    const ev = (eventType: 'DOLAZAK' | 'IZLAZAK', iso: string) =>
      ({ eventId: iso, employeeId: 'e', dateKey: '2026-12-15', eventType, serverTimestampIso: iso }) as never;
    const r = evaluateDailyCompleteness({
      events: [ev('DOLAZAK', '2026-12-15T07:00:00.000Z'), ev('IZLAZAK', '2026-12-15T15:00:00.000Z')],
      workStart: '08:00', workEnd: '16:00', totalWorkingMinutes: 480, hasRecordedTotalTime: true,
      interruptionMinutes: 0, fieldWorkMinutes: 0, standbyMinutes: 0,
      categoryStates: createInitialCategoryStates(), verificationStatus: 'NIJE_VERIFICIRANO',
    });
    expect(r.flags.join(' ')).not.toContain('čeka administrativnu verifikaciju');
    expect(r.status).not.toBe('U_OBRADI');
  });
  it('old stored records are read without the old message and as complete', () => {
    const old = { completenessStatus: 'U_OBRADI', completenessFlags: ['Zapis čeka administrativnu verifikaciju.'] } as never;
    expect(normalizeDailyRecord(old)).toMatchObject({ completenessStatus: 'KOMPLETNO', completenessFlags: [] });
    const bad = { completenessStatus: 'NEPOTPUNO', completenessFlags: ['Nedostaje izlazak.', 'Zapis čeka administrativnu verifikaciju.'] } as never;
    expect(normalizeDailyRecord(bad)).toMatchObject({ completenessStatus: 'NEPOTPUNO', completenessFlags: ['Nedostaje izlazak.'] });
  });
});
