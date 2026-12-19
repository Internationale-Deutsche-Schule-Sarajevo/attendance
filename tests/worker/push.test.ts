/** Daily check at 18:00 and admin push (S03, DL-020) against the Firestore emulator. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, clearEmulator, clock, db, env, idToken, kioskQr, now, scan, seed, seedEmployee, setupKeys } from './harness';
import { SERVER_TIME } from '../../worker/src/firestore';
import { scheduledCheck } from '../../worker/src/index';
import type { PushMessage, PushResult } from '../../worker/src/push';

const sent: Array<{ token: string; message: PushMessage }> = [];
let answer: (token: string) => PushResult = () => 'ok';
const send = async (token: string, message: PushMessage): Promise<PushResult> => {
  sent.push({ token, message });
  return answer(token);
};
const tok = (id: string, uid: string) =>
  seed(`push_tokens/${id}`, { tokenId: id, uid, token: `device-token-${id}`.padEnd(40, 'x'), deviceRef: 'test', createdAt: SERVER_TIME });

beforeAll(setupKeys);
beforeEach(async () => {
  sent.length = 0;
  answer = () => 'ok';
  clock.ms = Date.parse('2026-12-16T06:30:00.000Z'); // Wednesday 07:30 Sarajevo
  await clearEmulator();
  await seedEmployee('admin1', { role: 'admin' });
  await seedEmployee('admin2', { role: 'admin', active: false });
  await seedEmployee('mgmt1', { role: 'management' });
  await seedEmployee('empA');
  await seedEmployee('empB');
  await seed('recording_regimes/reg-redovno-08h', { regimeId: 'reg-redovno-08h', requiresQrPresence: true });
  await tok('a1', 'admin1');
  await tok('a2', 'admin2');
  await tok('m1', 'mgmt1');
});

const at18 = () => {
  clock.ms = Date.parse('2026-12-16T17:00:00.000Z'); // 18:00 Sarajevo (UTC+1)
};

describe('daily check', () => {
  it('runs only at 18:00 Sarajevo time', async () => {
    clock.ms = Date.parse('2026-12-16T16:00:00.000Z'); // 17:00 local
    expect((await scheduledCheck(env, { now, send })).ran).toBe(false);
    at18();
    expect((await scheduledCheck(env, { now, send })).ran).toBe(true);
  });

  it('arrival without departure + nobody else scanned → one push to each active admin device, counts only', async () => {
    expect((await scan('empA', await kioskQr())).body.accepted).toBe(true);
    at18();
    const r = await scheduledCheck(env, { now, send });
    // empA: arrival without departure; empB, mgmt1, admin1: working day without any record
    expect(r).toMatchObject({ ran: true, dateKey: '2026-12-16', anomalies: 4, sent: 1, removed: 0 });
    expect(sent.map((s) => s.token)).toEqual([expect.stringMatching(/^device-token-a1/)]);
    expect(sent[0].message.title).toBe('Attendance: 4 stavki traži pažnju');
    expect(sent[0].message.body).toBe('Dolazak bez izlaska: 1 · Radni dan bez skeniranja i bez upisanog odsustva: 3');
    expect(sent[0].message.body).not.toMatch(/Zaposlenik/);
    expect(sent[0].message.link).toBe('/?tab=attention');
  });

  it('nothing to report → no push', async () => {
    await seed('settings/calendar', { nonWorkingDays: ['2026-12-16'], updatedAt: SERVER_TIME, updatedBy: 'admin1' });
    at18();
    const r = await scheduledCheck(env, { now, send });
    expect(r).toMatchObject({ ran: true, anomalies: 0, sent: 0 });
    expect(sent).toHaveLength(0);
  });

  it('three rejected scans are counted per day; a dead device token is removed', async () => {
    for (let i = 0; i < 3; i += 1) await scan('empA', 'not a qr code');
    at18();
    answer = () => 'gone';
    const r = await scheduledCheck(env, { now, send });
    expect(sent[0].message.body).toContain('Tri ili više odbijenih skeniranja: 1');
    expect(r).toMatchObject({ sent: 0, removed: 1 });
    expect(await db.get('push_tokens/a1')).toBeNull();
    expect(await db.get('push_tokens/m1')).not.toBeNull();
  });
});

describe('POST /api/push/test', () => {
  it('active admin gets a test push on own devices only', async () => {
    const r = await call('POST', '/api/push/test', { token: await idToken('admin1'), send });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ devices: 1, sent: 1 });
    expect(sent.map((s) => s.token)).toEqual([expect.stringMatching(/^device-token-a1/)]);
    expect(sent[0].message.title).toBe('Attendance: probna obavijest');
  });
  it('employee, management and deactivated admin are refused; admin without a device gets 409', async () => {
    for (const uid of ['empA', 'mgmt1', 'admin2']) {
      expect((await call('POST', '/api/push/test', { token: await idToken(uid), send })).status).toBe(403);
    }
    await db.deleteDocs(['push_tokens/a1']);
    expect((await call('POST', '/api/push/test', { token: await idToken('admin1'), send })).status).toBe(409);
    expect(sent).toHaveLength(0);
  });
  it('no token → 401', async () => {
    expect((await call('POST', '/api/push/test', { send })).status).toBe(401);
  });
});

describe('POST /api/push/correction', () => {
  const req = (id: string, overrides: Record<string, unknown> = {}) =>
    seed(`correction_requests/${id}`, {
      requestId: id,
      employeeId: 'empA',
      employeeName: 'Zaposlenik empA',
      dateKey: '2026-12-15',
      status: 'PODNESEN',
      createdAt: new Date(clock.ms - 60_000),
      ...(overrides as Record<string, never>),
    });

  it('author of a fresh request → one push to admin devices, once, no names', async () => {
    await req('req-1-abcde');
    const first = await call('POST', '/api/push/correction', { token: await idToken('empA'), body: { requestId: 'req-1-abcde' }, send });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ sent: 1 });
    expect(sent[0].message.title).toBe('Attendance: novi zahtjev za ispravku');
    expect(sent[0].message.body).toContain('15.12.');
    expect(sent[0].message.body).not.toMatch(/Zaposlenik empA/);
    const again = await call('POST', '/api/push/correction', { token: await idToken('empA'), body: { requestId: 'req-1-abcde' }, send });
    expect(again.body).toMatchObject({ alreadyNotified: true });
    expect(sent).toHaveLength(1);
  });

  it('audit F-14: the new per-day request ids are accepted', async () => {
    await req('empA_2026-12-15-2');
    const r = await call('POST', '/api/push/correction', { token: await idToken('empA'), body: { requestId: 'empA_2026-12-15-2' }, send });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sent: 1 });
    expect((await call('POST', '/api/push/correction', { token: await idToken('empA'), body: { requestId: 'empA_2026-12-15-4' }, send })).status).toBe(400);
  });

  it("someone else's, old, handled or unknown request → 404/400, no push", async () => {
    await req('req-2-abcde');
    await req('req-3-abcde', { createdAt: new Date(clock.ms - 60 * 60_000) });
    await req('req-4-abcde', { status: 'ODOBREN' });
    const t = await idToken('empA');
    expect((await call('POST', '/api/push/correction', { token: await idToken('empB'), body: { requestId: 'req-2-abcde' }, send })).status).toBe(404);
    expect((await call('POST', '/api/push/correction', { token: t, body: { requestId: 'req-3-abcde' }, send })).status).toBe(404);
    expect((await call('POST', '/api/push/correction', { token: t, body: { requestId: 'req-4-abcde' }, send })).status).toBe(404);
    expect((await call('POST', '/api/push/correction', { token: t, body: { requestId: 'req-9-zzzzz' }, send })).status).toBe(404);
    expect((await call('POST', '/api/push/correction', { token: t, body: { requestId: '../x' }, send })).status).toBe(400);
    expect(sent).toHaveLength(0);
  });
});
