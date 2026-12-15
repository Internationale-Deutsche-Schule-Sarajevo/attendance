/**
 * Write paths per role: the allowed path is proven to succeed first, then each single
 * deviation from it is proven to fail (E-20: refusals included, not only the happy path).
 */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import {
  auditCorrection,
  correctionRequest,
  DATE_KEY,
  dailyRecord,
  employee,
  MONTH_KEY,
  monthlyDelivery,
  now,
  qrEvent,
  regime,
  rejectedAttempt,
} from './fixtures';

useRulesEnvironment();

const PAST = Timestamp.fromDate(new Date('2026-12-14T08:00:00Z'));
const REC = `daily_records/empA_${DATE_KEY}`;

describe('employees — self-registration (DL-009 first-admin path)', () => {
  const self = () => doc(db('newcomer'), 'employees/new1');

  it('a verified @idss.ba newcomer registers as employee', async () => {
    await assertSucceeds(setDoc(self(), employee('new1', 'novi@idss.ba')));
  });
  it('refused: another uid, another e-mail, inactive, synthetic, old timestamp', async () => {
    await assertFails(setDoc(doc(db('newcomer'), 'employees/x9'), employee('x9', 'novi@idss.ba')));
    await assertFails(setDoc(self(), employee('new1', 'drugi@idss.ba')));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { active: false })));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { isSynthetic: true })));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { createdAt: PAST })));
  });
  it('refused for outsider, look-alike domain, unverified and anonymous', async () => {
    await assertFails(setDoc(doc(db('outsider'), 'employees/out1'), employee('out1', 'user@example.com')));
    await assertFails(
      setDoc(doc(db('lookalike'), 'employees/look1'), employee('look1', 'napadac@idss.ba.example.com')),
    );
    await assertFails(setDoc(doc(db('unverified'), 'employees/unver1'), employee('unver1', 'neverificiran@idss.ba')));
    await assertFails(setDoc(doc(db('anonymous'), 'employees/anon'), employee('anon', 'anon@idss.ba')));
  });
});

describe('employees — updates', () => {
  it('employee changes own fullName only', async () => {
    await assertSucceeds(updateDoc(doc(db('employeeA'), 'employees/empA'), { fullName: 'Ana Anić', updatedAt: now() }));
  });
  it('employee cannot change own role, active, regime or department', async () => {
    const me = doc(db('employeeA'), 'employees/empA');
    await assertFails(updateDoc(me, { role: 'admin', updatedAt: now() }));
    await assertFails(updateDoc(me, { active: false, updatedAt: now() }));
    await assertFails(updateDoc(me, { recordingRegimeId: 'FLEKS', updatedAt: now() }));
    await assertFails(updateDoc(me, { department: 'Uprava', updatedAt: now() }));
  });
  it('employee cannot edit another employee; deactivated cannot edit self', async () => {
    await assertFails(updateDoc(doc(db('employeeA'), 'employees/empB'), { fullName: 'Boris X', updatedAt: now() }));
    await assertFails(
      updateDoc(doc(db('inactiveEmployee'), 'employees/inactive1'), { fullName: 'Bivši X', updatedAt: now() }),
    );
  });
  it('admin changes role and deactivates; then the deactivated employee loses access', async () => {
    const adminView = doc(db('admin'), 'employees/empA');
    await assertSucceeds(updateDoc(adminView, { role: 'management', updatedAt: now() }));
    await assertSucceeds(updateDoc(adminView, { active: false, updatedAt: now() }));
    await seed(REC, dailyRecord('empA', {}, SEEDED_AT));
    await assertFails(getDoc(doc(db('employeeA'), REC)));
  });
  it('G5: admin cannot change own role or deactivate self, but can edit own name', async () => {
    const own = doc(db('admin'), 'employees/admin1');
    await assertFails(updateDoc(own, { role: 'management', updatedAt: now() }));
    await assertFails(updateDoc(own, { active: false, updatedAt: now() }));
    await assertSucceeds(updateDoc(own, { personCategory: 'UPRAVA', fullName: 'Direktor', updatedAt: now() }));
  });
  it('admin cannot rewrite uid or createdAt', async () => {
    const adminView = doc(db('admin'), 'employees/empA');
    await assertFails(updateDoc(adminView, { uid: 'empZ', updatedAt: now() }));
    await assertFails(updateDoc(adminView, { createdAt: PAST, updatedAt: now() }));
  });
  it('management and a deactivated admin cannot edit or create employees', async () => {
    for (const who of ['management', 'inactiveAdmin'] as const) {
      await assertFails(updateDoc(doc(db(who), 'employees/empA'), { fullName: 'Ana X', updatedAt: now() }));
      await assertFails(setDoc(doc(db(who), 'employees/z1'), employee('z1', 'z@idss.ba', { role: 'admin' })));
    }
  });
  it('admin creates another employee with any role', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'employees/z1'), employee('z1', 'z@idss.ba', { role: 'management' })));
  });
});

describe('recording_regimes', () => {
  it('admin creates and updates; mismatched ID refused', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'recording_regimes/R1'), regime('R1')));
    await assertSucceeds(updateDoc(doc(db('admin'), 'recording_regimes/R1'), { name: 'Novi naziv', updatedAt: now() }));
    await assertFails(setDoc(doc(db('admin'), 'recording_regimes/R2'), regime('R3')));
  });
  it('employee, management and deactivated admin cannot write', async () => {
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), 'recording_regimes/R9'), regime('R9')));
    }
  });
});

describe('qr_events — Phase A client write path (S02 moves it to the server)', () => {
  it('employee records own QR_KOD event', async () => {
    await assertSucceeds(setDoc(doc(db('employeeA'), 'qr_events/ev-1'), qrEvent('ev-1', 'empA')));
  });
  it('refused: for B, alternative entry, rejected result, mismatched ID, deactivated', async () => {
    await assertFails(setDoc(doc(db('employeeA'), 'qr_events/ev-2'), qrEvent('ev-2', 'empB')));
    await assertFails(
      setDoc(doc(db('employeeA'), 'qr_events/ev-3'), qrEvent('ev-3', 'empA', { eventSource: 'ALTERNATIVNI_UNOS' })),
    );
    await assertFails(
      setDoc(doc(db('employeeA'), 'qr_events/ev-4'), qrEvent('ev-4', 'empA', { validationResult: 'ODBIJENO' })),
    );
    await assertFails(setDoc(doc(db('employeeA'), 'qr_events/ev-5'), qrEvent('ev-6', 'empA')));
    await assertFails(setDoc(doc(db('inactiveEmployee'), 'qr_events/ev-7'), qrEvent('ev-7', 'inactive1')));
  });
  it('management records own attendance like any employee, but not for others', async () => {
    await assertSucceeds(setDoc(doc(db('management'), 'qr_events/ev-8'), qrEvent('ev-8', 'mgmt1')));
    await assertFails(setDoc(doc(db('management'), 'qr_events/ev-10'), qrEvent('ev-10', 'empA')));
  });
  it('admin records an alternative entry for an employee', async () => {
    await assertSucceeds(
      setDoc(doc(db('admin'), 'qr_events/ev-9'), qrEvent('ev-9', 'empA', { eventSource: 'ALTERNATIVNI_UNOS' })),
    );
  });
});

describe('qr_rejected_attempts', () => {
  it('employee logs own rejected attempt; not for B; never updated', async () => {
    await assertSucceeds(setDoc(doc(db('employeeA'), 'qr_rejected_attempts/a1'), rejectedAttempt('a1', 'empA')));
    await assertFails(setDoc(doc(db('employeeA'), 'qr_rejected_attempts/a2'), rejectedAttempt('a2', 'empB')));
    await assertFails(
      setDoc(doc(db('employeeA'), 'qr_rejected_attempts/a3'), rejectedAttempt('a3', 'empA', { attemptedAt: PAST })),
    );
    await assertFails(updateDoc(doc(db('admin'), 'qr_rejected_attempts/a1'), { reasonCode: 'DUPLI_SKEN' }));
  });
});

describe('daily_records', () => {
  it('employee creates own unverified record', async () => {
    await assertSucceeds(setDoc(doc(db('employeeA'), REC), dailyRecord('empA')));
  });
  it('employee cannot create a verified record, or one entered by someone else', async () => {
    await assertFails(setDoc(doc(db('employeeA'), REC), dailyRecord('empA', { verificationStatus: 'VERIFICIRANO' })));
    await assertFails(setDoc(doc(db('employeeA'), REC), dailyRecord('empA', { enteredBy: 'admin1' })));
    await assertFails(setDoc(doc(db('employeeA'), `daily_records/empB_${DATE_KEY}`), dailyRecord('empB')));
  });
  it('employee cannot touch verification, notes, categories, identity fields', async () => {
    await seed(REC, dailyRecord('empA', {}, SEEDED_AT));
    const mine = doc(db('employeeA'), REC);
    await assertFails(updateDoc(mine, { verificationStatus: 'VERIFICIRANO', updatedAt: now() }));
    await assertFails(updateDoc(mine, { notes: 'x', updatedAt: now() }));
    await assertFails(updateDoc(mine, { categoryStates: { GODISNJI: 'UNESENO_VERIFICIRANO' }, updatedAt: now() }));
    await assertFails(updateDoc(mine, { dateKey: '2026-12-16', updatedAt: now() }));
    await assertFails(updateDoc(mine, { entryTimestamp: PAST, updatedAt: now() }));
  });
  it('admin verifies; management cannot', async () => {
    await seed(REC, dailyRecord('empA', {}, SEEDED_AT));
    await assertSucceeds(updateDoc(doc(db('admin'), REC), { verificationStatus: 'VERIFICIRANO', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('management'), REC), { notes: 'x', updatedAt: now() }));
  });
});

describe('correction_requests', () => {
  it('employee files own request; status, note, target and timestamps are locked', async () => {
    const r = (id: string) => doc(db('employeeA'), `correction_requests/${id}`);
    await assertSucceeds(setDoc(r('q1'), correctionRequest('q1', 'empA')));
    await assertFails(setDoc(r('q2'), correctionRequest('q2', 'empA', { status: 'ODOBREN' })));
    await assertFails(setDoc(r('q3'), correctionRequest('q3', 'empA', { adminNote: 'samoodobreno' })));
    await assertFails(setDoc(r('q4'), correctionRequest('q4', 'empA', { dailyRecordId: `empB_${DATE_KEY}` })));
    await assertFails(setDoc(r('q5'), correctionRequest('q5', 'empA', { createdAt: PAST })));
    await assertFails(updateDoc(r('q1'), { description: 'Promijenjen opis zahtjeva', updatedAt: now() }));
  });
  it('admin resolves status and note only', async () => {
    await seed('correction_requests/q1', correctionRequest('q1', 'empA', {}, SEEDED_AT));
    const adminView = doc(db('admin'), 'correction_requests/q1');
    await assertSucceeds(
      updateDoc(adminView, { status: 'ODOBREN', adminNote: 'Ispravljeno.', resolvedBy: 'admin1', updatedAt: now() }),
    );
    await assertFails(updateDoc(adminView, { description: 'Admin mijenja opis', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('management'), 'correction_requests/q1'), { status: 'ODBIJEN', updatedAt: now() }));
  });
});

describe('audit_corrections', () => {
  it('only an active admin writes, and only under own name', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), 'audit_corrections/c1'), auditCorrection('c1', 'admin1')));
    await assertFails(setDoc(doc(db('admin'), 'audit_corrections/c2'), auditCorrection('c2', 'mgmt1')));
    await assertFails(setDoc(doc(db('admin'), 'audit_corrections/c3'), auditCorrection('c3', 'admin1', { serverTimestamp: PAST })));
    for (const who of ['employeeA', 'management', 'inactiveAdmin'] as const) {
      await assertFails(setDoc(doc(db(who), 'audit_corrections/c4'), auditCorrection('c4', USERS_UID[who])));
    }
  });
});

describe('monthly_deliveries', () => {
  const D = `monthly_deliveries/empA_${MONTH_KEY}`;
  it('admin records a delivery; employee cannot create one', async () => {
    await assertSucceeds(setDoc(doc(db('admin'), D), monthlyDelivery('empA')));
    await assertFails(setDoc(doc(db('employeeA'), `monthly_deliveries/empA_2027-01`), monthlyDelivery('empA', { deliveryId: 'empA_2027-01', monthKey: '2027-01' })));
  });
  it('employee confirms own signature only; nothing else', async () => {
    await seed(D, monthlyDelivery('empA', {}, SEEDED_AT));
    const mine = doc(db('employeeA'), D);
    await assertFails(updateDoc(mine, { signatureStatus: 'ODBIJEN_POTPIS', updatedAt: now() }));
    await assertFails(updateDoc(mine, { deliveryMethod: 'NIJE_URUCENO', signatureStatus: 'POTVDJENO_POTPISOM', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('employeeB'), D), { signatureStatus: 'POTVDJENO_POTPISOM', updatedAt: now() }));
    await assertSucceeds(updateDoc(mine, { signatureStatus: 'POTVDJENO_POTPISOM', updatedAt: now() }));
  });
});

const USERS_UID = { employeeA: 'empA', management: 'mgmt1', inactiveAdmin: 'inactiveAdmin' } as const;
