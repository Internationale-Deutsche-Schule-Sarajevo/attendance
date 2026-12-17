/** Sprint 05 (DL-024): person actions, sessions, work hours, automatic monthly delivery. */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { addDoc, collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import { employee, monthlyDelivery, now } from './fixtures';

useRulesEnvironment();

describe('admin_actions', () => {
  it('admin and management read the log; nobody writes it from a browser', async () => {
    await seed('admin_actions/act-1', { actionId: 'act-1', action: 'block', targetUid: 'empA', byUid: 'admin1', at: SEEDED_AT });
    await assertSucceeds(getDoc(doc(db('admin'), 'admin_actions/act-1')));
    await assertSucceeds(getDocs(collection(db('management'), 'admin_actions')));
    await assertFails(getDoc(doc(db('employeeA'), 'admin_actions/act-1')));
    await assertFails(setDoc(doc(db('admin'), 'admin_actions/act-2'), { actionId: 'act-2' }));
    await assertFails(addDoc(collection(db('admin'), 'admin_actions'), { actionId: 'x' }));
  });
});

describe('employees: archive and sign-out fields', () => {
  it('admin cannot set archived or sessionsValidAfter from a browser (Worker only, logged)', async () => {
    const base = employee('empA', 'ana@idss.ba', {}, SEEDED_AT);
    await assertFails(updateDoc(doc(db('admin'), 'employees/empA'), { archived: true, updatedAt: now() }));
    await assertFails(updateDoc(doc(db('admin'), 'employees/empA'), { sessionsValidAfter: now(), updatedAt: now() }));
    await assertSucceeds(updateDoc(doc(db('admin'), 'employees/empA'), { department: 'Uprava', updatedAt: now() }));
    void base;
  });
  it('a session older than "sign out all devices" is refused', async () => {
    await seed('employees/empA', employee('empA', 'ana@idss.ba', { sessionsValidAfter: SEEDED_AT }, SEEDED_AT));
    // The test token carries no newer auth_time → treated as a revoked session.
    await assertFails(getDocs(collection(db('employeeA'), 'qr_events')));
    await assertFails(updateDoc(doc(db('employeeA'), 'employees/empA'), { fullName: 'Ana Nova', updatedAt: now() }));
  });
  it('wall screen role (S06) passes the shape check; unknown roles do not', async () => {
    await assertSucceeds(updateDoc(doc(db('admin'), 'employees/empA'), { role: 'kiosk', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('admin'), 'employees/empA'), { role: 'owner', updatedAt: now() }));
  });

  it('archived profile with valid types is accepted by the shape check', async () => {
    await seed('employees/empB', employee('empB', 'boris@idss.ba', { archived: true, active: false, sessionsValidAfter: SEEDED_AT }, SEEDED_AT));
    await assertSucceeds(getDoc(doc(db('admin'), 'employees/empB')));
  });
});

describe('settings/work_rules', () => {
  it('admin saves start and end; others cannot; times must be HH:mm', async () => {
    const ok = { staffStartTime: '08:00', staffEndTime: '16:00', updatedAt: now(), updatedBy: 'admin1' };
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/work_rules'), ok));
    await assertFails(setDoc(doc(db('management'), 'settings/work_rules'), ok));
    await assertFails(setDoc(doc(db('employeeA'), 'settings/work_rules'), ok));
    await assertFails(setDoc(doc(db('admin'), 'settings/work_rules'), { ...ok, staffEndTime: '16h' }));
    await assertFails(setDoc(doc(db('admin'), 'settings/work_rules'), { staffStartTime: '08:00', updatedAt: now(), updatedBy: 'admin1' }));
    await assertSucceeds(getDoc(doc(db('management'), 'settings/work_rules')));
    await assertFails(getDoc(doc(db('employeeA'), 'settings/work_rules')));
  });
});

describe('push_tokens (S05)', () => {
  it('every active employee registers own device; not for someone else', async () => {
    const t = (uid: string) => ({ tokenId: 'dev-1', uid, token: 'x'.repeat(40), deviceRef: 'phone', createdAt: now() });
    await assertSucceeds(setDoc(doc(db('employeeA'), 'push_tokens/dev-1'), t('empA')));
    await assertFails(setDoc(doc(db('employeeA'), 'push_tokens/dev-2'), { ...t('empB'), tokenId: 'dev-2' }));
    await assertFails(setDoc(doc(db('inactiveEmployee'), 'push_tokens/dev-3'), { ...t('inactive1'), tokenId: 'dev-3' }));
  });
});

describe('monthly_deliveries: automatic delivery fields', () => {
  const id = 'monthly_deliveries/empA_2026-12';
  const auto = { autoDelivered: true, revision: 2, deliveredAtIso: '2027-01-04T06:00:00.000Z', reminderSentAt: '', recordedBy: 'system', deliveryMethod: 'OVLASTENI_ELEKTRONSKI' };
  it('employee confirms an automatic delivery, with confirmation time', async () => {
    await seed(id, monthlyDelivery('empA', auto, SEEDED_AT));
    await assertSucceeds(updateDoc(doc(db('employeeA'), id), { signatureStatus: 'POTVDJENO_POTPISOM', confirmedAt: now(), updatedAt: now() }));
  });
  it('employee cannot touch revision; admin can still edit; bad types refused', async () => {
    await seed(id, monthlyDelivery('empA', auto, SEEDED_AT));
    await assertFails(updateDoc(doc(db('employeeA'), id), { revision: 1, updatedAt: now() }));
    await assertSucceeds(updateDoc(doc(db('admin'), id), { deliveryEvidence: 'Lično uručeno', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('admin'), id), { revision: 'dva', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('admin'), id), { autoDelivered: 'da', updatedAt: now() }));
  });
});
