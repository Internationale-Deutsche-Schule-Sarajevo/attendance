/** Sprint 03: calendar of non-working days, push tokens, and the month lock write path. */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import { auditCorrection, DATE_KEY, dailyRecord, now } from './fixtures';

useRulesEnvironment();

const cal = (by: string, days: string[] = ['2026-12-31']) => ({ nonWorkingDays: days, updatedAt: now(), updatedBy: by });
const token = (id: string, uid: string, over: Record<string, unknown> = {}) => ({
  tokenId: id,
  uid,
  token: 'fcm-token-'.padEnd(64, 'x'),
  deviceRef: 'Android/Chrome',
  createdAt: now(),
  ...over,
});

describe('settings/calendar', () => {
  it('active admin writes; employee, management and deactivated admin cannot', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/calendar'), cal('admin1')));
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), 'settings/calendar'), cal('x')));
    }
  });
  it('shape is enforced: own uid, server time, list, no extra fields', async () => {
    await assertFails(setDoc(doc(db('admin'), 'settings/calendar'), cal('someoneElse')));
    await assertFails(setDoc(doc(db('admin'), 'settings/calendar'), { ...cal('admin1'), nonWorkingDays: '2026-12-31' }));
    await assertFails(setDoc(doc(db('admin'), 'settings/calendar'), { ...cal('admin1'), extra: true }));
    await assertFails(setDoc(doc(db('admin'), 'settings/calendar'), { ...cal('admin1'), nonWorkingDays: Array.from({ length: 401 }, () => '2026-12-31') }));
  });
  it('every active account reads it; outsiders and deactivated do not', async () => {
    await seed('settings/calendar', { nonWorkingDays: [], updatedAt: SEEDED_AT, updatedBy: 'admin1' });
    await assertSucceeds(getDoc(doc(db('employeeA'), 'settings/calendar')));
    for (const who of ['outsider', 'inactiveEmployee', 'anonymous'] as const) {
      await assertFails(getDoc(doc(db(who), 'settings/calendar')));
    }
  });
});

describe('push_tokens', () => {
  it('an active admin registers own device; reads and deletes only own', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'push_tokens/t1'), token('t1', 'admin1')));
    await assertSucceeds(getDoc(doc(db('admin'), 'push_tokens/t1')));
    await assertFails(getDoc(doc(db('employeeA'), 'push_tokens/t1')));
    await assertFails(deleteDoc(doc(db('employeeA'), 'push_tokens/t1')));
    await assertSucceeds(deleteDoc(doc(db('admin'), 'push_tokens/t1')));
  });
  it('employees, management and deactivated admins cannot register; no token for someone else', async () => {
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), 'push_tokens/t2'), token('t2', 'x')));
    }
    await assertFails(setDoc(doc(db('admin'), 'push_tokens/t3'), token('t3', 'empA')));
    await assertFails(setDoc(doc(db('admin'), 'push_tokens/t4'), token('t4', 'admin1', { token: 'short' })));
    await assertFails(setDoc(doc(db('admin'), 'push_tokens/t5'), token('t6', 'admin1')));
  });
});

describe('Zaključaj mjesec write path', () => {
  const REC = `daily_records/empA_${DATE_KEY}`;
  it('admin sets VERIFICIRANO with an audit entry; management and employee cannot', async () => {
    await seed(REC, dailyRecord('empA', {}, SEEDED_AT));
    const adminDb = db('admin');
    const b = writeBatch(adminDb);
    b.update(doc(adminDb, REC), { verificationStatus: 'VERIFICIRANO', lastAuditId: 'lock-1', updatedAt: now() });
    b.set(doc(adminDb, 'audit_corrections/lock-1'), auditCorrection('lock-1', 'admin1', { fieldChanged: 'verificationStatus', reason: 'Zaključavanje mjeseca 2026-12' }));
    await assertSucceeds(b.commit());
    await seed(`daily_records/empB_${DATE_KEY}`, dailyRecord('empB', {}, SEEDED_AT));
    await assertFails(updateDoc(doc(db('management'), `daily_records/empB_${DATE_KEY}`), { verificationStatus: 'VERIFICIRANO', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('employeeB'), `daily_records/empB_${DATE_KEY}`), { verificationStatus: 'VERIFICIRANO', updatedAt: now() }));
  });
});

describe('audit F-14: the wall screen account', () => {
  it('cannot file correction requests or register push devices; staff still can', async () => {
    await seed('employees/empA', { ...(await import('./fixtures')).employee('empA', 'ana@idss.ba', { role: 'kiosk' }, SEEDED_AT) });
    const { correctionRequest } = await import('./fixtures');
    await assertFails(setDoc(doc(db('employeeA'), 'correction_requests/k1'), correctionRequest('k1', 'empA')));
    await assertFails(setDoc(doc(db('employeeA'), 'push_tokens/k1'), token('k1', 'empA')));
    const ok = (await import('./fixtures')).recentRequest('empB');
    await assertSucceeds(setDoc(doc(db('employeeB'), `correction_requests/${ok.id}`), ok.data));
  });
});
