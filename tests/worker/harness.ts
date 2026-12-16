/**
 * Test harness for the QR Worker against the Firestore emulator.
 * Firebase ID tokens are signed at runtime with a throw-away RSA key whose public JWK is
 * served by a fake JWKS (E-29: nothing secret is committed). The clock is controllable.
 */
import { JwksCache } from '../../worker/src/auth';
import { base64UrlEncode, base64UrlEncodeJson, randomHex } from '../../worker/src/crypto';
import { Firestore, SERVER_TIME, type Plain } from '../../worker/src/firestore';
import { handle, type Env } from '../../worker/src/index';
import type { MailSender } from '../../worker/src/monthly';
import type { PushSender } from '../../worker/src/push';

export const PROJECT_ID = 'demo-attendance-worker';
export const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
export const ORIGIN = 'http://localhost:3000';

export const env: Env = {
  FIREBASE_PROJECT_ID: PROJECT_ID,
  FIRESTORE_DATABASE_ID: '(default)',
  ALLOWED_ORIGINS: `${ORIGIN},https://attendance-a35ad.web.app`,
  // Generated per run (E-29: no secret-shaped value is committed).
  QR_HMAC_SECRET: randomHex(32),
  FIRESTORE_EMULATOR_HOST: EMULATOR,
};

export const db = new Firestore({ projectId: PROJECT_ID, databaseId: '(default)', emulatorHost: EMULATOR });

const KID = 'test-key-1';
let signingKey: CryptoKey;
let jwks: JwksCache;

/** Controllable clock (starts on a school morning, 07:30 Sarajevo = 06:30 UTC). */
export const clock = { ms: Date.parse('2026-12-16T06:30:00.000Z') };
export const now = (): Date => new Date(clock.ms);

export async function setupKeys(): Promise<void> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  signingKey = pair.privateKey;
  const pub = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: KID, alg: 'RS256', use: 'sig' };
  const fakeFetch = (async () =>
    new Response(JSON.stringify({ keys: [pub] }), { headers: { 'cache-control': 'max-age=3600' } })) as unknown as typeof fetch;
  jwks = new JwksCache('https://example.invalid/jwks', fakeFetch);
}

interface TokenOpts {
  email?: string;
  verified?: boolean;
  aud?: string;
  iss?: string;
  expOffsetS?: number;
  key?: CryptoKey;
}

/** A Firebase-shaped ID token for `uid`. */
export async function idToken(uid: string, o: TokenOpts = {}): Promise<string> {
  const nowS = Math.floor(clock.ms / 1000);
  const header = { alg: 'RS256', kid: KID, typ: 'JWT' };
  const payload = {
    iss: o.iss ?? `https://securetoken.google.com/${PROJECT_ID}`,
    aud: o.aud ?? PROJECT_ID,
    sub: uid,
    user_id: uid,
    email: o.email ?? `${uid}@idss.ba`,
    email_verified: o.verified ?? true,
    iat: nowS - 10,
    auth_time: nowS - 10,
    exp: nowS + (o.expOffsetS ?? 3600),
  };
  const input = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(payload)}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', o.key ?? signingKey, new TextEncoder().encode(input));
  return `${input}.${base64UrlEncode(sig)}`;
}

/** Calls the Worker like a browser would. */
export async function call(
  method: 'GET' | 'POST',
  path: string,
  opts: { token?: string; body?: unknown; origin?: string; send?: PushSender; mail?: MailSender } = {},
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const headers: Record<string, string> = { Origin: opts.origin ?? ORIGIN };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handle(
    new Request(`https://qr.test${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    env,
    { jwks, now, send: opts.send, mail: opts.mail },
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, headers: res.headers };
}

/** Deletes every document in the emulator database. */
export async function clearEmulator(): Promise<void> {
  await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
    method: 'DELETE',
  });
}

export async function seed(path: string, data: Record<string, Plain>): Promise<void> {
  await db.commit([{ docPath: path, mode: 'set', data }]);
}

export async function seedEmployee(uid: string, overrides: Record<string, Plain> = {}): Promise<void> {
  await seed(`employees/${uid}`, {
    uid,
    email: `${uid}@idss.ba`,
    fullName: `Zaposlenik ${uid}`,
    personCategory: 'ADMINISTRATIVNO_OSOBLJE',
    role: 'employee',
    recordingRegimeId: 'reg-redovno-08h',
    department: 'Opšti sektor',
    active: true,
    isSynthetic: false,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
    ...overrides,
  });
}

/** Issues a kiosk token as the seeded admin and returns the raw QR text. */
export async function kioskQr(): Promise<string> {
  const r = await call('GET', '/api/qr/token', { token: await idToken('admin1') });
  if (r.status !== 200) throw new Error(`kiosk token failed: ${r.status}`);
  const { ttlSeconds: _ttl, ...qr } = r.body;
  return JSON.stringify(qr);
}

let seq = 0;
/** Scans `rawQrText` as `uid`. */
export async function scan(uid: string, rawQrText: string, idempotencyKey = `idem-${(seq += 1)}-xxxx`) {
  return call('POST', '/api/qr/validate', {
    token: await idToken(uid),
    body: { rawQrText, idempotencyKey, deviceRef: 'test-phone' },
  });
}
