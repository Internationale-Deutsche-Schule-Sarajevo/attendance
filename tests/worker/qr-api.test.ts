/**
 * QR Worker end-to-end against the Firestore emulator: authentication, authorisation,
 * token checks, replay, the day sequence, the daily-record sync and the VERIFICIRANO guard.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  clearEmulator,
  clock,
  db,
  env,
  idToken,
  kioskQr,
  scan,
  seed,
  seedEmployee,
  setupKeys,
} from './harness';
import { JwksCache, verifyFirebaseIdToken } from '../../worker/src/auth';
import { SERVER_TIME } from '../../worker/src/firestore';
import type { DailyRecord, QrEventRecord } from '../../src/types';

const MIN = 60_000;
const DAY = '2026-12-16';

beforeAll(setupKeys);
beforeEach(async () => {
  clock.ms = Date.parse('2026-12-16T06:30:00.000Z');
  await clearEmulator();
  await seedEmployee('admin1', { role: 'admin' });
  await seedEmployee('mgmt1', { role: 'management' });
  await seedEmployee('empA');
  await seedEmployee('empB');
  await seedEmployee('gone1', { active: false });
  await seedEmployee('wall1', { role: 'kiosk' });
  await seed('recording_regimes/reg-redovno-08h', {
    regimeId: 'reg-redovno-08h',
    name: 'Redovno radno vrijeme (40h sedmično)',
    regimeType: 'REDOVNO',
    expectedDailyMinutes: 480,
    requiresQrPresence: true,
    effectiveFrom: '2026-01-01',
    effectiveTo: '',
    legalNote: '',
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  });
});

const events = async (uid: string) =>
  (await db.queryEquals('qr_events', { employeeId: uid })) as unknown as QrEventRecord[];
const record = async (uid: string) => (await db.get(`daily_records/${uid}_${DAY}`)) as DailyRecord | null;

describe('health and CORS', () => {
  it('health answers with Sarajevo time', async () => {
    const r = await call('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.body.dateKey).toBe(DAY);
    expect(r.body.localTimeHHmm).toBe('07:30');
  });
  it('echoes only allow-listed origins', async () => {
    expect((await call('GET', '/api/health')).headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect((await call('GET', '/api/health', { origin: 'https://evil.example' })).headers.get('access-control-allow-origin')).toBeNull();
  });
  it('unknown route → 404', async () => {
    expect((await call('GET', '/api/qr/nothing')).status).toBe(404);
  });
});

describe('authentication', () => {
  it('no token → 401', async () => {
    expect((await call('GET', '/api/qr/token')).status).toBe(401);
    expect((await call('POST', '/api/qr/validate', { body: {} })).status).toBe(401);
  });
  it('expired, wrong audience, wrong issuer, garbage, foreign key → 401', async () => {
    const bad = [
      await idToken('empA', { expOffsetS: -3600 }),
      await idToken('empA', { aud: 'other-project' }),
      await idToken('empA', { iss: 'https://securetoken.google.com/other-project' }),
      'abc.def.ghi',
    ];
    const foreign = (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    bad.push(await idToken('admin1', { key: foreign.privateKey }));
    for (const token of bad) expect((await call('GET', '/api/qr/token', { token })).status).toBe(401);
  });
  it('non-@idss.ba, look-alike domain, unverified e-mail → 403', async () => {
    for (const o of [{ email: 'a@example.com' }, { email: 'a@idss.ba.example.com' }, { verified: false }]) {
      expect((await call('GET', '/api/qr/token', { token: await idToken('admin1', o) })).status).toBe(403);
    }
  });
});

describe('kiosk token', () => {
  it('active admin, management and the wall screen account get a signed token; employee and deactivated do not', async () => {
    for (const uid of ['admin1', 'mgmt1', 'wall1']) {
      const r = await call('GET', '/api/qr/token?kioskId=ULAZ_SKOLA_01', { token: await idToken(uid) });
      expect(r.status).toBe(200);
      expect(String(r.body.sig)).toMatch(/^[0-9a-f]{64}$/);
      expect(r.body.ttlSeconds).toBe(45);
    }
    for (const uid of ['empA', 'gone1', 'nobody']) {
      expect((await call('GET', '/api/qr/token', { token: await idToken(uid) })).status).toBe(403);
    }
  });
});

describe('scan validation', () => {
  it('first scan → DOLAZAK written by the server, daily record created, replay record stored', async () => {
    const qr = await kioskQr();
    const r = await scan('empA', qr);
    expect(r.body.accepted).toBe(true);
    expect(r.body.eventType).toBe('DOLAZAK');
    expect(r.body.localTimeHHmm).toBe('07:30');
    const ev = await events('empA');
    expect(ev).toHaveLength(1);
    expect(ev[0].serverTimestampIso).toBe('2026-12-16T06:30:00.000Z');
    expect(ev[0].serverSignature).toMatch(/^[0-9a-f]{64}$/);
    expect(typeof (ev[0] as unknown as Record<string, unknown>).serverTimestamp).toBe('string');
    const rec = await record('empA');
    expect(rec?.workStart).toBe('07:30');
    expect(rec?.verificationStatus).toBe('NIJE_VERIFICIRANO');
    expect(rec?.hasRecordedTotalTime).toBe(false);
  });

  it('same token again → DUPLI_SKEN; same request retried → original answer, one event', async () => {
    const qr = await kioskQr();
    expect((await scan('empA', qr, 'idem-retry-1')).body.accepted).toBe(true);
    const retry = await scan('empA', qr, 'idem-retry-1');
    expect(retry.body.accepted).toBe(true);
    expect(retry.body.eventType).toBe('DOLAZAK');
    const again = await scan('empA', qr, 'idem-other-2');
    expect(again.body.reasonCode).toBe('DUPLI_SKEN');
    expect(await events('empA')).toHaveLength(1);
  });

  it('one token, two employees → both accepted (a token is per person, per scan)', async () => {
    const qr = await kioskQr();
    expect((await scan('empA', qr)).body.accepted).toBe(true);
    expect((await scan('empB', qr)).body.accepted).toBe(true);
  });

  it('a second scan within 10 s on a fresh token → DUPLI_SKEN', async () => {
    expect((await scan('empA', await kioskQr())).body.accepted).toBe(true);
    clock.ms += 5_000;
    expect((await scan('empA', await kioskQr())).body.reasonCode).toBe('DUPLI_SKEN');
  });

  it('two concurrent scans of one token by one person → exactly one accepted', async () => {
    const qr = await kioskQr();
    const results = await Promise.all([scan('empA', qr, 'idem-par-1'), scan('empA', qr, 'idem-par-2')]);
    expect(results.filter((r) => r.body.accepted === true)).toHaveLength(1);
    expect(await events('empA')).toHaveLength(1);
  });

  it('audit F-02: 40 different people scan one QR at the same moment → all 40 recorded', async () => {
    for (let i = 0; i < 40; i += 1) await seedEmployee(`rush${i}`);
    const qr = await kioskQr();
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => scan(`rush${i}`, qr)));
    expect(results.filter((r) => r.body.accepted === true)).toHaveLength(40);
    for (let i = 0; i < 40; i += 1) expect(await events(`rush${i}`)).toHaveLength(1);
  });

  it('audit F-02: an admin alternative entry made earlier still decides the next event type', async () => {
    await seed('qr_events/alt-empA', {
      eventId: 'alt-empA', employeeId: 'empA', employeeName: 'Zaposlenik empA', dateKey: '2026-12-16',
      eventType: 'DOLAZAK', serverTimestampIso: '2026-12-16T06:00:00.000Z', qrTokenRef: 'RUCNO', validationResult: 'PRIHVACENO',
      deviceRef: 'admin', eventSource: 'ALTERNATIVNI_UNOS', idempotencyKey: 'alt-empA-1', serverSignature: 'rucni-unos-admin',
      serverTimestamp: SERVER_TIME, createdAt: SERVER_TIME,
    });
    expect((await scan('empA', await kioskQr())).body.eventType).toBe('IZLAZAK');
  });

  it('expired token → ISTEKAO_QR; tampered → NEVAZECI_QR; junk → NEVAZECI_QR', async () => {
    const qr = await kioskQr();
    clock.ms += 46_000;
    expect((await scan('empA', qr)).body.reasonCode).toBe('ISTEKAO_QR');
    const t = JSON.parse(await kioskQr()) as Record<string, unknown>;
    expect((await scan('empA', JSON.stringify({ ...t, kioskId: 'DRUGI_ULAZ' }))).body.reasonCode).toBe('NEVAZECI_QR');
    expect((await scan('empA', JSON.stringify({ ...t, expiresAtMs: Number(t.expiresAtMs) + 3_600_000 }))).body.reasonCode).toBe('NEVAZECI_QR');
    expect((await scan('empA', 'not json at all')).body.reasonCode).toBe('NEVAZECI_QR');
    expect(await events('empA')).toHaveLength(0);
  });

  it('deactivated or unknown employee → NEOVLASTEN_RACUN, nothing written', async () => {
    const qr = await kioskQr();
    expect((await scan('gone1', qr)).body.reasonCode).toBe('NEOVLASTEN_RACUN');
    expect((await scan('nobody', qr)).body.reasonCode).toBe('NEOVLASTEN_RACUN');
    expect((await scan('wall1', qr)).body.reasonCode).toBe('NEOVLASTEN_RACUN'); // S06: wall screen never records
    expect(await events('wall1')).toHaveLength(0);
    expect(await events('gone1')).toHaveLength(0);
  });

  it('rejections are logged in qr_rejected_attempts', async () => {
    await scan('empA', 'not json at all');
    const logged = await db.queryEquals('qr_rejected_attempts', { employeeId: 'empA' });
    expect(logged).toHaveLength(1);
    expect(logged[0].reasonCode).toBe('NEVAZECI_QR');
  });

  it('audit F-04: at most 20 rejections a day are stored per person; none for an account without a profile', async () => {
    for (let i = 0; i < 25; i += 1) await scan('empA', `junk-scan-${i}`);
    for (let i = 0; i < 5; i += 1) await scan('nobody', `junk-scan-${i}`);
    expect(await db.queryEquals('qr_rejected_attempts', { employeeId: 'empA' }, undefined, 100)).toHaveLength(20);
    expect(await db.queryEquals('qr_rejected_attempts', { employeeId: 'nobody' }, undefined, 100)).toHaveLength(0);
    // The counter does not disturb the day's scans.
    expect((await scan('empA', await kioskQr())).body.eventType).toBe('DOLAZAK');
  });

  it('audit F-04: the per-person rate limit answers 429 before touching the database', async () => {
    let used = 0;
    env.RATE_LIMITER = { limit: async () => ({ success: (used += 1) <= 10 }) };
    try {
      const codes: number[] = [];
      for (let i = 0; i < 12; i += 1) codes.push((await scan('empA', `junk-scan-${i}`)).status);
      expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
      expect(codes.slice(10)).toEqual([429, 429]);
    } finally {
      delete env.RATE_LIMITER;
    }
  });
});

describe('day sequence and daily record', () => {
  it('DOLAZAK → IZLAZAK → POVRATAK → IZLAZAK; presence minutes computed on the server', async () => {
    const types: string[] = [];
    for (const step of [0, 4 * 60, 30, 3 * 60]) {
      clock.ms += step * MIN;
      types.push(String((await scan('empA', await kioskQr())).body.eventType));
    }
    expect(types).toEqual(['DOLAZAK', 'IZLAZAK', 'POVRATAK', 'IZLAZAK']);
    const rec = await record('empA');
    expect(rec?.workStart).toBe('07:30');
    expect(rec?.workEnd).toBe('15:00');
    expect(rec?.totalWorkingMinutes).toBe(7 * 60);
    expect(rec?.hasRecordedTotalTime).toBe(true);
  });

  it('a VERIFICIRANO record is never changed by a scan (the event is still recorded)', async () => {
    await seed(`daily_records/empA_${DAY}`, {
      recordId: `empA_${DAY}`,
      employeeId: 'empA',
      employeeName: 'Zaposlenik empA',
      personCategory: 'ADMINISTRATIVNO_OSOBLJE',
      dateKey: DAY,
      regimeId: 'reg-redovno-08h',
      workStart: '08:00',
      workEnd: '16:00',
      totalWorkingMinutes: 480,
      hasRecordedTotalTime: true,
      interruptionSummary: '',
      interruptionMinutes: 0,
      fieldWorkSummary: '',
      fieldWorkMinutes: 0,
      standbySummary: '',
      standbyMinutes: 0,
      absenceSummary: '',
      categoryStates: {},
      completenessStatus: 'KOMPLETNO',
      completenessFlags: [],
      verificationStatus: 'VERIFICIRANO',
      notes: 'Verificirao administrator',
      evidenceRef: '',
      enteredBy: 'admin1',
      enteredByName: 'Administrator',
      entryTimestamp: SERVER_TIME,
      updatedAt: SERVER_TIME,
    });
    expect((await scan('empA', await kioskQr())).body.accepted).toBe(true);
    const rec = await record('empA');
    expect(rec?.workStart).toBe('08:00');
    expect(rec?.totalWorkingMinutes).toBe(480);
    expect(await events('empA')).toHaveLength(1);
  });
});

describe('audit F-11: key downloads', () => {
  it('junk tokens with unknown key ids trigger at most one key download a minute', async () => {
    let fetches = 0;
    const cache = new JwksCache('https://example.invalid/jwks', (async () => {
      fetches += 1;
      return new Response('{"keys":[]}', { headers: { 'cache-control': 'max-age=3600' } });
    }) as unknown as typeof fetch);
    const h = btoa(JSON.stringify({ alg: 'RS256', kid: 'nope' })).replace(/=+$/, '');
    const t = Date.parse('2026-12-16T06:30:00.000Z');
    for (let i = 0; i < 25; i += 1) await verifyFirebaseIdToken(`${h}.e30.AAAA`, 'p', cache, t + i * 1000).catch(() => undefined);
    expect(fetches).toBe(1);
    await verifyFirebaseIdToken(`${h}.e30.AAAA`, 'p', cache, t + 61_000).catch(() => undefined);
    expect(fetches).toBe(2);
  });
});
