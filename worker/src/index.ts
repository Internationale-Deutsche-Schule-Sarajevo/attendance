/**
 * IDSS Attendance QR API — Cloudflare Worker (Sprint 02, DL-018).
 *
 * Routes:  GET  /api/health
 *          GET  /api/qr/token?kioskId=…   (active admin / management / wall screen account)
 *          POST /api/qr/validate          (active @idss.ba employee)
 *          POST /api/push/test            (active admin: test push to own devices, S03)
 *          POST /api/push/correction      (author of a fresh correction request → push to admins)
 *          POST /api/mail/test            (active admin: test e-mail to own address — S05)
 *          POST /api/admin/person         (active admin: block, role, archive, sign out, delete — S05)
 * Cron:    daily check at 18:00 Sarajevo → push to admins (S03, DL-020)
 * Every QR route: authentication (Firebase ID token) → authorisation (profile in the
 * transaction / issue check) → Zod validation (inside `validateScan`). CORS is an allowlist.
 */
import { personAction, sessionRevoked } from './admin';
import { appsScriptMailer, resendMailer, runMonthlyJob, sendTestMail, type MailSender } from './monthly';
import { AuthError, JwksCache, ServiceAccountTokenSource, verifyFirebaseIdToken } from './auth';
import { Firestore } from './firestore';
import { fcmSender, notifyCorrectionRequest, runDailyCheck, sendTestPush, type PushSender } from './push';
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
  /** App address opened from a push notification. */
  APP_ORIGIN?: string;
  /** S05: Google Apps Script web app that e-mails monthly reports (school account). */
  MAIL_SCRIPT_URL?: string;
  /** Secret: shared with that script (Script Properties), never in source control. */
  MAIL_SCRIPT_SECRET?: string;
  /** Secret: Resend API key (school account, idss.ba verified) — preferred over the Apps Script. */
  RESEND_API_KEY?: string;
  /** Secret: sender address on idss.ba. */
  RESEND_FROM_EMAIL?: string;
  /** Audit F-04: Cloudflare rate limiter (per signed-in person); absent → no limit. */
  RATE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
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

function accessTokenGetter(env: Env): (() => Promise<string>) | undefined {
  if (env.FIRESTORE_EMULATOR_HOST) return undefined;
  if (!env.GCP_SERVICE_ACCOUNT_JSON) throw new Error('GCP_SERVICE_ACCOUNT_JSON missing');
  tokenSource ??= new ServiceAccountTokenSource(env.GCP_SERVICE_ACCOUNT_JSON);
  const source = tokenSource;
  return () => source.getAccessToken();
}

function pushSender(env: Env): PushSender {
  const get = accessTokenGetter(env);
  if (!get) throw new Error('Push needs the service account (no emulator sender configured)');
  return fcmSender(env.FIREBASE_PROJECT_ID, get, env.APP_ORIGIN ?? 'https://attendance-a35ad.web.app');
}

function buildContext(env: Env, now: () => Date): QrContext {
  if (!env.QR_HMAC_SECRET || env.QR_HMAC_SECRET.length < 32) throw new Error('QR_HMAC_SECRET missing or too short');
  const getAccessToken = accessTokenGetter(env);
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
  /** Replaces Firebase Cloud Messaging (tests). */
  send?: PushSender;
  mail?: MailSender;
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
  const isPushTest = url.pathname === '/api/push/test' && request.method === 'POST';
  const isPushCorrection = url.pathname === '/api/push/correction' && request.method === 'POST';
  const isPerson = url.pathname === '/api/admin/person' && request.method === 'POST';
  const isMailTest = url.pathname === '/api/mail/test' && request.method === 'POST';
  if (!isToken && !isValidate && !isPushTest && !isPushCorrection && !isPerson && !isMailTest) return json({ error: 'Nije pronađeno.' }, 404, cors);

  try {
    const bearer = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!bearer) throw new AuthError('Korisnik nije autentificiran.', 401);
    const user = await verifyFirebaseIdToken(bearer, env.FIREBASE_PROJECT_ID, opts.jwks ?? jwks, now().getTime());
    // Audit F-04: limit each person before any database read.
    if (env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key: user.uid })).success) {
      return json({ error: 'Previše zahtjeva. Sačekajte minutu pa pokušajte ponovo.' }, 429, cors);
    }
    const ctx = buildContext(env, now);
    // S05 (DL-024): a session older than the admin's "sign out all devices" is refused everywhere.
    if (sessionRevoked(await ctx.db.get(`employees/${user.uid}`), user.authTime)) {
      throw new AuthError('Odjavljeni ste sa svih uređaja. Prijavite se ponovo.', 401);
    }
    if (isMailTest) {
      const mail = opts.mail ?? mailSender(env);
      const r = await sendTestMail({ db: ctx.db, now, mail }, user.uid, env.APP_ORIGIN);
      return json(r.body, r.status, cors);
    }
    if (isPerson) {
      let payload: unknown = null;
      try {
        payload = await request.json();
      } catch {
        payload = null;
      }
      const r = await personAction({ db: ctx.db, now }, user.uid, payload);
      return json(r.body, r.status, cors);
    }

    if (isPushTest) {
      const r = await sendTestPush({ db: ctx.db, now, send: opts.send ?? pushSender(env) }, user.uid);
      return json(r.body, r.status, cors);
    }
    if (isPushCorrection) {
      let payload: unknown = null;
      try {
        payload = await request.json();
      } catch {
        payload = null;
      }
      const r = await notifyCorrectionRequest({ db: ctx.db, now, send: opts.send ?? pushSender(env) }, user.uid, payload);
      return json(r.body, r.status, cors);
    }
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

/** Cron entry (exported for tests). */
export async function scheduledCheck(env: Env, opts: { now?: () => Date; send?: PushSender; force?: boolean } = {}) {
  const now = opts.now ?? (() => new Date());
  const ctx = buildContext(env, now);
  return runDailyCheck({ db: ctx.db, now, send: opts.send ?? pushSender(env) }, { force: opts.force });
}

/** 07:00 Sarajevo: monthly reports, reminders and corrected revisions (S05). */
export async function scheduledMonthly(env: Env, opts: { now?: () => Date; send?: PushSender; mail?: MailSender; force?: boolean } = {}) {
  const now = opts.now ?? (() => new Date());
  const ctx = buildContext(env, now);
  const mail = opts.mail ?? mailSender(env);
  return runMonthlyJob({ db: ctx.db, now, send: opts.send ?? pushSender(env), mail }, { force: opts.force, appUrl: env.APP_ORIGIN });
}

/** Resend when configured (idss.ba mail server accepts it), else the Apps Script, else none. */
function mailSender(env: Env): MailSender | undefined {
  if (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) return resendMailer(env.RESEND_API_KEY.trim(), env.RESEND_FROM_EMAIL.trim().replace(/^"|"$/g, ''));
  if (env.MAIL_SCRIPT_URL && env.MAIL_SCRIPT_SECRET) return appsScriptMailer(env.MAIL_SCRIPT_URL, env.MAIL_SCRIPT_SECRET);
  return undefined;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
  async scheduled(_event: unknown, env: Env, execCtx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    execCtx.waitUntil(
      scheduledCheck(env)
        .then((r) => console.log('daily-check', JSON.stringify(r)))
        .catch((err) => console.error('daily-check failed', err instanceof Error ? err.message : 'unknown')),
    );
    execCtx.waitUntil(
      scheduledMonthly(env)
        .then((r) => console.log('monthly-job', JSON.stringify(r)))
        .catch((err) => console.error('monthly-job failed', err instanceof Error ? err.message : 'unknown')),
    );
  },
};
