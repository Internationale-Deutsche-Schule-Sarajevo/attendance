/**
 * Identity for the Worker:
 * - verifies Firebase ID tokens (RS256, Google's securetoken JWKS, issuer, audience, expiry,
 *   verified `@idss.ba` e-mail — DL-006);
 * - obtains OAuth access tokens for the Firestore REST API from a service-account key.
 */
import { base64UrlDecode, importPkcs8Pem, signJwtRs256, verifyRs256 } from './crypto';

export const SECURETOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const ALLOWED_DOMAIN_SUFFIX = '@idss.ba';
const CLOCK_SKEW_S = 60;

export interface VerifiedUser {
  uid: string;
  email: string;
  /** When the user signed in (seconds); compared with an admin's "sign out all devices". */
  authTime: number;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status: 401 | 403,
  ) {
    super(message);
  }
}

interface Jwks {
  keys: Array<JsonWebKey & { kid?: string }>;
}

/** Caches Google's JWKS per isolate, honouring Cache-Control max-age. */
export class JwksCache {
  private keys: Jwks | null = null;
  private expiresAtMs = 0;
  private lastRefreshMs = -Infinity;

  constructor(
    private readonly url: string = SECURETOKEN_JWKS_URL,
    private readonly fetchImpl: typeof fetch = fetch.bind(globalThis),
  ) {}

  async get(kid: string, nowMs: number): Promise<JsonWebKey | undefined> {
    // Audit F-11: an unknown key id refreshes at most once a minute (Google rotates keys rarely),
    // so anonymous junk tokens cannot make the Worker download the keys on every request.
    const stale = !this.keys || nowMs >= this.expiresAtMs;
    if (stale || (!this.find(kid) && nowMs - this.lastRefreshMs >= 60_000)) await this.refresh(nowMs);
    return this.find(kid);
  }

  private find(kid: string): JsonWebKey | undefined {
    return this.keys?.keys.find((k) => k.kid === kid);
  }

  private async refresh(nowMs: number): Promise<void> {
    const res = await this.fetchImpl(this.url);
    this.lastRefreshMs = nowMs;
    if (!res.ok) throw new AuthError('Provjera prijave trenutno nije dostupna.', 401);
    this.keys = (await res.json()) as Jwks;
    const maxAge = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1];
    this.expiresAtMs = nowMs + (maxAge ? Number(maxAge) * 1000 : 3_600_000);
  }
}

/** Verifies a Firebase ID token and the institutional-domain rule. */
export async function verifyFirebaseIdToken(
  token: string,
  projectId: string,
  jwks: JwksCache,
  nowMs: number,
): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new AuthError('Neispravan token prijave.', 401);
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  } catch {
    throw new AuthError('Neispravan token prijave.', 401);
  }
  if (header.alg !== 'RS256' || !header.kid) throw new AuthError('Neispravan token prijave.', 401);

  const jwk = await jwks.get(header.kid, nowMs);
  if (!jwk) throw new AuthError('Neispravan token prijave.', 401);
  const ok = await verifyRs256(jwk, `${parts[0]}.${parts[1]}`, base64UrlDecode(parts[2]));
  if (!ok) throw new AuthError('Neispravan token prijave.', 401);

  const nowS = Math.floor(nowMs / 1000);
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const authTime = Number(payload.auth_time);
  if (
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    payload.aud !== projectId ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    !Number.isFinite(exp) ||
    exp + CLOCK_SKEW_S < nowS ||
    !Number.isFinite(iat) ||
    iat - CLOCK_SKEW_S > nowS ||
    !Number.isFinite(authTime) ||
    authTime - CLOCK_SKEW_S > nowS
  ) {
    throw new AuthError('Prijava je istekla ili nije važeća. Prijavite se ponovo.', 401);
  }

  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
  if (payload.email_verified !== true || !email.endsWith(ALLOWED_DOMAIN_SUFFIX)) {
    throw new AuthError('Dozvoljeni su isključivo verificirani službeni računi @idss.ba.', 403);
  }
  return { uid: payload.sub, email, authTime };
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

/** Service-account OAuth token source (Firestore + FCM scopes), cached until shortly before expiry. */
export class ServiceAccountTokenSource {
  private token: string | null = null;
  private expiresAtMs = 0;
  private key: Promise<CryptoKey> | null = null;
  private readonly sa: ServiceAccount;

  constructor(
    serviceAccountJson: string,
    private readonly fetchImpl: typeof fetch = fetch.bind(globalThis),
  ) {
    this.sa = JSON.parse(serviceAccountJson) as ServiceAccount;
    if (!this.sa.client_email || !this.sa.private_key) throw new Error('Invalid service account');
  }

  async getAccessToken(nowMs: number = Date.now()): Promise<string> {
    if (this.token && nowMs < this.expiresAtMs - 60_000) return this.token;
    this.key ??= importPkcs8Pem(this.sa.private_key);
    const tokenUri = this.sa.token_uri ?? 'https://oauth2.googleapis.com/token';
    const nowS = Math.floor(nowMs / 1000);
    const assertion = await signJwtRs256(
      { alg: 'RS256', typ: 'JWT' },
      {
        iss: this.sa.client_email,
        // Firestore + Firebase Cloud Messaging (S03, DL-020).
        scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
        aud: tokenUri,
        iat: nowS,
        exp: nowS + 3600,
      },
      await this.key,
    );
    const res = await this.fetchImpl(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${assertion}`,
    });
    if (!res.ok) throw new Error(`Service-account token request failed: HTTP ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = body.access_token;
    this.expiresAtMs = nowMs + body.expires_in * 1000;
    return this.token;
  }
}
