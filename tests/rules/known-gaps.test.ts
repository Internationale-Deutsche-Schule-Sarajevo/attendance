/**
 * Gaps found in Sprint 01 (Phase A rules), each now a regular test that must stay green:
 * G1, G4 closed in Sprint 01; G2, G3 closed in Sprint 02 (QR server, DL-018).
 * Pin any NEW deferred gap here with `it.fails` until it is closed.
 */
import { assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import { DATE_KEY, dailyRecord, now, qrEvent } from './fixtures';

useRulesEnvironment();

describe('former gaps G1–G4 — closed (S01, S02)', () => {
  it('G1: an account without an employee profile cannot write attendance data', async () => {
    await assertFails(setDoc(doc(db('newcomer'), 'qr_events/ev-n'), qrEvent('ev-n', 'new1')));
    await assertFails(setDoc(doc(db('newcomer'), `daily_records/new1_${DATE_KEY}`), dailyRecord('new1')));
  });

  it('G2: an employee cannot type own working times (no unverified manual entry)', async () => {
    await seed(`daily_records/empA_${DATE_KEY}`, dailyRecord('empA', {}, SEEDED_AT));
    await assertFails(
      updateDoc(doc(db('employeeA'), `daily_records/empA_${DATE_KEY}`), {
        workStart: '06:00',
        workEnd: '18:00',
        totalWorkingMinutes: 720,
        hasRecordedTotalTime: true,
        updatedAt: now(),
      }),
    );
  });

  it('G3: an employee cannot write a QR event with a self-made time and signature', async () => {
    await assertFails(
      setDoc(
        doc(db('employeeA'), 'qr_events/ev-forged'),
        qrEvent('ev-forged', 'empA', { serverTimestampIso: '2026-12-15T06:00:00.000Z', serverSignature: 'f'.repeat(32) }),
      ),
    );
  });

  it('G4: a non-@idss.ba account cannot read the connection probe', async () => {
    await seed('test/connection', { ok: true });
    await assertFails(getDoc(doc(db('outsider'), 'test/connection')));
  });
});
