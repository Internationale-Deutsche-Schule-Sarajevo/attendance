/**
 * Restores a full backup file (audit F-03, DL-029) through the Firestore REST API.
 * Default: only documents that do not exist yet are written (nothing is overwritten).
 */
import { decodeBackupValue, type BackupFile } from '../src/domain/backup';
import type { Firestore, Plain, Write } from '../worker/src/firestore';

export interface RestoreResult {
  total: number;
  written: number;
  skippedExisting: number;
}

export async function restoreBackup(db: Firestore, file: BackupFile, opts: { overwrite?: boolean } = {}): Promise<RestoreResult> {
  const paths = Object.keys(file.docs).sort();
  const result: RestoreResult = { total: paths.length, written: 0, skippedExisting: 0 };
  const pending: Write[] = [];
  const flush = async () => {
    if (pending.length) await db.commit(pending.splice(0));
  };
  for (const path of paths) {
    if (!opts.overwrite && (await db.get(path))) {
      result.skippedExisting += 1;
      continue;
    }
    pending.push({ docPath: path, mode: opts.overwrite ? 'set' : 'create', data: decodeBackupValue(file.docs[path]) as Record<string, Plain> });
    result.written += 1;
    if (pending.length >= 400) await flush();
  }
  await flush();
  return result;
}
