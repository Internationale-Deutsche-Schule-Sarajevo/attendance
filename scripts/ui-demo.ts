/**
 * Local UI demo (no production data): seeds the Auth + Firestore emulators with fictional
 * people and records, then starts Vite against the emulators. Used to check every screen
 * at phone, tablet and desktop sizes (Director's full-screen order, 2026-12-17).
 *
 *   npm run ui-demo   →  http://localhost:5199
 *
 * Test accounts (emulator only, never real): ui.admin@idss.ba / ui.zaposleni@idss.ba /
 * ui.zid@idss.ba, password UiDemo-2026! — all names below are fictional.
 */
import { spawn } from 'node:child_process';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { dailyRecord, employee, monthlyDelivery, qrEvent } from '../tests/rules/fixtures';

const PROJECT = 'demo-attendance-ui';
const AUTH = 'http://127.0.0.1:9099';
const PASSWORD = 'UiDemo-2026!';

async function authUser(email: string, displayName: string): Promise<string> {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, displayName, returnSecureToken: true }),
  });
  const { localId } = (await r.json()) as { localId: string };
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ localId, emailVerified: true }),
  });
  return localId;
}

function sarajevoDateKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo' }).format(d);
}

async function main() {
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080 } });
  const ts = Timestamp.now();
  const admin = await authUser('ui.admin@idss.ba', 'Amra Demo');
  const emp = await authUser('ui.zaposleni@idss.ba', 'Edin Demo');
  const wall = await authUser('ui.zid@idss.ba', 'Zidni ekran');
  const others = ['Lejla Primjer', 'Haris Primjer', 'Selma Primjer', 'Tarik Primjer', 'Maja Primjer', 'Nina Primjer', 'Damir Primjer', 'Ivana Primjer'];

  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (path: string, data: Record<string, unknown>) => setDoc(doc(db, path), data);
    await put(`employees/${admin}`, employee(admin, 'ui.admin@idss.ba', { fullName: 'Amra Demo', role: 'admin', personCategory: 'UPRAVA', recordingRegimeId: 'reg-redovno-08h' }, ts));
    await put(`employees/${emp}`, employee(emp, 'ui.zaposleni@idss.ba', { fullName: 'Edin Demo', personCategory: 'NASTAVNO_OSOBLJE', recordingRegimeId: 'reg-redovno-08h' }, ts));
    await put(`employees/${wall}`, employee(wall, 'ui.zid@idss.ba', { fullName: 'Zidni ekran', role: 'kiosk', recordingRegimeId: 'reg-redovno-08h' }, ts));
    for (const [i, name] of others.entries()) {
      const uid = `demo-${i}`;
      await put(`employees/${uid}`, employee(uid, `ui.osoba${i}@idss.ba`, { fullName: name, recordingRegimeId: 'reg-redovno-08h' }, ts));
    }
    // Last 15 calendar days of records for the demo employee and the others; arrival events today.
    const today = new Date();
    for (let back = 0; back < 15; back++) {
      const d = new Date(today.getTime() - back * 86_400_000);
      if ([0, 6].includes(d.getDay())) continue;
      const dateKey = sarajevoDateKey(d);
      for (const [uid, name] of [[emp, 'Edin Demo'], ...others.map((n, i) => [`demo-${i}`, n])] as Array<[string, string]>) {
        const done = back > 0;
        await put(`daily_records/${uid}_${dateKey}`, dailyRecord(uid, {
          recordId: `${uid}_${dateKey}`, dateKey, employeeName: name, enteredByName: name, enteredBy: uid, regimeId: 'reg-redovno-08h',
          workStart: '07:5' + (back % 10), workEnd: done ? '16:0' + (back % 10) : '', totalWorkingMinutes: done ? 490 : 0,
          hasRecordedTotalTime: done, completenessStatus: done ? 'POTPUNO' : 'U_OBRADI',
        }, ts));
      }
    }
    const todayKey = sarajevoDateKey(today);
    for (const [uid, name] of [[emp, 'Edin Demo'], ['demo-0', others[0]], ['demo-1', others[1]]] as Array<[string, string]>) {
      await put(`qr_events/qr_${uid}_${todayKey}`, qrEvent(`qr_${uid}_${todayKey}`, uid, {
        employeeName: name, dateKey: todayKey, serverTimestampIso: `${todayKey}T06:55:00.000Z`,
      }, ts));
    }
    const prev = new Date(today.getFullYear(), today.getMonth() - 1, 15);
    const monthKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    await put(`monthly_deliveries/${emp}_${monthKey}`, monthlyDelivery(emp, { deliveryId: `${emp}_${monthKey}`, monthKey, employeeName: 'Edin Demo', recordedBy: admin }, ts));
  });
  await env.cleanup();
  console.log('[ui-demo] seeded. Starting Vite on http://localhost:5199');

  const vite = spawn('npx', ['vite', '--port', '5199', '--strictPort'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, VITE_USE_EMULATORS: '1', VITE_FIREBASE_PROJECT_ID: PROJECT, VITE_FIREBASE_DATABASE_ID: '(default)' },
  });
  await new Promise((resolve) => vite.on('exit', resolve));
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
