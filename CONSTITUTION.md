# CONSTITUTION.md — IDSS Attendance
# Project Constitution under Commander v1.11.0
# Created: 2026-12-15 — Phase B takeover (Claude Code)

> Precedence (Commander CONSTITUTION.md): Commander mindset/process rules first;
> this document wins on project-specific rules; the current sprint document wins
> on scope. The binding source mandates are kept verbatim (private addresses
> redacted) in `docs/mandate/`:
> - `SMP_SYSTEM_MASTER_PROMPT.md` — Phase A build mandate (AI Studio)
> - `PHASE_B_MASTER_INSTRUCTIONS.md` — Phase B production mandate (this phase)

---

## 1. Vision

IDSS Attendance is the official Progressive Web Application that replaces manual
working-time and attendance records at Internationale Deutsche Schule Sarajevo
(IDSS). Staff record arrival, departure and return by scanning a rotating QR code
on an entrance kiosk; the system keeps the statutory daily record, an immutable
event log, corrections with an audit trail, and monthly copy delivery to each
employee.

Decision it supports: production go-live sign-off on Firebase project
`attendance-a35ad` and readiness for internal governance and external labour /
data-protection inspections.

## 2. Legal basis and authoritative data standard

- *Pravilnik o sadržaju i načinu vođenja evidencije o radnicima i drugim licima
  angažovanim na radu* („Službene novine FBiH“, br. 92/16) —
  `docs/reference/pravilnik_evidencije_o_radnicima_92-16.pdf`.
- Law on Personal Data Protection of Bosnia and Herzegovina.
- Authoritative data and reporting standard:
  `docs/reference/IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx` (12 sheets
  `00_UVOD` … `11_SIFRARNIK`; notably the 30-column `03_DNEVNA_EVIDENCIJA`,
  `04_QR_DOGADJAJI`, `09_DOSTAVA_KOPIJA`). Exports match it column for column.

## 3. Users and roles (exhaustive — M-4)

| Role (`UserRole`) | Who | May |
|---|---|---|
| `employee` | teaching, administrative, technical staff, management members and external staff with an `@idss.ba` account | scan QR, read own records and own monthly copies, file correction requests |
| `management` | school management | read all records and reports, mint kiosk QR tokens |
| `admin` | HR / attendance administrator | everything `management` may, plus edit and verify daily records, manage employees, deliver monthly copies |

Person categories (`PersonCategory`): `NASTAVNO_OSOBLJE`, `ADMINISTRATIVNO_OSOBLJE`,
`TEHNICKO_OSOBLJE`, `UPRAVA`, `VANJSKI_SARADNIK`. No other roles or categories
exist; adding one is a change request.

## 4. Business rules (binding)

### 4.1 Authentication (DL-006)
1. `idss.ba` is NOT on Google Workspace. `@idss.ba` staff sign in only with
   Firebase **Email/Password with mandatory e-mail verification** and the
   passwordless **Email Link**. Google Sign-In is never reintroduced for staff.
2. Only verified `@idss.ba` addresses reach any data. No private-address
   exception exists in production (the Phase A exception DL-003 is removed before
   the first push — DL-009).
3. A deactivated account (`/employees/{uid}.active == false`) reads and writes
   nothing, including through the Cloud Functions.

### 4.2 Time and records
1. Timestamps are server-authoritative only: stored as UTC ISO / Firestore server
   time, displayed in `Europe/Sarajevo`. An employee never enters a time manually
   without verification.
2. The working-time category fields have exactly four explicit states:
   `NIJE_PRIMJENJIVO`, `NIJE_UNESENO`, `UNESENO_VERIFICIRANO`,
   `ZAHTIJEVA_POJASNJENJE`. An empty field is never read as `0`.
3. QR event types are `DOLAZAK`, `IZLAZAK`, `POVRATAK`, computed on the server
   against the `Europe/Sarajevo` date key.
4. `qr_events`, `qr_rejected_attempts` and `audit_corrections` are immutable.
   A daily record with `verificationStatus: VERIFICIRANO` is never overwritten by
   an automatic sync.
5. On a camera failure the scanner keeps the automatic background diagnostics.

### 4.3 Visual and UX brand lock
1. Brand colours only: `#000000`, `#E8262C`, `#035EA1`, `#FFCB29`, `#08ABE6`,
   with clean white / light-slate surfaces for legibility.
2. The official logo stays at
   `public/assets/aistudio/IDSS_Logo_RGB_Primarna_verzija_54b4cc05.png`
   (`/assets/aistudio/...` at runtime).
3. Desktop and laptop views are full-bleed (`w-full`); every view works on mobile,
   tablet, Android, iOS, Windows and macOS.

### 4.4 Language
All user-facing UI, errors, reports, e-mail templates and the Terms
(`Uslovi korištenja`), Privacy (`Politika privatnosti`) and Cookies
(`Politika kolačića`) texts are clean Bosnian, Latin script.

### 4.5 Forbidden
1. Secrets (`.env*`, service-account keys, `QR_HMAC_SECRET`) in source control or
   the client bundle — enforced by `.claude/project-guard.config.json`.
2. AI chatbots, assistants or LLM API calls, unless the school owner explicitly
   requests them.
3. `window.alert`, `window.confirm`, `window.open`.

## 5. Phase B Definition of Done (from the mandate)

Phase B is not complete until all of these succeed:
1. `npm run lint` (`tsc --noEmit`) — 0 errors
2. `npm run build` (`vite build`) — 0 errors
3. `npx eslint firestore.rules` — 0 errors
4. Firebase Emulator rules unit tests (12+ scenarios) — 100 % passing
5. `npm audit` — 0 high/critical vulnerabilities
6. Live mobile camera QR scan against `attendance-a35ad` with a real `@idss.ba`
   account (performed by the Director or a staff member — M-24)

## 6. Open institutional decisions (M-4 — never invented)

Recorded in `DECISION_LOG.md` as OPEN; each needs the Director / IDSS management /
legal counsel before go-live:
- (a) archive retention beyond the mandatory 5 years for external workers (Član 5(2));
- (b) whether Član 8(3) normalized teaching forms (`05_NORMIRANI_RAD`) are expanded;
- (c) Član 9(1)–9(2) automatic end-of-day shift closing (e.g. 23:55 Europe/Sarajevo);
- (d) legal validity of electronic Član 14 monthly delivery acknowledgements;
- (e) legal counsel review of the Terms, Privacy and Cookies wording.

## 7. Known limitation (E-4 disclosure)

Deactivating an employee blocks every Firestore read/write and Cloud Function call
immediately (rules and functions read `/employees/{uid}.active` on every request),
but an already-issued Firebase ID token remains cryptographically valid until it
expires (about 1 hour). It grants nothing, because no path trusts the token alone.

---

*Commander v1.11.0 — IDSS123a Organisation — Davor Mulalić*
