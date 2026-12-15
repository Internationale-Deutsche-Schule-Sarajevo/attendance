/**
 * Security expectations the Phase A rules do NOT meet yet. Each test states the secure
 * behaviour; `it.fails` keeps the suite honest: it passes only while the gap is still open,
 * and turns red the day the gap is closed, so the marker must then be removed.
 * Gaps and their owners are listed in sprints/SPRINT_01.md ("Findings").
 */
import { assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { describe, it } from 'vitest';
import { db, SEEDED_AT, seed, useRulesEnvironment } from './env';
import { DATE_KEY, dailyRecord, now, qrEvent } from './fixtures';

useRulesEnvironment();

describe('known gaps (closed in later sprints)', () => {
  it.fails('G1: an account without an employee profile cannot write attendance data', async () => {
    await assertFails(setDoc(doc(db('newcomer'), 'qr_events/ev-n'), qrEvent('ev-n', 'new1')));
    await assertFails(setDoc(doc(db('newcomer'), `daily_records/new1_${DATE_KEY}`), dailyRecord('new1')));
  });

  it.fails('G2: an employee cannot type own working times (no unverified manual entry)', async () => {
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

  it.fails('G3: an employee cannot write a QR event with a self-made time and signature', async () => {
    await assertFails(
      setDoc(
        doc(db('employeeA'), 'qr_events/ev-forged'),
        qrEvent('ev-forged', 'empA', { serverTimestampIso: '2026-12-15T06:00:00.000Z', serverSignature: 'f'.repeat(32) }),
      ),
    );
  });

  it.fails('G4: a non-@idss.ba account cannot read the connection probe', async () => {
    await seed('test/connection', { ok: true });
    await assertFails(getDoc(doc(db('outsider'), 'test/connection')));
  });
});
