/**
 * Daily check at 18:00 Sarajevo and admin push (Sprint 03, DL-020).
 * Reads the day's data with the service account, runs the shared checks
 * (src/domain/anomalies.ts) and sends one Firebase Cloud Messaging web push per admin device.
 * The push carries counts only — no names on a lock screen.
 */
import { anomalyPushSummary, detectDayAnomalies, fixedPublicHolidays, PUSH_ANOMALY_CODES } from '../../src/domain/anomalies';
import { PRESCHOOL_CALENDAR_2026_27, SCHOOL_CALENDAR_2026_27, type SchoolCalendar } from '../../src/domain/schoolCalendar';
import { dayControl, DEFAULT_STAFF_END, DEFAULT_STAFF_START, type StaffEntry } from '../../src/domain/teachingControl';
import type { TeacherLink, TimetableVersion } from '../../src/domain/timetable';
import type { DailyRecord, QrEventRecord } from '../../src/types';
import type { Firestore } from './firestore';
import { sarajevoParts } from './qr';

export interface PushMessage {
  title: string;
  body: string;
  /** Path inside the app opened when the notification is tapped. */
  link: string;
}

/** 'gone' = the device token is no longer valid and should be removed. */
export type PushResult = 'ok' | 'gone' | 'error';
export type PushSender = (token: string, message: PushMessage) => Promise<PushResult>;

export interface PushContext {
  db: Firestore;
  now: () => Date;
  send: PushSender;
}

export const DAILY_CHECK_HOUR = 18;
export const ATTENTION_LINK = '/?tab=attention';

/** FCM HTTP v1 sender (production). */
export function fcmSender(projectId: string, getAccessToken: () => Promise<string>, appOrigin: string): PushSender {
  return async (token, message) => {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await getAccessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          webpush: {
            headers: { Urgency: 'high', TTL: '43200' },
            notification: { title: message.title, body: message.body, icon: '/pwa-192x192.png', tag: 'idss-attendance-daily' },
            fcm_options: { link: `${appOrigin}${message.link}` },
            data: { link: message.link },
          },
        },
      }),
    });
    if (res.ok) return 'ok';
    if (res.status === 404 || res.status === 410) return 'gone';
    const text = await res.text().catch(() => '');
    return /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT.*token/i.test(text) ? 'gone' : 'error';
  };
}

export interface TokenDoc {
  tokenId: string;
  uid: string;
  token: string;
}

export async function activeAdminTokens(db: Firestore): Promise<{ admins: Set<string>; tokens: TokenDoc[] }> {
  const admins = new Set(
    (await db.queryEquals('employees', { role: 'admin', active: true }, undefined, 100)).map((e) => String(e.uid)),
  );
  const tokens = ((await db.queryEquals('push_tokens', {}, undefined, 500)) as unknown as TokenDoc[]).filter((t) =>
    admins.has(t.uid),
  );
  return { admins, tokens };
}

export async function deliver(ctx: PushContext, tokens: TokenDoc[], message: PushMessage): Promise<{ sent: number; removed: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  for (const t of tokens) {
    const r = await ctx.send(t.token, message).catch((): PushResult => 'error');
    if (r === 'ok') sent += 1;
    else if (r === 'gone') gone.push(`push_tokens/${t.tokenId}`);
    else failed += 1;
  }
  await ctx.db.deleteDocs(gone).catch(() => undefined);
  return { sent, removed: gone.length, failed };
}

/** Employee as the shared checks see it. */
export function controlEmployee(e: Record<string, unknown>) {
  return {
    uid: String(e.uid),
    fullName: String(e.fullName ?? e.uid),
    email: String(e.email ?? ''),
    personCategory: String(e.personCategory ?? ''),
    recordingRegimeId: String(e.recordingRegimeId ?? ''),
  };
}

/**
 * Active (not archived) employees, regimes and the calendar/timetable/directory sources the
 * shared checks need (S04/S05). `years`: calendar years whose fixed public holidays apply.
 */
export async function loadControl(db: Firestore, years: number[]) {
  const [allEmployees, regimes, calendar, schoolCal, linksDoc, timetables, preschoolCal, workRules] = await Promise.all([
    db.queryEquals('employees', { active: true }, undefined, 500),
    db.queryEquals('recording_regimes', {}, undefined, 100),
    db.get('settings/calendar'),
    db.get('settings/school_calendar'),
    db.get('settings/teacher_links'),
    db.queryEquals('timetables', {}, undefined, 100),
    db.get('settings/preschool_calendar'),
    db.get('settings/work_rules'),
  ]);
  // The wall screen account (S06) is not staff: never in control, reports or reminders.
  const employees = allEmployees.filter((e) => e.archived !== true && e.role !== 'kiosk');
  const stored = Array.isArray(calendar?.nonWorkingDays) ? (calendar?.nonWorkingDays as unknown[]) : [];
  const nonWorkingDays = new Set([
    ...stored.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)),
    ...years.flatMap((y) => fixedPublicHolidays(y)),
  ]);
  const hhmm = (v: unknown, dflt: string) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : dflt);
  const sources = {
    calendar: (schoolCal as unknown as SchoolCalendar | null) ?? SCHOOL_CALENDAR_2026_27,
    preschoolCalendar: (preschoolCal as unknown as SchoolCalendar | null) ?? PRESCHOOL_CALENDAR_2026_27,
    legacyNonWorking: nonWorkingDays,
    timetables: timetables as unknown as TimetableVersion[],
    links: (Array.isArray(linksDoc?.links) ? linksDoc.links : []) as TeacherLink[],
    staff: (Array.isArray(linksDoc?.staff) ? linksDoc.staff : []) as StaffEntry[],
    staffStart: hhmm(workRules?.staffStartTime, DEFAULT_STAFF_START),
    staffEnd: hhmm(workRules?.staffEndTime, DEFAULT_STAFF_END),
    fixedRegimes: new Set(regimes.filter((r) => r.regimeType === 'REDOVNO').map((r) => String(r.regimeId))),
  };
  return { employees, regimes, sources, nonWorkingDays };
}

export interface DailyCheckResult {
  ran: boolean;
  dateKey: string;
  /** Problems covered by the push (the five DL-020 checks). */
  anomalies: number;
  sent: number;
  removed: number;
  failed: number;
}

/**
 * Runs the five checks for today. Cron fires at 16:00 and 17:00 UTC; only the run that is
 * 18:00 in Sarajevo (summer or winter time) does the work.
 */
export async function runDailyCheck(ctx: PushContext, opts: { force?: boolean } = {}): Promise<DailyCheckResult> {
  const now = ctx.now();
  const { dateKey, localTimeHHmm } = sarajevoParts(now);
  const empty = { dateKey, anomalies: 0, sent: 0, removed: 0, failed: 0 };
  if (!opts.force && Number(localTimeHHmm.slice(0, 2)) !== DAILY_CHECK_HOUR) return { ran: false, ...empty };

  const db = ctx.db;
  const [{ employees, regimes, sources, nonWorkingDays }, events, records, rejected] = await Promise.all([
    loadControl(db, [Number(dateKey.slice(0, 4))]),
    db.queryEquals('qr_events', { dateKey }, undefined, 2000),
    db.queryEquals('daily_records', { dateKey }, undefined, 1000),
    db.queryEquals('qr_rejected_attempts', { dateKey }, undefined, 2000),
  ]);
  const requiresQr = new Map(regimes.map((r) => [String(r.regimeId), r.requiresQrPresence !== false]));

  const control = dayControl(dateKey, employees.map(controlEmployee), sources);

  const anomalies = detectDayAnomalies({
    dateKey,
    employees: employees.map((e) => ({
      uid: String(e.uid),
      fullName: String(e.fullName ?? e.uid),
      active: e.active === true,
      requiresQr: requiresQr.get(String(e.recordingRegimeId)) ?? true,
    })),
    events: events as unknown as QrEventRecord[],
    rejected: rejected.map((r) => ({ employeeId: String(r.employeeId) })),
    records: records as unknown as DailyRecord[],
    dayOver: true,
    nonWorkingDays,
    ...control,
  });
  const summary = anomalyPushSummary(anomalies);
  if (!summary) return { ran: true, ...empty };

  const { tokens } = await activeAdminTokens(db);
  const delivery = await deliver(ctx, tokens, { ...summary, link: ATTENTION_LINK });
  const relevant = anomalies.filter((a) => PUSH_ANOMALY_CODES.includes(a.code)).length;
  return { ran: true, dateKey, anomalies: relevant, ...delivery };
}

/** "Pošalji probnu obavijest": active admins only, to their own devices. */
export async function sendTestPush(ctx: PushContext, uid: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const { admins, tokens } = await activeAdminTokens(ctx.db);
  if (!admins.has(uid)) return { status: 403, body: { error: 'Probnu obavijest može poslati samo aktivan administrator.' } };
  const own = tokens.filter((t) => t.uid === uid);
  if (own.length === 0) return { status: 409, body: { error: 'Obavijesti na ovom računu još nisu uključene ni na jednom uređaju.' } };
  const r = await deliver(ctx, own, {
    title: 'Attendance: probna obavijest',
    body: 'Obavijesti rade. Svaki dan u 18:00 javljamo samo ako nešto traži pažnju.',
    link: ATTENTION_LINK,
  });
  return { status: 200, body: { devices: own.length, ...r } };
}

/**
 * "Pošalji zahtjev administratoru": tells active admins that a correction request arrived
 * (Director, 2026-12-16). Only the request's own author can trigger it, only for a fresh
 * request, and only once per request (push_log is create-only). No names in the push.
 */
export async function notifyCorrectionRequest(
  ctx: PushContext,
  uid: string,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const requestId = (body as { requestId?: unknown } | null)?.requestId;
  if (typeof requestId !== 'string' || !/^(req-[a-z0-9-]{5,60}|[A-Za-z0-9]{1,128}_\d{4}-\d{2}-\d{2}-[1-3])$/.test(requestId)) {
    return { status: 400, body: { error: 'Neispravan zahtjev.' } };
  }
  const req = await ctx.db.get(`correction_requests/${requestId}`);
  const createdAt = req?.createdAt instanceof Date ? req.createdAt.getTime() : Date.parse(String(req?.createdAt ?? ''));
  if (!req || req.employeeId !== uid || req.status !== 'PODNESEN' || !(ctx.now().getTime() - createdAt < 15 * 60_000)) {
    return { status: 404, body: { error: 'Zahtjev nije pronađen.' } };
  }
  try {
    await ctx.db.commit([
      { docPath: `push_log/${requestId}`, mode: 'create', data: { kind: 'CORRECTION_REQUEST', uid, sentAt: ctx.now() } },
    ]);
  } catch {
    return { status: 200, body: { alreadyNotified: true } };
  }
  const { tokens } = await activeAdminTokens(ctx.db);
  const d = String(req.dateKey ?? '');
  const r = await deliver(ctx, tokens, {
    title: 'Attendance: novi zahtjev za ispravku',
    body: `Zaposlenik je poslao zahtjev za ispravku evidencije${d.length === 10 ? ` za ${d.slice(8, 10)}.${d.slice(5, 7)}.` : ''}. Otvorite Pregled ustanove.`,
    link: '/?tab=dashboard',
  });
  return { status: 200, body: { devices: tokens.length, ...r } };
}
