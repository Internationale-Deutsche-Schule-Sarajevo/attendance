/**
 * Restore a full backup (audit F-03, DL-029).
 *   npx tsx scripts/restore-backup.ts <backup.json>                      → local emulator (127.0.0.1:8080)
 *   npx tsx scripts/restore-backup.ts <backup.json> --project <id> --yes-production [--overwrite]
 * Production only with the Director's explicit go (M-4); uses the signed-in firebase-tools account.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseBackup } from '../src/domain/backup';
import { Firestore } from '../worker/src/firestore';
import { restoreBackup } from './restore-lib';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const flag = (n: string) => args.includes(`--${n}`);
const projectIdx = args.indexOf('--project');
const project = projectIdx >= 0 ? args[projectIdx + 1] : undefined;
if (!file) {
  console.error('Upotreba: npx tsx scripts/restore-backup.ts <kopija.json> [--project <id> --yes-production] [--overwrite]');
  process.exit(1);
}
const backup = parseBackup(readFileSync(file, 'utf8'));

let db: Firestore;
if (project) {
  if (!flag('yes-production')) {
    console.error('Obnova u produkciji traži --yes-production (i odobrenje direktora).');
    process.exit(1);
  }
  const cfg = JSON.parse(readFileSync(join(homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8')) as { tokens?: { access_token?: string } };
  const token = cfg.tokens?.access_token;
  if (!token) throw new Error('Nema firebase-tools prijave (pokrenite: npx firebase-tools projects:list).');
  db = new Firestore({ projectId: project, databaseId: '(default)', getAccessToken: async () => token });
} else {
  db = new Firestore({ projectId: process.env.GCLOUD_PROJECT ?? 'demo-attendance-restore', databaseId: '(default)', emulatorHost: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080' });
}
const r = await restoreBackup(db, backup, { overwrite: flag('overwrite') });
console.log(`Kopija od ${backup.exportedAt}: ${r.total} zapisa, upisano ${r.written}, već postojalo ${r.skippedExisting}.`);
