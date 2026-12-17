# Sprint 05 — Admin centre: statistics and full control

**Status:** APPROVED 2026-12-16 ("Odobravam S05"; proposed answers 1–5 accepted, DL-024)
**Request (Director, 2026-12-16):** "Na panelu admin želim sve moguće korisne informacije,
statistike. Admin ima sve ovlasti (blokirati, odobriti, obrisati, izvesti...)."
**Cost:** 0 (Firebase Spark, Cloudflare Free; no new services). Includes the former S05
(date-range queries and pagination), which the statistics need.

## Already in the app
Block/unblock (account active flag), roles, approve/reject correction requests, month lock,
PDF/Excel reports, audit and QR history, anomaly list, 18:00 push, S04 lesson control.

## Scope
1. **"Danas" live board** — present now, arrived, late (and by how much), not yet arrived,
   on leave/holiday by calendar group, lessons started late today, open requests.
2. **Statistics** for a chosen month / school year, per person, group and whole school:
   punctuality %, total lateness, hours vs. norm, absences, early departures, lessons started
   late per teacher, correction requests (count, approved %), rejected QR scans; trend by month;
   top-10 lists. Charts in brand colours; every figure exportable.
3. **Full control in one place (person card)** — block/unblock, role, group, regime, approve/
   reject requests, force sign-out of devices, resend invitation; every action written to the
   audit log with who/when.
4. **Delete** — see question 1.
5. **Export everything** — Excel and PDF of every table and statistic; one-click full archive
   of a month or school year (Excel workbook + JSON) for safekeeping outside the app.
6. **Staff directory status** — who from the list has not signed up yet; invite reminder text.
7. **Automatic monthly report** (Director, 2026-12-16: "Mjesečni izvještaj se automatski
   formira i šalje zaposlenom prvog radnog dana u narednom mjesecu."). The Worker runs at 07:00
   Sarajevo time; on each person's first working day of the month (by their calendar) it builds
   last month's report, records the delivery in `monthly_deliveries` (method "elektronski, u
   aplikaciji", server timestamp), and sends a push "Vaš mjesečni izvještaj za … je spreman".
   The employee opens it in the app (PDF/print) and confirms receipt with the existing button.
   Admin sees who has not confirmed; reminder push after 3 working days. Cost 0.
8. **Data access** (former S05) — date-range queries and pagination so a full school year loads fast.

## Questions for the Director (business, with proposed defaults)
1. **Deleting.** Default: work-time records are never deleted (legal record-keeping; mistakes
   are fixed by a correction that stays visible in the audit). "Delete a person" = block +
   archive (hidden from lists, records kept). Real deletion only for an account with no records
   at all (e.g. a wrong sign-up).
2. **Who sees statistics.** Default: admin everything; management (pedagoško vodstvo) read-only;
   employees only their own figures.
3. **Late threshold for staff without lessons.** Default: arrival after the start of their
   regime (e.g. 08:00) by 1 minute or more, same rule as teachers.
4. **Monthly report — channel.** Default: in the app + push notification (free, no new
   service; the employee confirms receipt in the app, which is the delivery evidence). E-mail is
   possible at no cost only through a script under the school's own Google account (a one-time
   set-up by the Director); otherwise it needs a paid or third-party mail service.
5. **Monthly report — open correction requests on that day.** Default: the report is sent as the
   records stand; when a correction is approved later, a corrected version is sent automatically
   and the first one stays on record.

## Build status (2026-12-16, DEPLOYED — Director: "Objavi S05")
Deployed 2026-12-16 after the Director's go. Read-back: rules identical to commit (31,110 chars);
Worker version 1145b7fc, crons 05/06/16/17 UTC, /api/health 200, /api/admin/person without
token 401; hosting /, /push-sw.js, manifest 200; live bundle contains the new screens; no
secrets in dist. E-mail of the monthly report is off until the Director's step 6.
- "Danas" board on the overview; "Statistika" tab (month / school year / range, groups, top lists,
  Excel / PDF, full archive Excel + JSON); person card from every list (block, unblock, role,
  archive, restore, sign out of all devices, delete only without records, approve / reject,
  action history) via Worker `/api/admin/person`, logged in `admin_actions`.
- Work hours per person (DL-025), lateness and early departure for other staff.
- Automatic monthly report at 07:00 (Worker crons 05:00 / 06:00 UTC): delivery record, push,
  e-mail via Google Apps Script (Director's step 6 in KORACI_DIREKTORA), reminder after 3
  working days, corrected revision after a later correction.
- Employee: notifications for the report, "Moja statistika", revision label.
- Checks: unit 58/58 · rules 328/328 · worker 37/37 · lint 0 · build OK · guard clean · wrangler dry-run OK.
- Not yet: invitation text with copy button (who has not signed in yet); live check of admin
  screens needs the Director's sign-in.

## Post-deploy additions (2026-12-17)
- Worker bde50267: report e-mail via Resend, HTML only in Chronos form, no web links (DL-026).
- Staff directory: invitation box for people on the list without an account. Copy text and
  copy addresses (Bcc). The Director sends it himself from Outlook. Hosting deployed 2026-12-17 (Director: "Objavi"; live bundle index-BKN-biSz.js read back).

## Lessons
- "Delivered" from a mail API only means the receiving server accepted the mail. It does not
  mean the mail reached the mailbox. Check the receiving server's log before changing code.
- Test one mail change at a time and record each attempt (DL-026), so it is clear what was tried.
- Non-interactive `wrangler secret put` fails in an elevated PowerShell. Interactive paste works.

## Open issue (parked)
Monthly report e-mail not delivered to mailboxes although Resend reports "delivered" — see
DL-026 and STATUS. The report itself works in the app and by push.

## Proposed addition (needs the Director's answers): wall QR screen at the entrance
See the message of 2026-12-16 — dedicated wall device account (role `kiosk`, may only show
the QR), full-screen bilingual page with logo and large rotating QR.

## Definition of Done
lint 0 · build 0 · guard clean · unit / rules / worker tests green · render test of every new
screen · deploy with the Director's go · lessons file · tag `s05-done`.
