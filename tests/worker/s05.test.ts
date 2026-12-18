/** S05 (DL-024): person actions and the automatic monthly report, against the Firestore emulator. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, clearEmulator, clock, db, env, idToken, now, seed, seedEmployee, setupKeys } from './harness';
import { SERVER_TIME } from '../../worker/src/firestore';
import { scheduledMonthly } from '../../worker/src/index';
import type { MailMessage } from '../../worker/src/monthly';
import type { PushMessage, PushResult } from '../../worker/src/push';

const sent: Array<{ token: string; message: PushMessage }> = [];
const mails: MailMessage[] = [];
const send = async (token: string, message: PushMessage): Promise<PushResult> => {
  sent.push({ token, message });
  return 'ok';
};
const mail = async (m: MailMessage) => {
  mails.push(m);
  return true;
};
const tok = (id: string, uid: string) =>
  seed(`push_tokens/${id}`, { tokenId: id, uid, token: `device-token-${id}`.padEnd(40, 'x'), deviceRef: 'test', createdAt: SERVER_TIME });

beforeAll(setupKeys);
beforeEach(async () => {
  sent.length = 0;
  mails.length = 0;
  clock.ms = Date.parse('2026-12-16T06:30:00.000Z');
  await clearEmulator();
  await seedEmployee('admin1', { role: 'admin' });
  await seedEmployee('empA');
  await seedEmployee('empB');
  await seed('recording_regimes/reg-redovno-08h', { regimeId: 'reg-redovno-08h', requiresQrPresence: true });
  await tok('e1', 'empA');
});

const person = async (body: unknown, uid = 'admin1') => call('POST', '/api/admin/person', { token: await idToken(uid), body });

describe('POST /api/admin/person', () => {
  it('block: account inactive, devices removed, action logged', async () => {
    const r = await person({ uid: 'empA', action: 'block' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, devicesRemoved: 1 });
    expect((await db.get('employees/empA'))?.active).toBe(false);
    expect(await db.get('push_tokens/e1')).toBeNull();
    const log = await db.queryEquals('admin_actions', { targetUid: 'empA' }, undefined, 10);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'block', byUid: 'admin1', targetEmail: 'empA@idss.ba' });
  });

  it('only an active admin; never on own account; unknown actions refused', async () => {
    expect((await person({ uid: 'empB', action: 'block' }, 'empA')).status).toBe(403);
    expect((await person({ uid: 'admin1', action: 'block' })).status).toBe(409);
    expect((await person({ uid: 'empB', action: 'wipe' })).status).toBe(400);
    expect((await person({ uid: 'nobody', action: 'block' })).status).toBe(404);
    expect((await call('POST', '/api/admin/person', { body: { uid: 'empB', action: 'block' } })).status).toBe(401);
  });

  it('audit F-07: another admin (the Director) cannot be blocked, demoted, archived, deleted or signed out', async () => {
    await seedEmployee('dir1', { role: 'admin' });
    for (const action of ['block', 'archive', 'delete', 'signout']) {
      expect((await person({ uid: 'dir1', action })).status).toBe(409);
    }
    expect((await person({ uid: 'dir1', action: 'role', role: 'employee' })).status).toBe(409);
    expect(await db.get('employees/dir1')).toMatchObject({ role: 'admin', active: true });
    expect(await db.queryEquals('admin_actions', { targetUid: 'dir1' }, undefined, 10)).toHaveLength(0);
  });

  it('archive keeps the profile (blocked + archived); unblock of an archived person is refused', async () => {
    expect((await person({ uid: 'empA', action: 'archive' })).status).toBe(200);
    expect(await db.get('employees/empA')).toMatchObject({ active: false, archived: true });
    expect((await person({ uid: 'empA', action: 'unblock' })).status).toBe(409);
    expect((await person({ uid: 'empA', action: 'restore' })).status).toBe(200);
    expect((await person({ uid: 'empA', action: 'unblock' })).status).toBe(200);
    expect(await db.get('employees/empA')).toMatchObject({ active: true, archived: false });
  });

  it('delete only a profile without any records', async () => {
    await seed('qr_events/ev-1', { eventId: 'ev-1', employeeId: 'empA', dateKey: '2026-12-15', eventType: 'DOLAZAK', serverTimestampIso: '2026-12-15T07:00:00.000Z' });
    expect((await person({ uid: 'empA', action: 'delete' })).status).toBe(409);
    expect(await db.get('employees/empA')).not.toBeNull();
    expect((await person({ uid: 'empB', action: 'delete' })).status).toBe(200);
    expect(await db.get('employees/empB')).toBeNull();
  });

  it('role change is logged with old → new', async () => {
    expect((await person({ uid: 'empB', action: 'role', role: 'management' })).status).toBe(200);
    expect((await db.get('employees/empB'))?.role).toBe('management');
    const [log] = await db.queryEquals('admin_actions', { targetUid: 'empB' }, undefined, 10);
    expect(log.detail).toBe('employee → management');
    // S06: the wall screen role can be set and is excluded from staff control.
    expect((await person({ uid: 'empB', action: 'role', role: 'kiosk' })).status).toBe(200);
    expect((await db.get('employees/empB'))?.role).toBe('kiosk');
    expect((await person({ uid: 'empB', action: 'role', role: 'owner' })).status).toBe(400);
  });

  it('sign out of all devices: sessions that started earlier are refused by the server', async () => {
    clock.ms = Date.parse('2020-01-01T08:00:00.000Z'); // a session from long before the sign-out
    const old = await idToken('empA');
    clock.ms = Date.parse('2026-12-16T06:30:00.000Z');
    expect((await person({ uid: 'empA', action: 'signout' })).status).toBe(200);
    expect(await db.get('push_tokens/e1')).toBeNull();
    clock.ms = Date.parse('2020-01-01T08:00:30.000Z');
    expect((await call('GET', '/api/qr/token', { token: old })).status).toBe(401);
  });
});

describe('automatic monthly report', () => {
  const at = (iso: string) => {
    clock.ms = Date.parse(iso);
  };
  beforeEach(async () => {
    await seed('qr_events/ev-a', { eventId: 'ev-a', employeeId: 'empA', dateKey: '2027-01-15', eventType: 'DOLAZAK', serverTimestampIso: '2027-01-15T07:02:00.000Z' });
    await seed('qr_events/ev-b', { eventId: 'ev-b', employeeId: 'empA', dateKey: '2027-01-15', eventType: 'IZLAZAK', serverTimestampIso: '2027-01-15T15:05:00.000Z' });
  });

  it('audit F-03: admins get one backup reminder a month while no backup is newer than 30 days', async () => {
    await tok('adm1', 'admin1');
    at('2027-02-01T06:00:00.000Z');
    expect((await scheduledMonthly(env, { now, send, mail })).backupReminded).toBe(true);
    const reminders = () => sent.filter((x) => x.message.link === '/?tab=stats');
    expect(reminders().map((x) => x.token)).toEqual([expect.stringMatching(/^device-token-adm1/)]);
    at('2027-02-02T06:00:00.000Z');
    expect((await scheduledMonthly(env, { now, send, mail })).backupReminded).toBe(false); // once a month
    await seed('settings/backup_status', { lastBackupAt: new Date('2027-02-20T10:00:00.000Z'), by: 'admin1', docCount: 50 });
    at('2027-03-01T06:00:00.000Z');
    expect((await scheduledMonthly(env, { now, send, mail })).backupReminded).toBe(false); // fresh backup
    expect(reminders()).toHaveLength(1);
  });

  it('runs only at 07:00 Sarajevo', async () => {
    at('2027-02-01T07:00:00.000Z'); // 08:00 local
    expect((await scheduledMonthly(env, { now, send, mail })).ran).toBe(false);
  });

  it('first working day: one delivery per active person, push + e-mail, once', async () => {
    at('2027-02-01T06:00:00.000Z'); // Monday 07:00 local
    const r = await scheduledMonthly(env, { now, send, mail });
    expect(r).toMatchObject({ ran: true, monthKey: '2027-01', delivered: 3, mailed: 3 });
    const d = await db.get('monthly_deliveries/empA_2027-01');
    expect(d).toMatchObject({ deliveryMethod: 'OVLASTENI_ELEKTRONSKI', signatureStatus: 'CEKA_POTPIS', autoDelivered: true, revision: 1, deliveryDate: '2027-02-01' });
    expect(sent.map((s) => s.token)).toEqual([expect.stringMatching(/^device-token-e1/)]);
    expect(sent[0].message.link).toBe('/?tab=monthly');
    const m = mails.find((x) => x.to === 'empa@idss.ba' || x.to === 'empA@idss.ba');
    expect(m?.subject).toContain('januar 2027.');
    expect(m?.text).toContain('15.01.2027  08:02  16:05  8:03 h');
    expect((await scheduledMonthly(env, { now, send, mail })).delivered).toBe(0);
  });

  it('never overwrites a delivery recorded by an admin', async () => {
    await seed('monthly_deliveries/empA_2027-01', { deliveryId: 'empA_2027-01', employeeId: 'empA', monthKey: '2027-01', deliveryMethod: 'LICNO_URUCENJE', signatureStatus: 'POTVDJENO_POTPISOM' });
    at('2027-02-01T06:00:00.000Z');
    const r = await scheduledMonthly(env, { now, send, mail });
    expect(r.delivered).toBe(2);
    expect((await db.get('monthly_deliveries/empA_2027-01'))?.deliveryMethod).toBe('LICNO_URUCENJE');
  });

  it('one reminder after three working days without confirmation', async () => {
    at('2027-02-01T06:00:00.000Z');
    await scheduledMonthly(env, { now, send, mail });
    at('2027-02-04T06:00:00.000Z'); // only 2 working days in between
    expect((await scheduledMonthly(env, { now, send, mail })).reminded).toBe(0);
    at('2027-02-05T06:00:00.000Z');
    expect((await scheduledMonthly(env, { now, send, mail })).reminded).toBe(3);
    at('2027-02-08T06:00:00.000Z');
    expect((await scheduledMonthly(env, { now, send, mail })).reminded).toBe(0);
  });

  it('a later correction of that month → corrected revision, waiting for confirmation again', async () => {
    at('2027-02-01T06:00:00.000Z');
    await scheduledMonthly(env, { now, send, mail });
    await db.commit([{ docPath: 'monthly_deliveries/empA_2027-01', mode: 'merge', data: { signatureStatus: 'POTVDJENO_POTPISOM' } }]);
    await seed('audit_corrections/c-1', { correctionId: 'c-1', employeeId: 'empA', dateKey: '2027-01-15', serverTimestamp: new Date('2027-02-02T10:00:00.000Z') });
    at('2027-02-03T06:00:00.000Z');
    mails.length = 0;
    const r = await scheduledMonthly(env, { now, send, mail });
    expect(r.revised).toBe(1);
    expect(await db.get('monthly_deliveries/empA_2027-01')).toMatchObject({ revision: 2, signatureStatus: 'CEKA_POTPIS' });
    expect(mails[0].subject).toContain('verzija 2');
    expect((await scheduledMonthly(env, { now, send, mail })).revised).toBe(0);
  });
});

describe('POST /api/mail/test', () => {
  it('active admin gets a test e-mail on own address, once a minute; others refused', async () => {
    const r = await call('POST', '/api/mail/test', { token: await idToken('admin1'), mail });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, to: 'admin1@idss.ba' });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('admin1@idss.ba');
    expect(mails[0].subject).toBe('[ATTENDANCE] Probni e-mail (novembar 2026.)');
    expect(mails[0].html + mails[0].text).not.toMatch(/https?:\/\//); // no web links (DL-026)
    expect((await call('POST', '/api/mail/test', { token: await idToken('admin1'), mail })).status).toBe(429);
    expect((await call('POST', '/api/mail/test', { token: await idToken('empA'), mail })).status).toBe(403);
    expect(mails).toHaveLength(1);
  });
  it('mail not set up → 409', async () => {
    expect((await call('POST', '/api/mail/test', { token: await idToken('admin1') })).status).toBe(409);
  });
});

describe('Resend mailer', () => {
  it('posts one message from the school sender; refuses non-school recipients', async () => {
    const { resendMailer } = await import('../../worker/src/monthly');
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{"id":"x"}', { status: 200 });
    }) as typeof fetch;
    try {
      const m = resendMailer('test-key', 'posiljalac@idss.ba');
      expect(await m({ to: 'ana@idss.ba', subject: 'S', text: 'T', html: '<p>H</p>' })).toBe(true);
      expect(await m({ to: 'ana@example.com', subject: 'S', text: 'T', html: 'H' })).toBe(false);
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('https://api.resend.com/emails');
      expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ from: 'IDSS Attendance <posiljalac@idss.ba>', to: ['ana@idss.ba'], subject: 'S' });
    } finally {
      globalThis.fetch = orig;
    }
  });
});
