/**
 * Audit F-03 (DL-029): the full backup is complete and restores exactly; only admins can take it.
 * Backup → wipe the emulator → restore (REST, as the restore script does) → backup again → equal.
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { backupJson, parseBackup } from '../../src/domain/backup';
import { readFullBackup } from '../../src/infrastructure/backupRepo';
import { Firestore } from '../../worker/src/firestore';
import { restoreBackup } from '../../scripts/restore-lib';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { db, PROJECT_ID, seed, SEEDED_AT, useRulesEnvironment } from './env';
import { auditCorrection, correctionRequest, dailyRecord, monthlyDelivery, now, qrEvent, regime } from './fixtures';

useRulesEnvironment();

const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const rest = new Firestore({ projectId: PROJECT_ID, databaseId: '(default)', emulatorHost: HOST });
const wipe = () => fetch(`http://${HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });

async function seedEverything() {
  await seed('recording_regimes/REDOVNO_8H', regime('REDOVNO_8H', {}, SEEDED_AT));
  await seed('qr_events/qr_empA_1', qrEvent('qr_empA_1', 'empA', {}, SEEDED_AT));
  await seed('daily_records/empA_2026-12-15', dailyRecord('empA', { categoryStates: { RAD: { state: 'EVIDENTIRANO', note: 'x' } }, completenessFlags: ['A', 'B'] }, SEEDED_AT));
  await seed('correction_requests/req-1', correctionRequest('req-1', 'empA', {}, SEEDED_AT));
  await seed('audit_corrections/c1', auditCorrection('c1', 'admin1', {}, SEEDED_AT));
  await seed('monthly_deliveries/empA_2026-12', monthlyDelivery('empA', { revision: 2 }, SEEDED_AT));
  await seed('settings/work_rules', { staffStartTime: '08:00', staffEndTime: '16:00', updatedAt: SEEDED_AT, updatedBy: 'admin1' });
}

describe('audit F-03: full backup and restore', () => {
  it('backup → wipe → restore gives back every document exactly (timestamps stay timestamps)', async () => {
    await seedEverything();
    const before = await readFullBackup(db('admin'));
    expect(Object.keys(before).length).toBeGreaterThanOrEqual(13);
    const file = parseBackup(backupJson(before, new Date().toISOString()));

    await wipe();
    expect((await getDoc(doc(db('admin'), 'employees/admin1'))).exists()).toBe(false);
    const r = await restoreBackup(rest, file);
    expect(r).toEqual({ total: Object.keys(before).length, written: Object.keys(before).length, skippedExisting: 0 });

    const after = await readFullBackup(db('admin'));
    expect(after).toEqual(before);
    // Restored data passes the live rules again (the app works on it).
    await assertSucceeds(getDoc(doc(db('employeeA'), 'daily_records/empA_2026-12-15')));
  });

  it('a second restore overwrites nothing', async () => {
    await seedEverything();
    const file = parseBackup(backupJson(await readFullBackup(db('admin')), 'x'));
    const r = await restoreBackup(rest, file);
    expect(r.written).toBe(0);
    expect(r.skippedExisting).toBe(r.total);
  });

  it('only an admin can take the backup; the status note is admin-only and server-timed', async () => {
    await expect(readFullBackup(db('employeeA'))).rejects.toBeTruthy();
    await assertSucceeds(setDoc(doc(db('admin'), 'settings/backup_status'), { lastBackupAt: now(), by: 'admin1', docCount: 10 }));
    await assertFails(setDoc(doc(db('employeeA'), 'settings/backup_status'), { lastBackupAt: now(), by: 'empA', docCount: 10 }));
    await assertFails(setDoc(doc(db('admin'), 'settings/backup_status'), { lastBackupAt: now(), by: 'someoneElse', docCount: 10 }));
    await assertFails(setDoc(doc(db('admin'), 'settings/backup_status'), { lastBackupAt: SEEDED_AT, by: 'admin1', docCount: 10 }));
    await assertSucceeds(getDoc(doc(db('management'), 'settings/backup_status')));
    await assertFails(getDoc(doc(db('employeeA'), 'settings/backup_status')));
  });

  it('a file that is not a backup is refused', () => {
    expect(() => parseBackup('{"format":"x"}')).toThrow();
    expect(() => parseBackup(JSON.stringify({ format: 'idss-attendance-backup-v1', exportedAt: 'x', docs: { 'push_tokens/a': {} } }))).toThrow();
  });
});
