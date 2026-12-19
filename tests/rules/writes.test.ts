/**
 * Write paths per role: the allowed path is proven to succeed first, then each single
 * deviation from it is proven to fail (E-20: refusals included, not only the happy path).
 */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import {
  auditCorrection,
  recentRequest,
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
  const reg = { recordingRegimeId: 'reg-redovno-08h', fullName: 'Novi Zaposlenik' };

  it('a verified @idss.ba newcomer registers as employee', async () => {
    await assertSucceeds(setDoc(self(), employee('new1', 'novi@idss.ba', reg)));
  });
  it('audit F-05: a newcomer cannot pick category, regime, department or a fake name', async () => {
    const mk = (o: Record<string, unknown>) => setDoc(self(), employee('new1', 'novi@idss.ba', { ...reg, ...o }));
    await assertFails(mk({ personCategory: 'UPRAVA' }));
    await assertFails(mk({ recordingRegimeId: 'reg-fleks' }));
    await assertFails(mk({ department: 'Uprava' }));
    await assertFails(mk({ archived: false }));
    await assertFails(mk({ fullName: '<b>Direktor</b>' }));
    await assertFails(mk({ fullName: 'x' }));
    await assertSucceeds(mk({ fullName: "Ana-Marija O'Neil Čučić" }));
  });
  it('refused: another uid, another e-mail, inactive, synthetic, old timestamp', async () => {
    await assertFails(setDoc(doc(db('newcomer'), 'employees/x9'), employee('x9', 'novi@idss.ba', reg)));
    await assertFails(setDoc(self(), employee('new1', 'drugi@idss.ba', reg)));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { ...reg, active: false })));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { ...reg, isSynthetic: true })));
    await assertFails(setDoc(self(), employee('new1', 'novi@idss.ba', { ...reg, createdAt: PAST })));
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
  it('audit F-05: an employee can no longer rename themselves', async () => {
    await assertFails(updateDoc(doc(db('employeeA'), 'employees/empA'), { fullName: 'Direktor Škole', updatedAt: now() }));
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

describe('qr_events — server only (S02); admin alternative entry', () => {
  it('nobody records a QR_KOD event from a phone — employee, management or admin', async () => {
    await assertFails(setDoc(doc(db('employeeA'), 'qr_events/ev-1'), qrEvent('ev-1', 'empA')));
    await assertFails(setDoc(doc(db('management'), 'qr_events/ev-2'), qrEvent('ev-2', 'mgmt1')));
    await assertFails(setDoc(doc(db('admin'), 'qr_events/ev-3'), qrEvent('ev-3', 'empA')));
  });
  it('an employee cannot record an alternative entry either', async () => {
    await assertFails(
      setDoc(doc(db('employeeA'), 'qr_events/ev-4'), qrEvent('ev-4', 'empA', { eventSource: 'ALTERNATIVNI_UNOS' })),
    );
  });
  it('audit F-08: nobody writes an alternative entry from the app (admin included)', async () => {
    await assertFails(
      setDoc(doc(db('admin'), 'qr_events/ev-9'), qrEvent('ev-9', 'empA', { eventSource: 'ALTERNATIVNI_UNOS' })),
    );
    await assertFails(
      setDoc(doc(db('admin'), 'qr_events/ev-12'), qrEvent('ev-12', 'admin1', { eventSource: 'ALTERNATIVNI_UNOS' })),
    );
    for (const who of ['inactiveAdmin', 'management'] as const) {
      await assertFails(
        setDoc(doc(db(who), 'qr_events/ev-10'), qrEvent('ev-10', 'empA', { eventSource: 'ALTERNATIVNI_UNOS' })),
      );
    }
    await assertFails(
      setDoc(doc(db('admin'), 'qr_events/ev-11'), qrEvent('ev-11', 'empA', { eventSource: 'ALTERNATIVNI_UNOS', validationResult: 'ODBIJENO' })),
    );
  });
});

describe('qr_rejected_attempts and qr_used_tokens — server only (S02)', () => {
  it('no client writes a rejected attempt', async () => {
    for (const who of ['employeeA', 'admin'] as const) {
      await assertFails(setDoc(doc(db(who), 'qr_rejected_attempts/a1'), rejectedAttempt('a1', who === 'admin' ? 'admin1' : 'empA')));
    }
  });
  it('no client reads or writes the replay store', async () => {
    await seed('qr_used_tokens/empA_QR-1', { uid: 'empA' });
    for (const who of ['employeeA', 'admin'] as const) {
      await assertFails(getDoc(doc(db(who), 'qr_used_tokens/empA_QR-1')));
      await assertFails(setDoc(doc(db(who), 'qr_used_tokens/empA_QR-2'), { uid: 'empA' }));
    }
  });
});

describe('daily_records — times only from the QR server (S02, G2)', () => {
  it('an employee cannot create own record', async () => {
    await assertFails(setDoc(doc(db('employeeA'), REC), dailyRecord('empA')));
  });
  it('an employee cannot change any field of own record', async () => {
    await seed(REC, dailyRecord('empA', {}, SEEDED_AT));
    const mine = doc(db('employeeA'), REC);
    await assertFails(updateDoc(mine, { workEnd: '17:00', updatedAt: now() }));
    await assertFails(updateDoc(mine, { verificationStatus: 'VERIFICIRANO', updatedAt: now() }));
    await assertFails(updateDoc(mine, { notes: 'x', updatedAt: now() }));
  });
  // Audit F-08 (DL-029): every admin change carries its own audit entry in the same batch.
  const withAudit = (
    id: string,
    write: (b: ReturnType<typeof writeBatch>, fs: ReturnType<typeof db>) => void,
    audit = auditCorrection(id, 'admin1'),
  ) => {
    const fs = db('admin');
    const b = writeBatch(fs);
    write(b, fs);
    b.set(doc(fs, `audit_corrections/${id}`), audit);
    return b.commit();
  };
  it('admin creates a manual record and verifies; identity fields stay locked; management cannot', async () => {
    const ref = doc(db('admin'), REC);
    await assertSucceeds(withAudit('a1', (b, fs) => b.set(doc(fs, ref.path), dailyRecord('empA', { enteredBy: 'admin1', lastAuditId: 'a1' }))));
    await assertSucceeds(withAudit('a2', (b, fs) => b.update(doc(fs, ref.path), { verificationStatus: 'VERIFICIRANO', lastAuditId: 'a2', updatedAt: now() })));
    await assertFails(updateDoc(doc(db('admin'), REC), { dateKey: '2026-12-16', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('management'), REC), { notes: 'x', updatedAt: now() }));
  });
  it('audit F-08: an admin change without its audit entry is refused (own record included)', async () => {
    const ref = doc(db('admin'), REC);
    await assertFails(setDoc(ref, dailyRecord('empA', { enteredBy: 'admin1' })));
    await assertFails(setDoc(ref, dailyRecord('empA', { enteredBy: 'admin1', lastAuditId: 'missing' })));
    // audit entry for another record, or reusing an existing entry, does not count
    await assertFails(withAudit('a3', (b, fs) => b.set(doc(fs, ref.path), dailyRecord('empA', { lastAuditId: 'a3' })), auditCorrection('a3', 'admin1', { targetId: 'empB_x' })));
    await assertSucceeds(withAudit('a4', (b, fs) => b.set(doc(fs, ref.path), dailyRecord('empA', { lastAuditId: 'a4' }))));
    await assertFails(updateDoc(ref, { notes: 'tiho', lastAuditId: 'a4', updatedAt: now() }));
    await assertFails(updateDoc(ref, { notes: 'tiho', updatedAt: now() }));
    const own = doc(db('admin'), `daily_records/admin1_${DATE_KEY}`);
    await assertFails(setDoc(own, dailyRecord('admin1', { workEnd: '18:00' })));
    await assertSucceeds(
      withAudit('a5', (b, fs) => b.set(doc(fs, own.path), dailyRecord('admin1', { workEnd: '18:00', lastAuditId: 'a5' })), auditCorrection('a5', 'admin1', { targetId: `admin1_${DATE_KEY}`, employeeId: 'admin1' })),
    );
  });
});

describe('audit F-07, F-18: admins and e-mail', () => {
  it('an admin cannot demote or block another admin, nor change anyone\'s e-mail', async () => {
    await seed('employees/dir1', employee('dir1', 'direktor@idss.ba', { role: 'admin' }, SEEDED_AT));
    const other = doc(db('admin'), 'employees/dir1');
    await assertFails(updateDoc(other, { role: 'employee', updatedAt: now() }));
    await assertFails(updateDoc(other, { active: false, updatedAt: now() }));
    await assertSucceeds(updateDoc(other, { department: 'Uprava', updatedAt: now() }));
    await assertFails(updateDoc(doc(db('admin'), 'employees/empA'), { email: 'drugi@example.com', updatedAt: now() }));
    await assertSucceeds(updateDoc(doc(db('admin'), 'employees/empA'), { role: 'admin', updatedAt: now() }));
  });
});

describe('audit F-14: correction request limits', () => {
  it('3 per person and day, only fixed ids, only the last 62 days', async () => {
    const r = (id: string) => doc(db('employeeA'), `correction_requests/${id}`);
    for (const n of [1, 2, 3]) {
      const q = recentRequest('empA', n);
      await assertSucceeds(setDoc(r(q.id), q.data));
    }
    const fourth = recentRequest('empA', 4);
    await assertFails(setDoc(r(fourth.id), fourth.data));
    const again = recentRequest('empA', 1);
    await assertFails(setDoc(r(again.id), again.data));
    await assertFails(setDoc(r('req-free-id'), { ...recentRequest('empA', 1, 2).data, requestId: 'req-free-id' }));
    const old = recentRequest('empA', 1, 70);
    await assertFails(setDoc(r(old.id), old.data));
    const future = recentRequest('empA', 1, -3);
    await assertFails(setDoc(r(future.id), future.data));
  });
});

describe('correction_requests', () => {
  it('employee files own request; status, note, target and timestamps are locked', async () => {
    const r = (id: string) => doc(db('employeeA'), `correction_requests/${id}`);
    const ok = recentRequest('empA');
    await assertSucceeds(setDoc(r(ok.id), ok.data));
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
