/** Full backup reads/writes (audit F-03, DL-029); the Firestore instance is passed in (tests use the emulator). */
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import { BACKUP_COLLECTIONS, BACKUP_SETTINGS, encodeBackupValue } from '../domain/backup';

/** Reads every collection the app keeps, as an admin. */
export async function readFullBackup(database: Firestore): Promise<Record<string, Record<string, unknown>>> {
  const docs: Record<string, Record<string, unknown>> = {};
  for (const name of BACKUP_COLLECTIONS) {
    const snap = await getDocs(collection(database, name));
    for (const d of snap.docs) docs[`${name}/${d.id}`] = encodeBackupValue(d.data()) as Record<string, unknown>;
  }
  for (const id of BACKUP_SETTINGS) {
    const s = await getDoc(doc(database, 'settings', id));
    if (s.exists()) docs[`settings/${id}`] = encodeBackupValue(s.data()) as Record<string, unknown>;
  }
  return docs;
}

/** Records that a backup was taken (shown to admins; the monthly reminder reads it). */
export async function writeBackupStatus(database: Firestore, uid: string, docCount: number): Promise<void> {
  await setDoc(doc(database, 'settings', 'backup_status'), { lastBackupAt: serverTimestamp(), by: uid, docCount });
}
