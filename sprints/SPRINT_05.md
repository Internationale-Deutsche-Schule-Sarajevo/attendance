# Sprint 05 — Admin centre: statistics and full control

**Status:** PROPOSED (awaiting the Director's approval)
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
7. **Data access** (former S05) — date-range queries and pagination so a full school year loads fast.

## Questions for the Director (business, with proposed defaults)
1. **Deleting.** Default: work-time records are never deleted (legal record-keeping; mistakes
   are fixed by a correction that stays visible in the audit). "Delete a person" = block +
   archive (hidden from lists, records kept). Real deletion only for an account with no records
   at all (e.g. a wrong sign-up).
2. **Who sees statistics.** Default: admin everything; management (pedagoško vodstvo) read-only;
   employees only their own figures.
3. **Late threshold for staff without lessons.** Default: arrival after the start of their
   regime (e.g. 08:00) by 1 minute or more, same rule as teachers.

## Definition of Done
lint 0 · build 0 · guard clean · unit / rules / worker tests green · render test of every new
screen · deploy with the Director's go · lessons file · tag `s05-done`.
