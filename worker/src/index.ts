/**
 * IDSS Attendance QR API — Cloudflare Worker (Sprint 02, DL-018).
 *
 * Routes:  GET  /api/health
 *          GET  /api/qr/token?kioskId=…   (active admin / management)
 *          POST /api/qr/validate          (active @idss.ba employee)
 * Every QR route: authentication (Firebase ID token) → authorisation (profile in the
 * transaction / issue check) → Zod validation (inside `validateScan`). CORS is an allowlist.
 */
import { AuthError, JwksCache, ServiceAccountTokenSource, verifyFirebaseIdToken } from './auth';
import { Firestore } from './firestore';
import { issueKioskToken, sarajevoParts, validateScan, type QrContext } from './qr';

export interface Env {
  FIREBASE_PROJECT_ID: string;
  FIRESTORE_DATABASE_ID?: string;
  /** Comma-separated list of allowed browser origins. */
  ALLOWED_ORIGINS: string;
  /** Secret: HMAC key for kiosk tokens and event signatures. */
  QR_HMAC_SECRET: string;
  /** Secret: service-account key JSON (production). */
  GCP_SERVICE_ACCOUNT_JSON?: string;
  /** Local development / tests only: Firestore emulator host, e.g. 127.0.0.1:8080. */
  FIRESTORE_EMULATOR_HOST?: string;
}

const jwks = new JwksCache();
let tokenSource: ServiceAccountTokenSource | null = null;

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  const h: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

function buildContext(env: Env, now: () => Date): QrContext {
  if (!env.QR_HMAC_SECRET || env.QR_HMAC_SECRET.length < 32) throw new Error('QR_HMAC_SECRET missing or too short');
  let getAccessToken: (() => Promise<string>) | undefined;
  if (!env.FIRESTORE_EMULATOR_HOST) {
    if (!env.GCP_SERVICE_ACCOUNT_JSON) throw new Error('GCP_SERVICE_ACCOUNT_JSON missing');
    tokenSource ??= new ServiceAccountTokenSource(env.GCP_SERVICE_ACCOUNT_JSON);
    const source = tokenSource;
    getAccessToken = () => source.getAccessToken();
  }
  return {
    db: new Firestore({
      projectId: env.FIREBASE_PROJECT_ID,
      databaseId: env.FIRESTORE_DATABASE_ID ?? '(default)',
      emulatorHost: env.FIRESTORE_EMULATOR_HOST,
      getAccessToken,
    }),
    hmacSecret: env.QR_HMAC_SECRET,
    now,
  };
}

/** Test seams: replace Google's keys and the clock. */
export interface HandleOptions {
  jwks?: JwksCache;
  now?: () => Date;
}

/** Handles one request (exported for tests). */
export async function handle(request: Request, env: Env, opts: HandleOptions = {}): Promise<Response> {
  const now = opts.now ?? (() => new Date());
  const url = new URL(request.url);
  const cors = corsHeaders(env, request.headers.get('Origin'));

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (url.pathname === '/api/health' && request.method === 'GET') {
    const t = now();
    return json({ ok: true, serverTimestampIso: t.toISOString(), ...sarajevoParts(t), timezone: 'Europe/Sarajevo' }, 200, cors);
  }

  const isToken = url.pathname === '/api/qr/token' && request.method === 'GET';
  const isValidate = url.pathname === '/api/qr/validate' && request.method === 'POST';
  if (!isToken && !isValidate) return json({ error: 'Nije pronađeno.' }, 404, cors);

  try {
    const bearer = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!bearer) throw new AuthError('Korisnik nije autentificiran.', 401);
    const user = await verifyFirebaseIdToken(bearer, env.FIREBASE_PROJECT_ID, opts.jwks ?? jwks, now().getTime());
    const ctx = buildContext(env, now);

    if (isToken) {
      const r = await issueKioskToken(ctx, user.uid, url.searchParams.get('kioskId'));
      return json(r.body, r.status, cors);
    }
    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const result = await validateScan(ctx, user.uid, body);
    return json(result, 200, cors);
  } catch (err) {
    if (err instanceof AuthError) return json({ error: err.message }, err.status, cors);
    console.error('qr-api error', err instanceof Error ? err.message : 'unknown');
    return json({ error: 'Evidencija trenutno nije dostupna. Pokušajte ponovo.' }, 503, cors);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
