import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { QrValidateRequestSchema, SignedQrTokenSchema } from './src/lib/validation/schemas.ts';

// Local development server only (DL-008): production QR endpoints move to
// Cloud Functions in Sprint 02. Firebase identifiers come from the same
// git-ignored .env.local the Vite client reads (DL-010).
dotenv.config({ path: ['.env.local', '.env'] });

const firebaseConfig = {
  projectId: process.env.VITE_FIREBASE_PROJECT_ID ?? '',
  firestoreDatabaseId: process.env.VITE_FIREBASE_DATABASE_ID ?? '(default)',
};
if (!firebaseConfig.projectId) {
  throw new Error('VITE_FIREBASE_PROJECT_ID is missing — copy .env.example to .env.local and fill it in.');
}

const PORT = 3000;
const QR_TOKEN_TTL_MS = 45_000;
const REPLAY_WINDOW_MS = 10_000;
const ALLOWED_DOMAIN_SUFFIX = '@idss.ba';
const TIMEZONE = 'Europe/Sarajevo';

// Ephemeral fallback only for local dev when QR_HMAC_SECRET env var is unset
const QR_HMAC_SECRET = process.env.QR_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
if (process.env.NODE_ENV === 'production' && !process.env.QR_HMAC_SECRET) {
  console.warn(
    'UPOZORENJE: QR_HMAC_SECRET nije postavljen u produkcijskom okruženju. Koristi se privremeni ključ sesije.',
  );
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  rawIdToken: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache = { certs: {}, expiresAtMs: 0 };
const idempotencyCache = new Map<string, { expiresAtMs: number; response: Record<string, unknown> }>();
const recentEmployeeScanMap = new Map<string, number>();
const usedEmployeeTokens = new Map<string, number>();

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && now < certCache.expiresAtMs && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(8000) },
  );
  if (!resp.ok) {
    throw new Error(`Neuspjelo dohvaćanje Firebase javnih certifikata (${resp.status}).`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Neispravan format autentifikacijskog tokena.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Nepodržan algoritam ili nedostaje ključ tokena.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    // Handle key rotation before max-age expiry
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Nepoznat potpisni certifikat tokena.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValidSig = verifier.verify(certPem, base64UrlDecode(sigB64));
  if (!isValidSig) {
    throw new Error('Potpis autentifikacijskog tokena nije važeći.');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.aud !== firebaseConfig.projectId || payload.iss !== expectedIssuer) {
    throw new Error('Token ne pripada ovom Firebase projektu.');
  }
  if (!payload.exp || payload.exp <= nowSec || !payload.sub || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) {
    throw new Error('Autentifikacijska sesija je istekla.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Neispravno vrijeme izdavanja tokena.');
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error('Email adresa korisnika nije verificirana.');
  }
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!normalizedEmail.endsWith(ALLOWED_DOMAIN_SUFFIX)) {
    throw new Error('Pristup je dozvoljen isključivo za verificirane @idss.ba službene račune.');
  }

  return {
    uid: payload.sub,
    email: normalizedEmail,
    emailVerified: true,
    name: payload.name || normalizedEmail.split('@')[0],
    rawIdToken: token,
  };
}

interface CallerEmployeeProfileStatus {
  exists: boolean;
  role?: string;
  active?: boolean;
}

/**
 * Reads caller's own /employees/{uid} document via Firestore REST API using caller's verified Bearer ID token
 * so server.ts can enforce role & active status without needing Admin SDK service account keys.
 */
async function fetchCallerEmployeeStatus(user: VerifiedFirebaseUser): Promise<CallerEmployeeProfileStatus> {
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${dbId}/documents/employees/${encodeURIComponent(user.uid)}`;
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${user.rawIdToken}`,
    },
    signal: AbortSignal.timeout(5000),
  });
  if (resp.status === 404) {
    return { exists: false };
  }
  if (!resp.ok) {
    throw new Error(`Provjera statusa zaposlenika nije uspjela (${resp.status}).`);
  }
  const doc = (await resp.json()) as {
    fields?: {
      role?: { stringValue?: string };
      active?: { booleanValue?: boolean };
    };
  };
  return {
    exists: true,
    role: doc.fields?.role?.stringValue,
    active: doc.fields?.active?.booleanValue,
  };
}

function signQrPayload(data: { tokenId: string; kioskId: string; issuedAtMs: number; expiresAtMs: number }): string {
  const canonical = `${data.tokenId}|${data.kioskId}|${data.issuedAtMs}|${data.expiresAtMs}`;
  return crypto.createHmac('sha256', QR_HMAC_SECRET).update(canonical).digest('hex');
}

function formatSarajevoTimeParts(date: Date): { dateKey: string; localTimeHHmm: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = get('hour') === '24' ? '00' : get('hour');
  const localTimeHHmm = `${hour}:${get('minute')}`;
  return { dateKey, localTimeHHmm };
}

function pruneReplayCaches(nowMs: number): void {
  for (const [k, v] of idempotencyCache.entries()) {
    if (v.expiresAtMs < nowMs) idempotencyCache.delete(k);
  }
  for (const [k, exp] of usedEmployeeTokens.entries()) {
    if (exp < nowMs) usedEmployeeTokens.delete(k);
  }
  for (const [uid, ts] of recentEmployeeScanMap.entries()) {
    if (nowMs - ts > 60_000) recentEmployeeScanMap.delete(uid);
  }
}

interface AuthedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Nedostaje autorizacijski token.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    req.authUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : 'Neovlašten pristup.' });
  }
}

async function bootstrapServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=(self)');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const now = new Date();
    const { dateKey, localTimeHHmm } = formatSarajevoTimeParts(now);
    res.json({
      ok: true,
      serverTimestampIso: now.toISOString(),
      dateKey,
      localTimeHHmm,
      timezone: TIMEZONE,
    });
  });

  app.get('/api/qr/token', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Korisnik nije autentificiran.' });
      return;
    }

    try {
      const profileStatus = await fetchCallerEmployeeStatus(user);
      const isPrivilegedActive =
        profileStatus.exists &&
        profileStatus.active === true &&
        (profileStatus.role === 'admin' || profileStatus.role === 'management');

      if (!isPrivilegedActive) {
        res.status(403).json({
          error: 'Samo aktivan administrator ili ovlašteni kiosk terminal može generisati ulazni QR kod.',
        });
        return;
      }
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Provjera ovlaštenja kioska nije uspjela.',
      });
      return;
    }

    const kioskIdRaw = typeof req.query.kioskId === 'string' ? req.query.kioskId : 'ULAZ_SKOLA_01';
    const kioskId = /^[a-zA-Z0-9_-]{2,40}$/.test(kioskIdRaw) ? kioskIdRaw : 'ULAZ_SKOLA_01';
    const nowMs = Date.now();
    const expiresAtMs = nowMs + QR_TOKEN_TTL_MS;
    const tokenId = `QR-${crypto.randomBytes(8).toString('hex')}`;
    const sig = signQrPayload({ tokenId, kioskId, issuedAtMs: nowMs, expiresAtMs });
    res.json({
      v: 1,
      tokenId,
      kioskId,
      issuedAtMs: nowMs,
      expiresAtMs,
      sig,
      ttlSeconds: Math.floor(QR_TOKEN_TTL_MS / 1000),
    });
  });

  app.post('/api/qr/validate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsedReq = QrValidateRequestSchema.safeParse(req.body);
    const now = new Date();
    const nowMs = now.getTime();
    const { dateKey, localTimeHHmm } = formatSarajevoTimeParts(now);

    if (!parsedReq.success) {
      res.status(400).json({
        accepted: false,
        reasonCode: 'NEVAZECI_QR',
        reasonMessage: 'QR kod nije važeći.',
        qrTokenRef: 'NEPOZNAT',
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    const { rawQrText, idempotencyKey } = parsedReq.data;
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Korisnik nije autentificiran.' });
      return;
    }

    try {
      const profileStatus = await fetchCallerEmployeeStatus(user);
      if (profileStatus.exists && profileStatus.active === false) {
        res.status(403).json({
          accepted: false,
          reasonCode: 'NEOVLASTEN_RACUN',
          reasonMessage: 'Vaš korisnički račun je deaktiviran. Obratite se administratoru evidencije.',
          qrTokenRef: 'DEAKTIVIRAN_RACUN',
          serverTimestampIso: now.toISOString(),
          dateKey,
          localTimeHHmm,
        });
        return;
      }
    } catch {
      // Allow validation to continue only if transient Firestore REST lookup fails while ID token is valid
    }

    pruneReplayCaches(nowMs);

    const idempKey = `${user.uid}:${idempotencyKey}`;
    const cached = idempotencyCache.get(idempKey);
    if (cached) {
      res.json(cached.response);
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawQrText);
    } catch {
      res.json({
        accepted: false,
        reasonCode: 'NEVAZECI_QR',
        reasonMessage: 'QR kod nije važeći.',
        qrTokenRef: 'NEISPRAVAN_FORMAT',
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    const parsedToken = SignedQrTokenSchema.safeParse(parsedJson);
    if (!parsedToken.success) {
      res.json({
        accepted: false,
        reasonCode: 'NEVAZECI_QR',
        reasonMessage: 'QR kod nije važeći.',
        qrTokenRef: 'NEISPRAVNA_STRUKTURA',
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    const qr = parsedToken.data;
    const expectedSig = signQrPayload({
      tokenId: qr.tokenId,
      kioskId: qr.kioskId,
      issuedAtMs: qr.issuedAtMs,
      expiresAtMs: qr.expiresAtMs,
    });

    const sigBufA = Buffer.from(qr.sig, 'utf8');
    const sigBufB = Buffer.from(expectedSig, 'utf8');
    const sigValid = sigBufA.length === sigBufB.length && crypto.timingSafeEqual(sigBufA, sigBufB);

    if (!sigValid) {
      res.json({
        accepted: false,
        reasonCode: 'NEVAZECI_QR',
        reasonMessage: 'QR kod nije važeći.',
        qrTokenRef: qr.tokenId,
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    if (nowMs > qr.expiresAtMs || qr.issuedAtMs > nowMs + 5000) {
      res.json({
        accepted: false,
        reasonCode: 'ISTEKAO_QR',
        reasonMessage: 'QR kod je istekao. Skenirajte novi kod na ulazu.',
        qrTokenRef: qr.tokenId,
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    const tokenReplayKey = `${user.uid}:${qr.tokenId}`;
    if (usedEmployeeTokens.has(tokenReplayKey)) {
      res.json({
        accepted: false,
        reasonCode: 'DUPLI_SKEN',
        reasonMessage: 'Ovaj QR token ste već iskoristili. Sačekajte sljedeći kod na ekranu.',
        qrTokenRef: qr.tokenId,
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    const lastScanMs = recentEmployeeScanMap.get(user.uid) || 0;
    if (nowMs - lastScanMs < REPLAY_WINDOW_MS) {
      res.json({
        accepted: false,
        reasonCode: 'DUPLI_SKEN',
        reasonMessage: 'Ponovljeni sken u kratkom roku je odbijen. Sačekajte 10 sekundi.',
        qrTokenRef: qr.tokenId,
        serverTimestampIso: now.toISOString(),
        dateKey,
        localTimeHHmm,
      });
      return;
    }

    usedEmployeeTokens.set(tokenReplayKey, qr.expiresAtMs + 5000);
    recentEmployeeScanMap.set(user.uid, nowMs);
    const serverSignature = crypto
      .createHmac('sha256', QR_HMAC_SECRET)
      .update(`${user.uid}|${qr.tokenId}|${now.toISOString()}|${idempotencyKey}`)
      .digest('hex');

    const responseBody = {
      accepted: true,
      qrTokenRef: `${qr.kioskId}:${qr.tokenId}`,
      serverTimestampIso: now.toISOString(),
      dateKey,
      localTimeHHmm,
      serverSignature,
    };

    idempotencyCache.set(idempKey, {
      expiresAtMs: nowMs + 60_000,
      response: responseBody,
    });

    res.json(responseBody);
  });

  if (process.env.NODE_ENV !== 'production') {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (process.env.DISABLE_HMR === 'true' && req.path === '/@vite/client') {
        const chunks: Buffer[] = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        res.write = ((chunk: unknown, ...args: unknown[]) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          return true;
        }) as typeof res.write;
        res.end = ((chunk?: unknown, ...args: unknown[]) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          const raw = Buffer.concat(chunks).toString('utf8');
          const patched = raw
            .replace(
              'await wsTransport.connect(handlers);',
              '/* HMR WebSocket disabled in preview */ return;',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;',
            )
            .replace(
              'wsTransport.send(data);',
              'void data;',
            );
          res.write = origWrite;
          res.end = origEnd;
          res.removeHeader('Content-Length');
          res.setHeader('Content-Length', Buffer.byteLength(patched, 'utf8'));
          return origEnd(patched);
        }) as typeof res.end;
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build nije pronađen.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IDSS Attendance server pokrenut na portu ${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Greška pri pokretanju servera:', err);
  process.exit(1);
});
