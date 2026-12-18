/**
 * Automatic monthly report (S05, DL-024; Director 2026-12-16): "Mjesečni izvještaj se automatski
 * formira i šalje zaposlenom prvog radnog dana u narednom mjesecu."
 *
 * Runs at 07:00 Sarajevo. For each active employee whose working day it is (their own calendar:
 * school, pre-school or staff) and who has no delivery yet for the previous month, it records a
 * delivery (`OVLASTENI_ELEKTRONSKI`, waits for the employee's confirmation in the app), sends a
 * push to the employee's devices and an e-mail through the school's Google Apps Script.
 * Three working days later an unconfirmed report gets one reminder. A correction of that month
 * made after delivery produces a new revision, delivered the same way.
 */
import { sarajevoHHmm } from '../../src/domain/anomalies';
import { computeStats, hoursLabel } from '../../src/domain/statistics';
import { dayControl, displayName } from '../../src/domain/teachingControl';
import { computeAnomaliesForDays, daysOfMonth } from '../../src/features/admin/monthAnomalies';
import type { DailyRecord, EmployeeProfile, QrEventRecord, QrRejectedAttempt, RecordingRegime } from '../../src/types';
import { SERVER_TIME, type Firestore, type Plain } from './firestore';
import { activeAdminTokens, controlEmployee, deliver, loadControl, type PushSender, type TokenDoc } from './push';
import { sarajevoParts } from './qr';

export const MONTHLY_JOB_HOUR = 7;
export const REMINDER_AFTER_WORKING_DAYS = 3;
export const REPORT_LINK = '/?tab=monthly';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export type MailSender = (m: MailMessage) => Promise<boolean>;

export interface MonthlyContext {
  db: Firestore;
  now: () => Date;
  send: PushSender;
  /** Absent when the e-mail script is not set up yet: the report then goes by app + push only. */
  mail?: MailSender;
}

export interface MonthlyJobResult {
  ran: boolean;
  dateKey: string;
  monthKey: string;
  delivered: number;
  revised: number;
  reminded: number;
  mailed: number;
  /** Audit F-03: admins were reminded to download the monthly backup. */
  backupReminded?: boolean;
}

/** Days after which the admins are reminded to download a full backup (audit F-03, DL-029). */
export const BACKUP_REMINDER_DAYS = 30;

/** Once a month at most: push to admins when the last full backup is older than 30 days. */
export async function remindBackup(ctx: MonthlyContext, dateKey: string): Promise<boolean> {
  const status = await ctx.db.get('settings/backup_status');
  const last = Date.parse(String(status?.lastBackupAt ?? ''));
  if (Number.isFinite(last) && ctx.now().getTime() - last < BACKUP_REMINDER_DAYS * 86_400_000) return false;
  try {
    await ctx.db.commit([{ docPath: `push_log/backup-${dateKey.slice(0, 7)}`, mode: 'create', data: { kind: 'BACKUP_REMINDER', sentAt: ctx.now() } }]);
  } catch {
    return false; // already reminded this month
  }
  const { tokens } = await activeAdminTokens(ctx.db);
  await deliver(ctx, tokens, {
    title: 'Attendance: rezervna kopija baze',
    body: 'Prošlo je više od mjesec dana od zadnje rezervne kopije. Otvorite Statistika → Rezervna kopija baze i sačuvajte datoteku na školskom računaru.',
    link: '/?tab=stats',
  });
  return true;
}

/** Apps Script web app (docs/apps-script/MonthlyMail.gs) — the secret proves the caller. */
export function appsScriptMailer(url: string, secret: string): MailSender {
  return async (m) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ secret, ...m }),
      redirect: 'follow',
    }).catch(() => null);
    if (!res?.ok) return false;
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return body.ok === true;
  };
}

/**
 * Resend (same account and verified idss.ba domain as the school's Chronos app). The sender
 * address and the key are Worker secrets, never in source control.
 */
export function resendMailer(apiKey: string, from: string): MailSender {
  return async (m) => {
    if (!/^[a-z0-9._%+-]+@idss\.ba$/.test(m.to)) return false;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `IDSS Attendance <${from}>`, to: [m.to], subject: m.subject, html: m.html }), // HTML only, like Chronos
    }).catch(() => null);
    return Boolean(res?.ok);
  };
}

export function previousMonthKey(dateKey: string): string {
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

function addDays(dateKey: string, n: number): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
export const monthLabel = (monthKey: string) => `${MONTHS[Number(monthKey.slice(5, 7)) - 1]} ${monthKey.slice(0, 4)}.`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

interface PersonMonth {
  name: string;
  summary: Array<[string, string]>;
  days: Array<[string, string, string, string]>;
}

/** The report as e-mail text and HTML. */
// No web links in the e-mail (DL-026): the school mail server silently drops mail that links to
// *.web.app addresses, which are common in phishing. Employees open the installed app.
export function reportMail(to: string, monthKey: string, p: PersonMonth, _appUrl: string, revision: number, reminder: boolean): MailMessage {
  const title = reminder
    ? `Podsjetnik: potvrdite prijem evidencije za ${monthLabel(monthKey)}`
    : revision > 1
      ? `Ispravljena evidencija radnog vremena za ${monthLabel(monthKey)} (verzija ${revision})`
      : `Evidencija radnog vremena za ${monthLabel(monthKey)}`;
  const intro = `Poštovani/a ${p.name},\n\nu nastavku je ${revision > 1 ? 'ispravljena ' : ''}evidencija Vašeg radnog vremena za ${monthLabel(monthKey)} Molimo potvrdite prijem u aplikaciji (Mjesečni izvještaj → Potvrdi prijem izvještaja). Ako uočite grešku, pošaljite zahtjev za ispravku u aplikaciji.`;
  const text = [
    intro,
    '',
    ...p.summary.map(([k, v]) => `${k}: ${v}`),
    '',
    'Datum      Dolazak  Izlazak  Ukupno',
    ...p.days.map((d) => d.join('  ')),
    '',
    'IDSS Attendance — automatska poruka.',
  ].join('\n');
  // Same structure as the school's Chronos e-mails, which reach @idss.ba mailboxes (DL-026).
  const cell = 'padding:8px;';
  const html = `
    <div style="font-family: sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; max-width: 700px;">
      <div style="background-color: #035EA1; padding: 15px; border-radius: 8px 8px 0 0; color: white;">
        <h1 style="margin: 0; font-size: 18px; text-transform: uppercase;">[ATTENDANCE] ${esc(title)}</h1>
      </div>
      <div style="padding: 20px; color: #1f2937;">
        <p>Poštovani/a ${esc(p.name)},</p>
        <p>u nastavku je ${revision > 1 ? 'ispravljena ' : ''}evidencija Vašeg radnog vremena za ${esc(monthLabel(monthKey))}</p>
        <div style="background-color: #f8fafc; padding: 15px; border-radius: 8px; margin: 15px 0; border-left: 4px solid #E30613;">
${p.summary.map(([k, v]) => `          <p style="margin: 0 0 5px 0;"><strong>${esc(k)}:</strong> ${esc(v)}</p>`).join('\n')}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;">
              <th style="${cell}">Datum</th>
              <th style="${cell}">Dolazak</th>
              <th style="${cell}">Izlazak</th>
              <th style="${cell}">Ukupno</th>
            </tr>
          </thead>
          <tbody>${p.days.map((d) => `<tr>${d.map((c) => `<td style="${cell}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
        <p>Molimo Vas da prijem potvrdite u aplikaciji IDSS Attendance (Mjesečni izvještaj). Ako uočite grešku, pošaljite zahtjev za ispravku u aplikaciji.</p>
        <p style="margin-top: 20px; font-size: 11px; color: #94a3b8;">Automatski mjesečni izvještaj — IDSS Attendance, Sarajevo.</p>
      </div>
    </div>`;
  return { to, subject: `[ATTENDANCE] ${title}`, text, html };
}

export async function runMonthlyJob(ctx: MonthlyContext, opts: { force?: boolean; appUrl?: string } = {}): Promise<MonthlyJobResult> {
  const now = ctx.now();
  const { dateKey, localTimeHHmm } = sarajevoParts(now);
  const monthKey = previousMonthKey(dateKey);
  const result: MonthlyJobResult = { ran: false, dateKey, monthKey, delivered: 0, revised: 0, reminded: 0, mailed: 0 };
  if (!opts.force && Number(localTimeHHmm.slice(0, 2)) !== MONTHLY_JOB_HOUR) return result;
  result.ran = true;
  result.backupReminded = await remindBackup(ctx, dateKey).catch(() => false);
  const db = ctx.db;
  const appUrl = `${opts.appUrl ?? 'https://attendance-a35ad.web.app'}${REPORT_LINK}`;

  const monthStart = `${monthKey}-01`;
  const monthEnd = daysOfMonth(monthKey, '9999-12-31').at(-1) as string;
  const [{ employees, regimes, sources }, events, records, rejected, deliveriesPrev, corrections] = await Promise.all([
    loadControl(db, [...new Set([Number(monthKey.slice(0, 4)), Number(dateKey.slice(0, 4))])]),
    db.queryRange('qr_events', 'dateKey', monthStart, monthEnd, {}, 20000),
    db.queryRange('daily_records', 'dateKey', monthStart, monthEnd, {}, 10000),
    db.queryRange('qr_rejected_attempts', 'dateKey', monthStart, monthEnd, {}, 10000),
    db.queryEquals('monthly_deliveries', { monthKey }, undefined, 1000),
    db.queryRange('audit_corrections', 'dateKey', monthStart, monthEnd, {}, 5000),
  ]);
  const people = employees.map((e) => ({ ...controlEmployee(e), active: true })) as unknown as EmployeeProfile[];
  const deliveryOf = new Map(deliveriesPrev.map((d) => [String(d.employeeId), d]));
  const isWorkday = (uid: string, d: string) => !dayControl(d, people.filter((p) => p.uid === uid), sources).dayStatusFor?.(uid).dayOff;

  const monthDays = daysOfMonth(monthKey, monthEnd);
  const data = {
    events: events as unknown as QrEventRecord[],
    records: records as unknown as DailyRecord[],
    rejected: rejected as unknown as QrRejectedAttempt[],
  };
  const regs = regimes as unknown as RecordingRegime[];

  const personMonth = (emp: EmployeeProfile): PersonMonth => {
    const mine = {
      events: data.events.filter((e) => e.employeeId === emp.uid),
      records: data.records.filter((r) => r.employeeId === emp.uid),
      rejected: data.rejected.filter((r) => r.employeeId === emp.uid),
    };
    const anomalies = computeAnomaliesForDays(mine, [emp], regs, monthDays, dateKey, sources);
    const [s] = computeStats({ days: monthDays, todayKey: dateKey, employees: [emp], regimes: regs, data: mine, requests: [], anomalies, sources });
    const days: PersonMonth['days'] = [];
    for (const d of monthDays) {
      const evs = mine.events.filter((e) => e.dateKey === d).sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));
      const rec = mine.records.find((r) => r.dateKey === d);
      if (!evs.length && !rec) continue;
      const first = evs.find((e) => e.eventType === 'DOLAZAK');
      const last = [...evs].reverse().find((e) => e.eventType === 'IZLAZAK');
      const span = first && last ? Math.max(0, Date.parse(last.serverTimestampIso) - Date.parse(first.serverTimestampIso)) / 60000 : 0;
      days.push([
        `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`,
        first ? sarajevoHHmm(first.serverTimestampIso) : '—',
        last ? sarajevoHHmm(last.serverTimestampIso) : '—',
        span ? hoursLabel(Math.round(span)) : rec?.absenceSummary ? rec.absenceSummary.slice(0, 40) : '—',
      ]);
    }
    return {
      name: displayName(emp, sources.staff),
      summary: s
        ? [
            ['Radnih dana', String(s.workingDays)],
            ['Dana prisustva', String(s.presentDays)],
            ['Upisano odsustvo (dana)', String(s.absenceDays)],
            ['Evidentirano vrijeme', hoursLabel(s.workedMinutes)],
            ['Kašnjenje', `${s.lateMinutes} min (${s.lateDays} dana)`],
          ]
        : [],
      days,
    };
  };

  const tokensOf = async (uid: string) => (await db.queryEquals('push_tokens', { uid }, undefined, 20)) as unknown as TokenDoc[];
  const notify = async (emp: EmployeeProfile, revision: number, reminder: boolean) => {
    const tokens = await tokensOf(emp.uid);
    await deliver({ db, now: ctx.now, send: ctx.send }, tokens, {
      title: reminder ? 'Podsjetnik: mjesečni izvještaj' : revision > 1 ? 'Ispravljen mjesečni izvještaj' : 'Mjesečni izvještaj je spreman',
      body: reminder
        ? `Molimo potvrdite prijem evidencije za ${monthLabel(monthKey)}`
        : `Evidencija radnog vremena za ${monthLabel(monthKey)} je u aplikaciji. Pregledajte je i potvrdite prijem.`,
      link: REPORT_LINK,
    });
    if (ctx.mail && emp.email) {
      const ok = await ctx.mail(reportMail(emp.email, monthKey, personMonth(emp), appUrl, revision, reminder)).catch(() => false);
      if (ok) result.mailed += 1;
      return ok;
    }
    return false;
  };

  for (const emp of people) {
    if (!isWorkday(emp.uid, dateKey)) continue;
    const existing = deliveryOf.get(emp.uid);
    const deliveryId = `${emp.uid}_${monthKey}`;

    if (!existing) {
      // First working day of this person in the new month (or the first run after a missed one).
      const fields: Record<string, Plain> = {
        deliveryId,
        employeeId: emp.uid,
        employeeName: displayName(emp, sources.staff).slice(0, 120),
        monthKey,
        salaryPaymentDate: '',
        deliveryDeadlineDate: '',
        deliveryDate: dateKey,
        deliveryMethod: 'OVLASTENI_ELEKTRONSKI',
        deliveryEvidence: 'Automatski: aplikacija i obavijest',
        signatureStatus: 'CEKA_POTPIS',
        refusalNote: '',
        requestedCopyInMonth: false,
        recordedBy: 'system',
        autoDelivered: true,
        revision: 1,
        deliveredAtIso: now.toISOString(),
        createdAt: SERVER_TIME,
        updatedAt: SERVER_TIME,
      };
      try {
        await db.commit([{ docPath: `monthly_deliveries/${deliveryId}`, mode: 'create', data: fields }]);
      } catch {
        continue; // created meanwhile (e.g. by an admin) — never overwrite
      }
      result.delivered += 1;
      const mailed = await notify(emp, 1, false);
      if (mailed) {
        await db.commit([{ docPath: `monthly_deliveries/${deliveryId}`, mode: 'merge', data: { deliveryEvidence: 'Automatski: aplikacija, obavijest i e-mail', updatedAt: SERVER_TIME } }]);
      }
      continue;
    }
    if (existing.autoDelivered !== true) continue;
    const deliveredAt = String(existing.deliveredAtIso ?? '');
    const revision = Number(existing.revision ?? 1);

    // A correction of that month made after the report went out → corrected revision.
    const corrected = corrections.some((c) => c.employeeId === emp.uid && String(c.serverTimestamp ?? '') > deliveredAt);
    if (corrected) {
      await db.commit([
        {
          docPath: `monthly_deliveries/${deliveryId}`,
          mode: 'merge',
          data: {
            revision: revision + 1,
            deliveredAtIso: now.toISOString(),
            deliveryDate: dateKey,
            signatureStatus: 'CEKA_POTPIS',
            reminderSentAt: '',
            updatedAt: SERVER_TIME,
          },
        },
      ]);
      result.revised += 1;
      await notify(emp, revision + 1, false);
      continue;
    }

    // One reminder after three of the person's working days without confirmation.
    if (existing.signatureStatus === 'CEKA_POTPIS' && !existing.reminderSentAt) {
      let workdays = 0;
      for (let d = addDays(String(existing.deliveryDate), 1); d < dateKey; d = addDays(d, 1)) if (isWorkday(emp.uid, d)) workdays += 1;
      if (workdays >= REMINDER_AFTER_WORKING_DAYS) {
        await db.commit([{ docPath: `monthly_deliveries/${deliveryId}`, mode: 'merge', data: { reminderSentAt: now.toISOString(), updatedAt: SERVER_TIME } }]);
        result.reminded += 1;
        await notify(emp, revision, true);
      }
    }
  }
  return result;
}

/** "Pošalji probni e-mail" (S05): an active admin, to own @idss.ba address only, once a minute. */
export async function sendTestMail(
  ctx: { db: Firestore; now: () => Date; mail?: MailSender },
  uid: string,
  appUrl = 'https://attendance-a35ad.web.app',
): Promise<{ status: number; body: Record<string, unknown> }> {
  const me = await ctx.db.get(`employees/${uid}`);
  if (!me || me.role !== 'admin' || me.active !== true) {
    return { status: 403, body: { error: 'Probni e-mail može poslati samo aktivan administrator.' } };
  }
  if (!ctx.mail) return { status: 409, body: { error: 'E-mail još nije podešen na serveru.' } };
  const email = String(me.email ?? '').toLowerCase();
  const minute = ctx.now().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  try {
    await ctx.db.commit([{ docPath: `push_log/mailtest-${uid}-${minute}`, mode: 'create', data: { kind: 'MAIL_TEST', uid, sentAt: ctx.now() } }]);
  } catch {
    return { status: 429, body: { error: 'Probni e-mail je upravo poslan. Pokušajte za minutu.' } };
  }
  const month = previousMonthKey(sarajevoParts(ctx.now()).dateKey);
  const sample: PersonMonth = {
    name: String(me.fullName ?? email),
    summary: [
      ['Radnih dana', '—'],
      ['Evidentirano vrijeme', '—'],
    ],
    days: [['—', '—', '—', '—']],
  };
  const m = reportMail(email, month, sample, `${appUrl}${REPORT_LINK}`, 1, false);
  const ok = await ctx.mail({ ...m, subject: `[ATTENDANCE] Probni e-mail (${monthLabel(month)})` }).catch(() => false);
  return ok
    ? { status: 200, body: { ok: true, to: email } }
    : { status: 502, body: { error: 'Skripta za e-mail nije prihvatila poruku. Provjerite postavke skripte.' } };
}
