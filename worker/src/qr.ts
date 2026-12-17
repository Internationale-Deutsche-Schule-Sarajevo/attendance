/**
 * QR trust boundary (Sprint 02): kiosk token issue and scan validation.
 *
 * The server alone decides: the token is genuine (HMAC), not expired, not reused by this
 * employee; the event time (server clock) and type (day sequence); and the daily-record
 * sync. Everything is written in ONE Firestore transaction, with a replay record created
 * under an `exists: false` precondition, so two concurrent scans of one token cannot both
 * succeed. A record that is VERIFICIRANO is never touched.
 *
 * Contention (audit F-02, 2026-12-17): the transaction locks only this person's documents.
 * Today's events are queried OUTSIDE the transaction (a query inside it locked the shared
 * "today" index range, so simultaneous scans of different people aborted each other); the
 * per-person day document `qr_days/{uid}_{dateKey}` is read inside it and serialises one
 * person's scans. Its event list is merged with the query, so nothing is missed.
 */
import {
  computePresenceFromQrEvents,
  createInitialCategoryStates,
  deriveNextQrEventType,
  evaluateDailyCompleteness,
} from '../../src/domain/attendanceLogic';
import { QrValidateRequestSchema, SignedQrTokenSchema } from '../../src/lib/validation/schemas';
import type {
  DailyRecord,
  EmployeeProfile,
  QrEventRecord,
  QrRejectionReasonCode,
  RecordingRegime,
} from '../../src/types';
import { hmacHex, randomHex, timingSafeEqual } from './crypto';
import { Firestore, FirestoreError, SERVER_TIME, type Plain, type Write } from './firestore';

export const QR_TOKEN_TTL_MS = 45_000;
/** A second scan by the same person within this window is refused (double tap). */
export const MIN_SCAN_INTERVAL_MS = 10_000;
/** Audit F-04: at most this many rejected scans per person and day are stored. */
export const MAX_LOGGED_REJECTIONS_PER_DAY = 20;
const TIMEZONE = 'Europe/Sarajevo';
const DEFAULT_KIOSK = 'ULAZ_SKOLA_01';
const MAX_TX_ATTEMPTS = 5;
/** Jittered pause before retrying a contended transaction, so two racing scans do not collide again. */
const retryPause = (attempt: number) => new Promise((r) => setTimeout(r, 40 * attempt + Math.floor(Math.random() * 120)));

export interface QrContext {
  db: Firestore;
  hmacSecret: string;
  now: () => Date;
}

export interface SignedQrToken {
  v: 1;
  tokenId: string;
  kioskId: string;
  issuedAtMs: number;
  expiresAtMs: number;
  sig: string;
}

export interface ValidateResult {
  accepted: boolean;
  reasonCode?: QrRejectionReasonCode;
  reasonMessage?: string;
  eventType?: QrEventRecord['eventType'];
  qrTokenRef: string;
  serverTimestampIso: string;
  dateKey: string;
  localTimeHHmm: string;
}

/** Calendar day and HH:mm in Europe/Sarajevo for a UTC instant. */
export function sarajevoParts(date: Date): { dateKey: string; localTimeHHmm: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { dateKey: `${get('year')}-${get('month')}-${get('day')}`, localTimeHHmm: `${get('hour')}:${get('minute')}` };
}

function canonicalTokenPayload(t: Omit<SignedQrToken, 'v' | 'sig'>): string {
  return `${t.tokenId}|${t.kioskId}|${t.issuedAtMs}|${t.expiresAtMs}`;
}

async function loadProfile(db: Firestore, uid: string, tx?: string): Promise<EmployeeProfile | null> {
  return (await db.get(`employees/${uid}`, tx)) as EmployeeProfile | null;
}

/** Issues a kiosk token; only an active admin or management account may do so. */
export async function issueKioskToken(
  ctx: QrContext,
  uid: string,
  kioskIdRaw: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const profile = await loadProfile(ctx.db, uid);
  if (!profile || profile.active !== true || !['admin', 'management', 'kiosk'].includes(String(profile.role))) {
    return {
      status: 403,
      body: { error: 'Samo aktivan administrator ili ovlašteni kiosk terminal može generisati ulazni QR kod.' },
    };
  }
  const kioskId = kioskIdRaw && /^[a-zA-Z0-9_-]{2,40}$/.test(kioskIdRaw) ? kioskIdRaw : DEFAULT_KIOSK;
  const issuedAtMs = ctx.now().getTime();
  const expiresAtMs = issuedAtMs + QR_TOKEN_TTL_MS;
  const tokenId = `QR-${randomHex(8)}`;
  const sig = await hmacHex(ctx.hmacSecret, canonicalTokenPayload({ tokenId, kioskId, issuedAtMs, expiresAtMs }));
  return {
    status: 200,
    body: { v: 1, tokenId, kioskId, issuedAtMs, expiresAtMs, sig, ttlSeconds: QR_TOKEN_TTL_MS / 1000 },
  };
}

const REASONS: Record<QrRejectionReasonCode, string> = {
  NEVAZECI_QR: 'QR kod nije važeći.',
  ISTEKAO_QR: 'QR kod je istekao. Skenirajte novi kod na ulazu.',
  DUPLI_SKEN: 'Ovaj QR kod ste već iskoristili. Sačekajte sljedeći kod na ekranu.',
  NEVAZECI_SLIJED: 'Nevažeći slijed događaja za današnji dan. Obratite se administratoru.',
  NEOVLASTEN_RACUN: 'Vaš korisnički račun nije aktivan u evidenciji. Obratite se administratoru.',
  MREZNA_GRESKA: 'Evidencija trenutno nije dostupna. Pokušajte ponovo.',
};

/**
 * Validates a scan and, when accepted, records it. Rejections are logged to
 * `qr_rejected_attempts` (best effort) and returned with a Bosnian message.
 */
export async function validateScan(ctx: QrContext, uid: string, rawBody: unknown): Promise<ValidateResult> {
  const now = ctx.now();
  const nowMs = now.getTime();
  const { dateKey, localTimeHHmm } = sarajevoParts(now);
  const base = { serverTimestampIso: now.toISOString(), dateKey, localTimeHHmm };

  const reject = async (code: QrRejectionReasonCode, tokenRef: string, deviceRef: string): Promise<ValidateResult> => {
    await logRejection(ctx, uid, code, tokenRef, deviceRef);
    return { accepted: false, reasonCode: code, reasonMessage: REASONS[code], qrTokenRef: tokenRef, ...base };
  };

  const req = QrValidateRequestSchema.safeParse(rawBody);
  if (!req.success) return reject('NEVAZECI_QR', 'NEPOZNAT', 'NEPOZNAT');
  const { rawQrText, idempotencyKey, deviceRef } = req.data;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawQrText);
  } catch {
    return reject('NEVAZECI_QR', 'NEISPRAVAN_FORMAT', deviceRef);
  }
  const tok = SignedQrTokenSchema.safeParse(parsed);
  if (!tok.success) return reject('NEVAZECI_QR', 'NEISPRAVNA_STRUKTURA', deviceRef);
  const qr = tok.data;

  const expected = await hmacHex(ctx.hmacSecret, canonicalTokenPayload(qr));
  if (!timingSafeEqual(qr.sig, expected)) return reject('NEVAZECI_QR', qr.tokenId, deviceRef);
  if (nowMs > qr.expiresAtMs || qr.issuedAtMs > nowMs + 5000) return reject('ISTEKAO_QR', qr.tokenId, deviceRef);

  for (let attempt = 1; attempt <= MAX_TX_ATTEMPTS; attempt += 1) {
    // Outside the transaction: no lock on the shared "today" range (F-02).
    const queried = (await ctx.db.queryEquals('qr_events', { employeeId: uid, dateKey })) as unknown as QrEventRecord[];
    const tx = await ctx.db.beginTransaction();
    try {
      const outcome = await recordInTransaction(ctx, tx, { uid, qr, idempotencyKey, deviceRef, now, dateKey, queried });
      if (outcome.kind === 'reject') {
        await ctx.db.rollback(tx);
        return reject(outcome.code, qr.tokenId, deviceRef);
      }
      if (outcome.kind === 'replayed') {
        await ctx.db.rollback(tx);
        return { accepted: true, eventType: outcome.eventType, qrTokenRef: `${qr.kioskId}:${qr.tokenId}`, ...outcome.times };
      }
      await ctx.db.commit(outcome.writes, tx);
      return { accepted: true, eventType: outcome.eventType, qrTokenRef: `${qr.kioskId}:${qr.tokenId}`, ...base };
    } catch (err) {
      await ctx.db.rollback(tx);
      const retryable = err instanceof FirestoreError && (err.code === 'ABORTED' || err.status === 409);
      // A lost race on the replay record means the same token was used concurrently.
      if (err instanceof FirestoreError && err.code === 'ALREADY_EXISTS') return reject('DUPLI_SKEN', qr.tokenId, deviceRef);
      if (!retryable || attempt === MAX_TX_ATTEMPTS) return reject('MREZNA_GRESKA', qr.tokenId, deviceRef);
      await retryPause(attempt);
    }
  }
  return reject('MREZNA_GRESKA', qr.tokenId, deviceRef);
}

/** Minimal event shape kept in `qr_days` (all that the day logic reads). */
type DayEvent = Pick<QrEventRecord, 'eventId' | 'eventType' | 'serverTimestampIso'>;

type TxOutcome =
  | { kind: 'reject'; code: QrRejectionReasonCode }
  | { kind: 'replayed'; eventType: QrEventRecord['eventType']; times: Pick<ValidateResult, 'serverTimestampIso' | 'dateKey' | 'localTimeHHmm'> }
  | { kind: 'write'; writes: Write[]; eventType: QrEventRecord['eventType'] };

async function recordInTransaction(
  ctx: QrContext,
  tx: string,
  p: { uid: string; qr: SignedQrToken; idempotencyKey: string; deviceRef: string; now: Date; dateKey: string; queried: QrEventRecord[] },
): Promise<TxOutcome> {
  const { db } = ctx;
  const profile = await loadProfile(db, p.uid, tx);
  // S06: the wall screen account only shows the QR; it never records attendance.
  if (!profile || profile.active !== true || profile.role === 'kiosk') return { kind: 'reject', code: 'NEOVLASTEN_RACUN' };

  const usedId = `${p.uid}_${p.qr.tokenId}`;
  const eventId = `qr_${p.uid}_${p.qr.tokenId}`;
  const used = await db.get(`qr_used_tokens/${usedId}`, tx);
  if (used) {
    // Same request retried (same idempotency key): answer with the original result.
    const prior = (await db.get(`qr_events/${eventId}`, tx)) as QrEventRecord | null;
    if (prior && prior.idempotencyKey === p.idempotencyKey) {
      const parts = sarajevoParts(new Date(prior.serverTimestampIso));
      return { kind: 'replayed', eventType: prior.eventType, times: { serverTimestampIso: prior.serverTimestampIso, ...parts } };
    }
    return { kind: 'reject', code: 'DUPLI_SKEN' };
  }

  // Per-person lock: this person's scans of today, as recorded by this server.
  const dayPath = `qr_days/${p.uid}_${p.dateKey}`;
  const day = (await db.get(dayPath, tx)) as { events?: DayEvent[] } | null;
  const byId = new Map<string, QrEventRecord>();
  for (const e of p.queried) byId.set(e.eventId, e);
  for (const e of day?.events ?? []) if (!byId.has(e.eventId)) byId.set(e.eventId, e as QrEventRecord);
  const today = [...byId.values()];
  today.sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));
  const last = today[today.length - 1];
  if (last && p.now.getTime() - Date.parse(last.serverTimestampIso) < MIN_SCAN_INTERVAL_MS) {
    return { kind: 'reject', code: 'DUPLI_SKEN' };
  }

  const serverTimestampIso = p.now.toISOString();
  const eventType = deriveNextQrEventType(today);
  const serverSignature = await hmacHex(ctx.hmacSecret, `${p.uid}|${p.qr.tokenId}|${serverTimestampIso}|${eventId}`);
  const event: QrEventRecord = {
    eventId,
    employeeId: p.uid,
    employeeName: profile.fullName,
    dateKey: p.dateKey,
    eventType,
    serverTimestampIso,
    qrTokenRef: `${p.qr.kioskId}:${p.qr.tokenId}`,
    validationResult: 'PRIHVACENO',
    deviceRef: p.deviceRef,
    eventSource: 'QR_KOD',
    idempotencyKey: p.idempotencyKey,
    serverSignature,
  };

  const writes: Write[] = [
    {
      docPath: `qr_used_tokens/${usedId}`,
      mode: 'create',
      data: {
        uid: p.uid,
        tokenId: p.qr.tokenId,
        eventId,
        // TTL cleanup (firestore.indexes.json): the record only has to outlive the token.
        expireAt: new Date(p.qr.expiresAtMs + 24 * 3_600_000),
        createdAt: SERVER_TIME,
      },
    },
    {
      docPath: `qr_events/${eventId}`,
      mode: 'create',
      data: { ...(event as unknown as Record<string, Plain>), serverTimestamp: SERVER_TIME, createdAt: SERVER_TIME },
    },
  ];

  const dayEvents: DayEvent[] = [...today, event].map((e) => ({ eventId: e.eventId, eventType: e.eventType, serverTimestampIso: e.serverTimestampIso }));
  writes.push({
    docPath: dayPath,
    mode: 'upsert', // keeps the rejection counter (F-04)
    data: { uid: p.uid, dateKey: p.dateKey, events: dayEvents as unknown as Plain[], updatedAt: SERVER_TIME },
  });

  const dailyWrite = await buildDailyRecordWrite(db, tx, profile, [...today, event], p.dateKey);
  if (dailyWrite) writes.push(dailyWrite);
  return { kind: 'write', writes, eventType };
}

async function buildDailyRecordWrite(
  db: Firestore,
  tx: string,
  profile: EmployeeProfile,
  events: QrEventRecord[],
  dateKey: string,
): Promise<Write | null> {
  const recordId = `${profile.uid}_${dateKey}`;
  const existing = (await db.get(`daily_records/${recordId}`, tx)) as DailyRecord | null;
  if (existing?.verificationStatus === 'VERIFICIRANO') return null;

  const regime = (await db.get(`recording_regimes/${profile.recordingRegimeId}`, tx)) as RecordingRegime | null;
  const presence = computePresenceFromQrEvents(events);
  const categoryStates = existing?.categoryStates ?? createInitialCategoryStates();
  const hasRecordedTotalTime = !presence.sessionOpen && presence.sequenceValid && events.length >= 2;
  const completeness = evaluateDailyCompleteness({
    events,
    regime: regime ?? undefined,
    workStart: presence.firstArrivalHHmm,
    workEnd: presence.lastExitHHmm,
    totalWorkingMinutes: presence.presenceMinutes,
    hasRecordedTotalTime,
    interruptionMinutes: existing?.interruptionMinutes ?? 0,
    fieldWorkMinutes: existing?.fieldWorkMinutes ?? 0,
    standbyMinutes: existing?.standbyMinutes ?? 0,
    categoryStates,
    verificationStatus: existing?.verificationStatus ?? 'NIJE_VERIFICIRANO',
  });
  const timeFields = {
    workStart: presence.firstArrivalHHmm,
    workEnd: presence.lastExitHHmm,
    totalWorkingMinutes: presence.presenceMinutes,
    hasRecordedTotalTime,
    completenessStatus: completeness.status,
    completenessFlags: completeness.flags,
  };

  if (existing) {
    return { docPath: `daily_records/${recordId}`, mode: 'merge', data: { ...timeFields, updatedAt: SERVER_TIME } };
  }
  const record: Omit<DailyRecord, 'entryTimestamp' | 'updatedAt'> = {
    recordId,
    employeeId: profile.uid,
    employeeName: profile.fullName,
    personCategory: profile.personCategory,
    dateKey,
    regimeId: profile.recordingRegimeId,
    ...timeFields,
    interruptionSummary: '',
    interruptionMinutes: 0,
    fieldWorkSummary: '',
    fieldWorkMinutes: 0,
    standbySummary: '',
    standbyMinutes: 0,
    absenceSummary: '',
    categoryStates,
    verificationStatus: 'NIJE_VERIFICIRANO',
    notes: '',
    evidenceRef: '',
    enteredBy: profile.uid,
    enteredByName: profile.fullName,
  };
  return {
    docPath: `daily_records/${recordId}`,
    mode: 'create',
    data: { ...(record as unknown as Record<string, Plain>), entryTimestamp: SERVER_TIME, updatedAt: SERVER_TIME },
  };
}

async function logRejection(
  ctx: QrContext,
  uid: string,
  code: QrRejectionReasonCode,
  tokenRef: string,
  deviceRef: string,
): Promise<void> {
  // Audit F-04: only active employees are logged, at most MAX_LOGGED_REJECTIONS_PER_DAY a day,
  // so a flood of bad scans cannot use up the database's daily write allowance.
  const dateKey = sarajevoParts(ctx.now()).dateKey;
  const dayPath = `qr_days/${uid}_${dateKey}`;
  let logged = 0;
  try {
    const profile = await ctx.db.get(`employees/${uid}`);
    if (!profile || profile.active !== true) return;
    const day = await ctx.db.get(dayPath);
    logged = typeof day?.rejections === 'number' ? day.rejections : 0;
  } catch {
    return;
  }
  if (logged >= MAX_LOGGED_REJECTIONS_PER_DAY) return;
  const attemptId = `rej_${uid}_${ctx.now().getTime()}_${randomHex(3)}`;
  await ctx.db
    .commit([
      { docPath: dayPath, mode: 'upsert', data: { uid, dateKey, rejections: logged + 1 } },
      {
        docPath: `qr_rejected_attempts/${attemptId}`,
        mode: 'create',
        data: {
          attemptId,
          employeeId: uid,
          reasonCode: code,
          reasonMessage: REASONS[code],
          qrTokenRef: tokenRef.slice(0, 128),
          deviceRef: deviceRef.slice(0, 120),
          attemptedAt: SERVER_TIME,
          // S03 (DL-020): lets the daily check count rejected scans per person and day.
          dateKey,
        },
      },
    ])
    .catch(() => undefined);
}
