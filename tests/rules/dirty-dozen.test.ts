/**
 * The "Dirty Dozen" attack scenarios from `docs/phase-a/security_spec.md` §2.
 * Every one must be refused (PERMISSION_DENIED). Each scenario sends a document that is
 * valid except for the attack, so the refusal proves the rule — not a broken fixture.
 */
import { assertFails } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import {
  auditCorrection,
  correctionRequest,
  DATE_KEY,
  dailyRecord,
  employee,
  now,
  qrEvent,
} from './fixtures';

useRulesEnvironment();

describe('Dirty Dozen — every attack is refused', () => {
  it('#1 non-@idss.ba account cannot read daily records', async () => {
    await seed(`daily_records/empA_${DATE_KEY}`, dailyRecord('empA', {}, SEEDED_AT));
    await assertFails(getDocs(collection(db('outsider'), 'daily_records')));
    await assertFails(getDoc(doc(db('outsider'), `daily_records/empA_${DATE_KEY}`)));
  });

  it('#2 unverified e-mail cannot create its profile', async () => {
    await assertFails(
      setDoc(doc(db('unverified'), 'employees/unver1'), employee('unver1', 'neverificiran@idss.ba')),
    );
  });

  it('#3 self-registration cannot claim role admin (or management)', async () => {
    await assertFails(
      setDoc(doc(db('newcomer'), 'employees/new1'), employee('new1', 'novi@idss.ba', { role: 'admin' })),
    );
    await assertFails(
      setDoc(doc(db('newcomer'), 'employees/new1'), employee('new1', 'novi@idss.ba', { role: 'management' })),
    );
  });

  it('#4 shadow field injection in a correction request is refused', async () => {
    await assertFails(
      setDoc(
        doc(db('employeeA'), 'correction_requests/req-1'),
        correctionRequest('req-1', 'empA', { isSuperUser: true }),
      ),
    );
  });

  it('#5 employee A cannot read or list employee B daily records', async () => {
    await seed(`daily_records/empB_${DATE_KEY}`, dailyRecord('empB', {}, SEEDED_AT));
    await assertFails(getDoc(doc(db('employeeA'), `daily_records/empB_${DATE_KEY}`)));
    await assertFails(
      getDocs(query(collection(db('employeeA'), 'daily_records'), where('employeeId', '==', 'empB'))),
    );
    await assertFails(getDocs(collection(db('employeeA'), 'daily_records')));
  });

  it('#6 nobody — admin included — can update or delete a QR event', async () => {
    await seed('qr_events/ev-1', qrEvent('ev-1', 'empA', {}, SEEDED_AT));
    for (const who of ['employeeA', 'admin'] as const) {
      await assertFails(updateDoc(doc(db(who), 'qr_events/ev-1'), { eventType: 'IZLAZAK' }));
      await assertFails(deleteDoc(doc(db(who), 'qr_events/ev-1')));
    }
  });

  it('#7 nobody — admin included — can update or delete an audit correction', async () => {
    await seed('audit_corrections/corr-1', auditCorrection('corr-1', 'admin1', {}, SEEDED_AT));
    for (const who of ['employeeA', 'admin'] as const) {
      await assertFails(updateDoc(doc(db(who), 'audit_corrections/corr-1'), { newValue: '23:59' }));
      await assertFails(deleteDoc(doc(db(who), 'audit_corrections/corr-1')));
    }
  });

  it('#8 a backdated serverTimestamp on a QR event is refused', async () => {
    const past = Timestamp.fromDate(new Date('2026-12-15T06:00:00Z'));
    await assertFails(
      setDoc(
        doc(db('employeeA'), 'qr_events/ev-2'),
        qrEvent('ev-2', 'empA', { serverTimestamp: past, createdAt: now() }),
      ),
    );
  });

  it('#9 employee A cannot file a correction request as employee B', async () => {
    await assertFails(
      setDoc(doc(db('employeeA'), 'correction_requests/req-2'), correctionRequest('req-2', 'empB')),
    );
  });

  it('#10 ID poisoning: path characters and over-long IDs are refused', async () => {
    await assertFails(
      setDoc(doc(db('employeeA'), 'daily_records', 'empA..admin'), dailyRecord('empA', { recordId: 'empA..admin' })),
    );
    const longId = `empA_${'x'.repeat(140)}`;
    await assertFails(
      setDoc(doc(db('employeeA'), 'daily_records', longId), dailyRecord('empA', { recordId: longId })),
    );
    // A record ID that is not `{employeeId}_{dateKey}` (canonical ID) is refused too.
    await assertFails(
      setDoc(doc(db('employeeA'), 'daily_records/empA_free'), dailyRecord('empA', { recordId: 'empA_free' })),
    );
  });

  it('#11 notes over 1000 characters are refused', async () => {
    await assertFails(
      setDoc(
        doc(db('employeeA'), `daily_records/empA_${DATE_KEY}`),
        dailyRecord('empA', { notes: 'x'.repeat(1001) }),
      ),
    );
  });

  it('#12 an employee cannot change own record once it is VERIFICIRANO', async () => {
    await seed(
      `daily_records/empA_${DATE_KEY}`,
      dailyRecord('empA', { verificationStatus: 'VERIFICIRANO' }, SEEDED_AT),
    );
    await assertFails(
      updateDoc(doc(db('employeeA'), `daily_records/empA_${DATE_KEY}`), {
        workEnd: '17:00',
        updatedAt: now(),
      }),
    );
  });
});
