/** Sprint 04 (DL-022): timetable versions, teacher links, school calendar. */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import { now } from './fixtures';

useRulesEnvironment();

const version = (by: string, over: Record<string, unknown> = {}) => ({
  versionId: 'tt-2026-12-16-abc',
  sourceUrl: 'https://example.github.io/time-table-html/',
  validFrom: '2026-12-16',
  importedAt: now(),
  importedBy: by,
  periods: [{ index: 1, start: '08:00', end: '08:45' }],
  teachers: [{ name: 'Ana Testić', hours: 1, week: { Mo: ['Mathematik 5'], Di: [], Mi: [], Do: [], Fr: [] } }],
  ...over,
});
const links = (by: string, over: Record<string, unknown> = {}) => ({ links: [{ name: 'Ana Testić', email: 'ana@idss.ba', manual: true }], updatedAt: now(), updatedBy: by, ...over });
const calendar = (by: string, over: Record<string, unknown> = {}) => ({
  schoolYear: '2026/27',
  teachingStart: '2026-09-01',
  teachingEnd: '2027-06-21',
  entries: [{ id: 'x', from: '2026-12-21', to: '2027-01-08', type: 'RASPUST', label: 'Zimski raspust', offFor: 'NASTAVNICI', noLessons: true }],
  updatedAt: now(),
  updatedBy: by,
  ...over,
});
const V = 'timetables/tt-2026-12-16-abc';

describe('timetables', () => {
  it('only an active admin saves a version; it can never be changed or deleted', async () => {
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), V), version('x')));
    }
    await assertSucceeds(setDoc(doc(db('admin'), V), version('admin1')));
    await assertFails(updateDoc(doc(db('admin'), V), { validFrom: '2026-01-01' }));
    await assertFails(deleteDoc(doc(db('admin'), V)));
  });
  it('shape: own uid, server time, id matches, https source, no extra fields', async () => {
    await assertFails(setDoc(doc(db('admin'), V), version('someoneElse')));
    await assertFails(setDoc(doc(db('admin'), V), version('admin1', { versionId: 'other' })));
    await assertFails(setDoc(doc(db('admin'), V), version('admin1', { sourceUrl: 'http://x.y/z' })));
    await assertFails(setDoc(doc(db('admin'), V), version('admin1', { validFrom: '16.12.2026' })));
    await assertFails(setDoc(doc(db('admin'), V), version('admin1', { extra: 1 })));
    await assertFails(setDoc(doc(db('admin'), V), version('admin1', { teachers: [] })));
  });
  it('admin and management read; employees and outsiders do not', async () => {
    await seed(V, { ...version('admin1'), importedAt: SEEDED_AT });
    await assertSucceeds(getDoc(doc(db('admin'), V)));
    await assertSucceeds(getDoc(doc(db('management'), V)));
    for (const who of ['employeeA', 'outsider', 'anonymous'] as const) await assertFails(getDoc(doc(db(who), V)));
  });
});

describe('settings/teacher_links and settings/school_calendar', () => {
  it('admin writes, others cannot; shape enforced', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/teacher_links'), links('admin1')));
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/school_calendar'), calendar('admin1')));
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), 'settings/teacher_links'), links('x')));
      await assertFails(setDoc(doc(db(who), 'settings/school_calendar'), calendar('x')));
    }
    await assertFails(setDoc(doc(db('admin'), 'settings/teacher_links'), links('someoneElse')));
    await assertFails(setDoc(doc(db('admin'), 'settings/teacher_links'), links('admin1', { links: 'x' })));
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/teacher_links'), links('admin1', { staff: [{ fullName: 'A B', email: 'a.b@idss.ba', group: 'PRATECE' }] })));
    await assertFails(setDoc(doc(db('admin'), 'settings/teacher_links'), links('admin1', { staff: 'A B' })));
    await assertFails(setDoc(doc(db('admin'), 'settings/school_calendar'), calendar('admin1', { teachingEnd: 'sutra' })));
    await assertFails(setDoc(doc(db('admin'), 'settings/school_calendar'), calendar('admin1', { extra: true })));
    await assertFails(deleteDoc(doc(db('admin'), 'settings/school_calendar')));
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/preschool_calendar'), calendar('admin1')));
    await assertFails(setDoc(doc(db('employeeA'), 'settings/preschool_calendar'), calendar('x')));
    await assertFails(setDoc(doc(db('admin'), 'settings/other_calendar'), calendar('admin1')));
  });
  it('admin and management read; employees do not', async () => {
    await seed('settings/teacher_links', { ...links('admin1'), updatedAt: SEEDED_AT });
    await seed('settings/school_calendar', { ...calendar('admin1'), updatedAt: SEEDED_AT });
    for (const p of ['settings/teacher_links', 'settings/school_calendar']) {
      await assertSucceeds(getDoc(doc(db('admin'), p)));
      await assertSucceeds(getDoc(doc(db('management'), p)));
      await assertFails(getDoc(doc(db('employeeA'), p)));
    }
  });
});
