/**
 * Full database backup (audit F-03, DL-029): every collection the app keeps, as one JSON file
 * that can be restored exactly. Timestamps are kept as `{ "$ts": "<ISO>" }` so they come back
 * as timestamps (the archive export turns them into text, which cannot be restored).
 * Not in the backup: push device tokens and the QR server's short-lived replay/day locks.
 */

export const BACKUP_FORMAT = 'idss-attendance-backup-v1';

export const BACKUP_COLLECTIONS = [
  'employees',
  'recording_regimes',
  'qr_events',
  'qr_rejected_attempts',
  'daily_records',
  'correction_requests',
  'audit_corrections',
  'monthly_deliveries',
  'admin_actions',
  'timetables',
] as const;

/** Single documents under `settings/`. */
export const BACKUP_SETTINGS = ['calendar', 'teacher_links', 'school_calendar', 'preschool_calendar', 'work_rules', 'backup_status'] as const;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  exportedAt: string;
  /** Document path (e.g. `employees/abc`) → document data, timestamps as `{ $ts }`. */
  docs: Record<string, Record<string, unknown>>;
}

/** Converts Firestore values for the file: timestamps → `{ $ts }`, everything else unchanged. */
export function encodeBackupValue(v: unknown): unknown {
  if (v === null || v === undefined) return v ?? null;
  if (v instanceof Date) return { $ts: v.toISOString() };
  if (typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') {
    return { $ts: (v as { toDate: () => Date }).toDate().toISOString() };
  }
  if (Array.isArray(v)) return v.map(encodeBackupValue);
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = encodeBackupValue(x);
    return out;
  }
  return v;
}

/** Reverse of `encodeBackupValue`: `{ $ts }` → Date. */
export function decodeBackupValue(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(decodeBackupValue);
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length === 1 && keys[0] === '$ts' && typeof o.$ts === 'string') return new Date(o.$ts);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) out[k] = decodeBackupValue(x);
  return out;
}

export function backupJson(docs: Record<string, Record<string, unknown>>, exportedAt: string): string {
  const file: BackupFile = { format: BACKUP_FORMAT, exportedAt, docs };
  return JSON.stringify(file);
}

const PATH = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]{1,140}$/;

/** Reads and checks a backup file; throws a Bosnian message when it is not one. */
export function parseBackup(text: string): BackupFile {
  let f: Partial<BackupFile>;
  try {
    f = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error('Datoteka nije ispravna rezervna kopija (nije JSON).');
  }
  if (f.format !== BACKUP_FORMAT || typeof f.exportedAt !== 'string' || !f.docs || typeof f.docs !== 'object') {
    throw new Error('Datoteka nije rezervna kopija IDSS Attendance.');
  }
  const allowed = new Set<string>([...BACKUP_COLLECTIONS, 'settings']);
  for (const path of Object.keys(f.docs)) {
    if (!PATH.test(path) || !allowed.has(path.split('/')[0])) throw new Error(`Nepoznat zapis u kopiji: ${path}`);
  }
  return f as BackupFile;
}
