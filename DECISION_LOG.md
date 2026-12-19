# DECISION_LOG.md — IDSS Attendance

Zapis arhitektonskih i procesnih odluka u skladu sa System Commander v1.11.0 (pravilo M-16).

DL-001 … DL-006 were written in Phase A (Google AI Studio) in Bosnian and are kept
verbatim (private addresses redacted). From DL-007 on (Phase B, Claude Code) entries
are in English per Commander. Status markers: ACCEPTED, OPEN (waits on the Director),
SUPERSEDED.

---

## DL-001 — Odstupanje od podrazumijevanog Commander stacka (M-16)
- **Datum:** 2026-12-15
- **Odluka:** Umjesto podrazumijevanog Commander stacka (Next.js + Supabase + Vercel), aplikacija koristi **React 19 + Vite + Express (`server.ts`) + Firebase (Auth, Firestore, Security Rules)** u skladu sa obavezujućim SMP-om (Sekcija 12) i AI Studio izvršnim okruženjem.
- **Posljedica:** Sva autorizacija i izolacija podataka provode se kroz `firestore.rules` (Eight Pillars), a serverska verifikacija QR tokena kroz `server.ts` u Fazi A.

## DL-002 — Pouzdani QR potpis i serversko vrijeme (Faza A vs. Faza B)
- **Datum:** 2026-12-15
- **Odluka:** U Fazi A (Google AI Studio prototip), dinamički HMAC-SHA256 QR tokeni (`GET /api/qr/token`) i validacija sa autoritativnim UTC vremenom (`POST /api/qr/validate`, uz verifikaciju Firebase ID tokena preko Google javnih x509 certifikata) izvršavaju se u `server.ts`. U Fazi B (Claude Code), ove rute treba prenijeti u **Cloud Functions for Firebase** uz atomski upis direktno iz serverske funkcije i aktivaciju **Firebase App Check**.
- **Rizik / napomena:** `firestore.rules` već sada zahtijevaju `serverTimestamp == request.time`, a `server.ts` sprječava manipulaciju klijentskim satom.

## DL-003 — Inicijalni administrator za Fazu A validaciju
- **Datum:** 2026-12-15
- **Odluka:** Pored institucionalne domene `@idss.ba`, u `firestore.rules`, `server.ts` i `src/lib/firebase/client.ts` privremeno je uključen inicijalni vlasnički račun projekta (`privatni Gmail račun vlasnika (DL-003)`, uz obavezan `email_verified == true`) kako bi vlasnik mogao testirati administrativni dio prije produkcijskog uključivanja isključivo `@idss.ba` računa.
- **Obaveza prije produkcije (Faza B):** Ukloniti izuzetak za `@gmail.com` nakon što se prvom `@idss.ba` administratoru dodijeli `role: "admin"`.

## DL-004 — Verifikacija referentne sveske `IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx`
- **Datum:** 2026-12-15
- **Odluka:** Preuzeta i parsirana sveska `IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx` (12 listova: `00_UVOD` – `11_SIFRARNIK`). Potvrđena je podudarnost modela `daily_records` sa `03_DNEVNA_EVIDENCIJA` (30 kolona), `qr_events` sa `04_QR_DOGADJAJI` i `monthly_deliveries` sa `09_DOSTAVA_KOPIJA`. Zabilježena su otvorena pitanja za Fazu B: Član 9(1)–9(2) (`10_MAPA_PROPISA`: „Potrebna PWA specifikacija“ za dnevni raspored i dnevno zatvaranje), odvojeni obrasci za `01_RADNICI` (24 podatka, izvan opsega Attendance-only PWA osim ako pravna služba drugačije ne odluči), `02_DRUGA_LICA` (11 podataka), `05_NORMIRANI_RAD`, `06_IZDVOJENO_MJESTO`, `07_FLEKSIBILNO_VRIJEME` i `08_PROMJENE`, kao i napomena iz `00_UVOD` da Član 5(2) propisuje min. 5 godina čuvanja za druga lica, dok sam dostavljeni Pravilnik ne propisuje poseban rok čuvanja za sve dnevne evidencije (**NEEDS HUMAN VERIFICATION** — provjeriti opće propise o radu i arhiviranju).

## DL-005 — Pokretanje novog Firebase projekta i priprema primopredaje za ACA (Claude Code)
- **Datum:** 2026-12-15
- **Odluka:** Korisnik je zatražio pokretanje novog Firebase projekta i potpuni tehnički paket za preuzimanje Firebase backend-a od strane ACA (Claude Code). Svi detalji (konfiguracija, baza, pravila, indeksi, migracija `/api/qr/*` u Cloud Functions, tajne i sigurnosne kontrole) dokumentovani su u `HANDOVER_CLAUDE_CODE.md` i ažurirat će se tačnim ID-em novog projekta odmah po završetku `ProvisionFirebase` koraka.

## DL-006 — Autentifikacija `@idss.ba` bez Google Workspace-a (izmjena u odnosu na SMP §6)
- **Datum:** 2026-12-15
- **Odluka:** Korisnik je potvrdio da domena `idss.ba` nije na Google Workspace-u i nema nikakvu vezu sa Google računima, te je prijava zaposlenika sa `@idss.ba` putem Google Sign-In tehnički neizvodiva. Umjesto Google prijave kao glavnog mehanizma za `@idss.ba`, primarni tok u `AuthScreen.tsx` i `App.tsx` prebačen je na **Firebase Email/Lozinka uz obaveznu email verifikaciju** i **jednokratni Email Link bez lozinke** za adrese `@idss.ba`. Google Sign-In ostaje samo kao privremena Faza A testna opcija za vlasnika projekta (`DL-003`).
- **Uslov u Firebase Console:** Pošto AI Studio `ProvisionFirebase` automatski uključuje samo Google Sign-In, administrator novog Firebase projekta mora ručno uključiti **Email/Password** (i po želji **Email link**) pod *Firebase Console → Authentication → Sign-in method*. Ako škola koristi Microsoft 365 za `idss.ba`, u Fazi B je moguće uključiti i Microsoft (`microsoft.com`) OAuth provider.

---

## DL-007 — Repository and working copy (Phase B)
- **Date:** 2026-12-15 — **Status:** ACCEPTED (Director's instruction)
- **Decision:** The canonical repository is
  `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance`, not the Commander
  default `IDSS123a/web-app-attendance`. The whole project is governed by Commander
  v1.11.0 (`github.com/IDSS123a/commander`, automation pinned to tag `v1.11.0`).
- **Working copy:** `C:\Users\WIN11\projects\attendance`, outside OneDrive (file locking
  during emulator runs and builds, warned in the Phase B mandate). The Desktop folder
  stays the read-only Phase A input. The AI Studio export `idss-attendance.zip` and
  `.aistudio/` are not tracked (derived artifacts, E-4).
- **State at decision:** the repository exists, is empty and PUBLIC; the ACA's GitHub
  account `IDSS123a` has READ only. The Director grants write access (S00 owner step).
  Visibility: see DL-013.

## DL-008 — Phase B target architecture
- **Date:** 2026-12-15 — **Status:** ACCEPTED (from the Phase B mandate), billing OPEN
- **Decision:** Firebase project `attendance-a35ad`, Firestore database `(default)`.
  Firebase Hosting serves `dist/`; Cloud Functions v2 (Node 22, TypeScript, region
  `europe-west2` per mandate) serve `/api/qr/token` and `/api/qr/validate` through
  Hosting rewrites and perform every trusted write (`qr_events`,
  `qr_rejected_attempts`, `daily_records` sync) in one Firestore transaction with the
  Admin SDK. `QR_HMAC_SECRET` lives in Secret Manager. App Check (reCAPTCHA Enterprise)
  is enforced on the functions and on Firestore. The Express `server.ts` is retired
  from production. Commander layers (M-5, M-16): functions = Application,
  `functions/src/domain` = Domain, Admin SDK repositories = Infrastructure.
- **Precondition (OPEN, Director):** Cloud Functions and Secret Manager require the
  Firebase **Blaze** (pay-as-you-go) plan on `attendance-a35ad`; App Check with
  reCAPTCHA Enterprise has a free monthly allowance. Expected cost for one school is
  within the free allowances, but billing must be enabled by the owner, with a budget
  alert. To be verified live in the console before S01 (M-4 v1.9.0).
- **Check before S01:** the Firestore location of `attendance-a35ad`; if it is not in
  London (`europe-west2`), the functions follow the Firestore region and this entry is
  amended.

## DL-009 — DL-003 is removed before the first push; first admin promoted in the console
- **Date:** 2026-12-15 — **Status:** ACCEPTED (supersedes the timing in DL-003)
- **Decision:** The private-address bootstrap exception (DL-003) is removed in Sprint 00,
  before anything is pushed, so no private address ever enters the git history. The
  first `@idss.ba` administrator signs up in the app (self-registration creates
  `role: "employee"`, `active: true` per `firestore.rules`), verifies the e-mail, and the
  Director then sets `role: "admin"` on `/employees/{uid}` in the Firebase Console
  (console writes bypass the rules). E-19 rehearsal runs on the emulator first.
- **Why:** the repository is public at decision time and the guard (E-13) forbids private
  addresses in tracked files; promoting in the console needs no code exception at all.

## DL-010 — Firebase web config from environment variables
- **Date:** 2026-12-15 — **Status:** ACCEPTED
- **Decision:** `firebase-applet-config.json` (Phase A sandbox `gen-lang-client-0546140868`)
  is not tracked. The client reads `VITE_FIREBASE_*` variables from the git-ignored
  `.env.local`; `.env.example` lists the names only. Firebase web API keys are not secret
  by design, but GitHub secret scanning flags them and the guard blocks `AIzaSy…` keys;
  App Check and the rules are what protect the project.

## DL-011 — No LLM dependency
- **Date:** 2026-12-15 — **Status:** ACCEPTED (Constitution 4.5.2)
- **Decision:** The AI Studio scaffold carried `@google/genai`, `GEMINI_API_KEY` in
  `.env.example` and `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` in `metadata.json`.
  No source file imports them (checked 2026-12-15). They are removed in Sprint 00.

## DL-012 — Open institutional decisions before go-live
- **Date:** 2026-12-15 — **Status:** DECIDED 2026-12-19 by the Director (see "Decisions" below); (a), (d), (e) wait on the data protection officer
- (a) archive retention beyond the mandatory 5 years for external workers (Član 5(2));
- (b) expansion of Član 8(3) normalized teaching forms (`05_NORMIRANI_RAD`);
- (c) Član 9(1)–9(2) automatic end-of-day shift closing (e.g. Cloud Scheduler 23:55
  Europe/Sarajevo);
- (d) legal validity of electronic Član 14 monthly delivery acknowledgements;
- (e) legal counsel review of `Uslovi korištenja`, `Politika privatnosti`,
  `Politika kolačića` (`src/features/legal/LegalDocumentsModal.tsx`).
- Not needed to start Sprints 00–04; needed before the go-live sprint.
- **Decisions (Director, 2026-12-19):**
  - (a) No automatic deletion; the data protection officer sets the retention period. Monthly
    backup files are kept on the school computer.
  - (b) Not now: presence by QR + timetable stays; revisit after the first month in use.
  - (c) No invented exit time: an unclosed day stays "Nepotpuno", the 18:00 check notifies, the
    person files a correction request or an admin corrects it with an audit entry (current behaviour).
  - (d) Both: in-app confirmation and a signed printed copy kept by the school, until the data
    protection officer / legal counsel confirms the electronic confirmation alone is valid.
  - (e) The three legal texts go to the data protection officer for review (note prepared for the Director).

## DL-013 — Repository visibility and push identity
- **Date:** 2026-12-15 — **Status:** ACCEPTED (Director, 2026-12-15)
- **Decision:** the repository stays **public** during development; `IDSS123a` is NOT
  added as a collaborator ("I do not want access problems during development").
  The ACA pushes with the repository owner's own GitHub account
  (`Internationale-Deutsche-Schule-Sarajevo`), signed into `gh` on this machine by the
  Director once; commits use that account's GitHub noreply address (E-26).
- **Consequence:** everything pushed is public from the first commit. The guard (E-13)
  and the pre-push audit (E-4) are the only barrier: no private address, no key, no
  staff data, ever. Earlier recommendation (private) withdrawn.
- **State 2026-12-15:** the remote holds one commit by the owner (`e160b33`, `a.md`,
  2 bytes, content `#`). The first ACA push builds on it, no force push (M-23).

## DL-014 — Firestore database: `(default)` does not exist yet
- **Date:** 2026-12-15 — **Status:** ACCEPTED as part of Sprint 00 (on approval)
- **Found (CLI, read-only):** `attendance-a35ad` has only one database,
  `ai-studio-systemcommanderp-d550fd68-…` (Enterprise edition, Native mode, `europe-west2`,
  created by AI Studio 2026-12-15 19:51 UTC, delete protection off, PITR off). There is
  no `(default)` database, which the mandate requires.
- **Decision:** Sprint 00 creates `(default)` — Standard edition, Native mode, location
  `europe-west2` (same region as the AI Studio database and the planned functions,
  DL-008), delete protection ON. The AI Studio database is left untouched; deleting it
  is a separate destructive action that needs its own approval (M-4).
- **Also found:** Authentication already has Email/Password and Email link enabled, but
  **Google is enabled too** (contradicts DL-006) and the authorized domains still list
  three AI Studio `*.run.app` hosts; e-mail templates are in English (`defaultLocale: en`).
  Fixed in Sprint 00 (Google off, templates in Bosnian); the AI Studio domains are
  removed before go-live (Sprint 05).
- **Result 2026-12-15 (Identity Toolkit admin API, read back):**
  - Google provider: disabled ✔.
  - Sender display name "IDSS Attendance" on verification, reset and e-mail-change
    templates ✔; `defaultLocale: bs` ✔; client sets `auth.languageCode = 'bs'`.
  - Template **subjects and bodies cannot be edited** on this project: the API answers
    `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED` (or accepts the body and does not store it — read
    back unchanged). Whether Firebase has a Bosnian translation for `bs` is unverified until
    the first real e-mail arrives (Director's sign-up, item 10). If the text is English,
    the fix is a Bosnian body via a custom SMTP sender or the Blaze plan — decided with
    DL-008 before Sprint 02.
  - `(default)` database creation through the API answered 403 "requires billing"; the
    owner creates it in the Firebase Console (free on the Spark plan), Standard edition,
    location `europe-west2`, production mode.
  - **Correction 2026-12-15:** the console also refuses: "Add database — Available with
    an upgrade to the Blaze plan", because the project already holds the AI Studio
    database. "Free on Spark" above was not verified and was wrong (M-4).

## DL-015 — Zero cost only; Blaze is rejected
- **Date:** 2026-12-15 — **Status:** ACCEPTED (Director): "Samo besplatna opcija dolazi u
  obzir. Ako ne može Firebase, nađi drugu bazu koja je besplatna. Ako baš mora, onda Supabase."
- **Supersedes:** the Blaze precondition of DL-008. Order of preference set by the Director:
  Firebase free (Spark) → another free database → Supabase.
- **Verified live (official docs, 2026-12-15):** Cloud Functions deployment requires Blaze
  ("Upgrade your project to the pay-as-you-go Blaze pricing plan…", firebase.google.com/docs/functions;
  every Functions row on firebase.google.com/pricing is "Not applicable" for Spark).
  Firestore, Auth and Hosting have Spark allowances (Firestore Standard 1 GiB; Hosting
  10 GB / 360 MB per day). The docs are silent on whether Spark may create `(default)` once
  the AI Studio database is gone. App Check for web lists only reCAPTCHA Enterprise
  (10,000 assessments/month free); its plan requirement is undocumented — probe before use (E-38).
- **Consequence (ACA decision, M-16):** Firebase stays for Auth, Firestore and Hosting on
  Spark. The trusted QR endpoints (token, validate, transactional writes) move from Cloud
  Functions to a free serverless function on Vercel Hobby (Commander DL-017; the school
  already has a Vercel team), using the Firebase Admin SDK with a service-account key held
  only in Vercel's encrypted environment. Everything else in DL-008 stands (transaction,
  replay store, rules lockdown).
- **Why not Supabase first:** the Director ranks it last; its built-in e-mail sender is
  rate-limited to a few messages per hour on the free tier (staff verification and
  sign-in links need a separate SMTP service), and moving means rewriting the data layer,
  the rules and authentication. Firebase sends these e-mails at no cost.
- **Precondition (OPEN, Director):** free the database slot by deleting the empty AI Studio
  database `ai-studio-systemcommanderp-…` (no collections, seen in the console 2026-12-15),
  then create `(default)`. If Firebase still asks for Blaze after that, this entry falls
  back to Supabase (the Director's stated fallback) and is amended.
- **Result 2026-12-15 (Director approved "Da, obriši je"):** the AI Studio database was
  confirmed empty (`listCollectionIds` → `[]`) and deleted with the CLI. `(default)` was then
  created with the CLI on Spark at no cost: Standard edition, Native mode, `europe-west2`,
  delete protection ENABLED (read back). The free path works; Supabase is not needed.
  Rules dry run: `firestore.rules` compiles.

## DL-016 — The Phase A private account leaves the Firebase project
- **Date:** 2026-12-15 — **Status:** ACCEPTED (Director: "Aplikacija se zove Attendance …
  [the Phase A private account] se ne smije nigdje pojavljivati")
- **Found:** the first real Firebase e-mail (sign-in link to the Director's `@idss.ba`
  address, 2026-12-15 23:19) named the app "<Phase A private Gmail>'s Apps": the project's
  public-facing name (OAuth brand) was set by AI Studio from the Phase A private account.
  IAM read-back: that account is still `roles/owner` of `attendance-a35ad`, next to the
  school Gmail account idsssarajevo.
- **Decision:** public-facing name → "Attendance" (Director, Firebase Console → Project
  settings); support e-mail → the school account; the Phase A private account is removed
  from the project IAM (ACA, on the Director's explicit go — a permission change).
- **Result 2026-12-15:** Director's go ("Da, ukloni ga"). `setIamPolicy` with etag removed the
  account from its one binding (`roles/owner`); read-back: absent; the only human owner is
  the school account idsssarajevo. The public-facing name is the Director's console step.
- **E-mail language:** Firebase sends the `bs` locale text in Latin script with
  Croatian-leaning wording ("e-adresa", "Zahvaljujemo"); body edits are blocked on Spark
  (DL-014). Accepted as is unless the Director objects.



## DL-017 — Rules test tooling
- **Date:** 2026-12-16 — **Status:** ACCEPTED (Sprint 01, approved)
- **Decision:** devDependencies `vitest` 5.1.2 and `@firebase/rules-unit-testing` 6.0.0
  (pinned). The emulator CLI runs as `npx -y firebase-tools@15.40.0` from
  `npm run test:rules`, not as a dependency: installed, it adds a high `tar` advisory and 14
  moderate ones (mandate: `npm audit` 0 high/critical). Tests use the `demo-` project id
  `demo-attendance-rules`, so they cannot reach production. CI job `rules-tests` (JDK 21).
- **Known gaps** G1–G4 are listed in `sprints/SPRINT_01.md` and pinned in
  `tests/rules/known-gaps.test.ts`.

## DL-018 — Correction of DL-015: QR endpoints on Cloudflare Workers Free, not Vercel Hobby
- **Date:** 2026-12-16 — **Status:** ACCEPTED (Director approved Sprint 02)
- **Correction (M-4):** DL-015 chose Vercel Hobby without reading its terms. Vercel Terms
  of Service §4: "You shall only use the Services under a Hobby plan for your personal or
  non-commercial use." A private school's staff system is organisational use, so Hobby is
  not allowed; Pro costs money (Director: zero cost only).
- **Decision:** Cloudflare Workers Free — no commercial-use restriction on its pricing and
  limits pages; 100,000 requests/day (a school day needs a few hundred); 10 ms CPU per
  request, so the Worker uses Web Crypto and the Firestore REST API instead of
  `firebase-admin` (which needs Node and more CPU). Firebase Auth, Firestore and Hosting
  stay on Spark. Supabase stays the last-resort fallback.
- **Secrets:** service-account key and `QR_HMAC_SECRET` only as Cloudflare secrets; never in
  git, logs or the client bundle.
- **Result 2026-12-16:** Cloudflare account of the school Gmail account idsssarajevo (Free plan),
  `wrangler login` by the Director. Worker `idss-attendance-qr` deployed at
  `https://idss-attendance-qr.idss-attendance.workers.dev` (startup 79 ms, 132 KiB gzip).
  Service account `qr-worker@attendance-a35ad` with `roles/datastore.user` only (read back);
  its key and a fresh `QR_HMAC_SECRET` were piped straight into `wrangler secret put` — never
  printed or stored. IAM API enabled for this (free). Live checks: health OK; no token / garbage
  token → 401; CORS echoes only allow-listed origins. First live scans by the Director: DOLAZAK
  and IZLAZAK written by the server (00:13 and 00:14 UTC). Rules lockdown deployed
  2026-12-16T00:20:32Z, read back identical to firestore.rules.

## DL-019 — Verification by exception, month closed in one step

- **Date:** 2026-12-16 · **Status:** ACCEPTED (Director: "Da, prihvatam")
- **Problem:** Verifying every daily record one by one is not workable for ~50 staff.
- **Decision:** A QR-recorded day is valid without an admin click (times come only from the
  QR server, DL-018). The admin handles only days flagged as incomplete or needing
  clarification ("Zahtijeva pažnju" list). At month end one action, "Zaključaj mjesec",
  sets `VERIFICIRANO` on all complete records of that month before the monthly delivery of
  copies; flagged days stay open until resolved. Each lock is written to the audit trail.
- **Scope:** Sprint 03 (with the exports). The four category states and the rule that a
  `VERIFICIRANO` record is never overwritten stay unchanged.

## DL-020 — Push notification to admins when something does not add up

- **Date:** 2026-12-16 · **Status:** ACCEPTED (Director: "Ako nešto nije logično
  onda me sistem obavijesti s push porukom"; checks and 18:00 confirmed: "Da, potvrđujem").
- **Decision:** Firebase Cloud Messaging web push (free) sent by the QR Worker; a Cloudflare
  Cron Trigger (free) runs the checks. No paid service. Push reaches a phone only where the
  app is installed to the home screen (iPhone: iOS 16.4 or later) and notifications are allowed.
- **Proposed checks (daily, 18:00 Sarajevo; recipients: active admins):** arrival without
  departure; working day over 12 h; three or more rejected scans by one person in a day;
  a scan outside 06:00–22:00; a working day with no scan and no recorded absence.
  Each push links to the "Zahtijeva pažnju" list (DL-019).
- **Scope:** Sprint 03, together with DL-019.

## DL-021 — Camera readiness handled by the app on every device

- **Date:** 2026-12-16 · **Status:** ACCEPTED (Director: "Neka svaki uređaj provjerava i
  osigurava da korisnik ima uključenu kameru … Ovo treba podesiti automatski za bilo koji uređaj.")
- **Decision:** The scanner checks camera state itself, asks through the browser's own
  dialog, shows device-specific steps when blocked, resumes automatically once allowed, and
  always offers the photo fallback. A web page cannot grant itself camera access; the
  user's one-time "Dozvoli" per device remains necessary and is stated plainly in the UI.
- **Scope:** Sprint 03.

## DL-022 — Timetable, school calendar and lesson-start control (S04)

**Status:** ACCEPTED 2026-12-16 (Director: "Odobravam S04")
**Context:** The Director wants the admin panel to use the published timetable and the school
calendar for control: a teacher whose first lesson starts at 08:00 and who scans in at 08:01
means the lesson started late; teachers and other staff have different holiday days.
**Decision (proposed answers accepted):**
1. Late = the first arrival scan (HH:mm, Sarajevo) is later than the start minute of the
   teacher's first lesson that day (08:00 lesson, scan 08:01 → 1 min).
2. Autumn, spring and summer holidays: no lessons (no lateness check), but working days for
   everybody; teachers' summer days off are entered by the admin when known.
3. Extra checks on: departure before the end of the last lesson; exit during an own lesson;
   no scan on a day with lessons.
4. "do DD.MM." is inclusive: other staff off 21.12.2026–04.01.2027 (back 05.01.),
   teachers off 21.12.2026–08.01.2027 (back 11.01.).
**How:** the timetable is read from the published page in the admin's browser (the page allows
it), shown as a change list, saved as a dated version only after "Potvrdi"; the calendar is an
editable list of entries with "day off for: all / teachers / other staff". Pure functions are
shared by the app and the Worker's 18:00 check. Cost 0.

## DL-023 — Staff directory and replacement teachers (2026-12-16)
**Status:** ACCEPTED (Director's instructions during S04)
**Context:** the timetable names a teacher who has been replaced; pre-school educators are not
in the timetable but have teachers' holidays; support staff must never be treated as teachers;
the Director supplied names and `@idss.ba` e-mails of all staff.
**Decision:** a staff directory (name, e-mail, group: NASTAVNIK / ODGAJATELJ / PRATECE) kept in
Firestore `settings/teacher_links`, edited by the admin only. Calendar group comes from the
directory; timetable links point to e-mails, so they work before a person signs up. A manual
link marks a replacement. Personal names and e-mails never go into the repository (public, DL-013).

## DL-024 — Admin centre, deleting, statistics access, monthly report (2026-12-16)
**Status:** ACCEPTED ("Odobravam S05", proposed answers accepted)
1. Work-time records are never deleted; mistakes are corrected with an audit trail. "Delete a
   person" = block + archive (records kept). Real deletion only of a profile with no records.
2. Statistics: admin all; management read-only; employees only their own figures.
3. Staff without lessons on a fixed regime are late when they arrive after the school's work
   start (default 08:00, set by the admin) by 1 minute or more.
4. Monthly report: in the app + push, and an e-mail sent by a Google Apps Script under the
   school's own Google account (Director: "Google skripta OK"; one-time set-up by the Director,
   free). The Worker calls the script with a shared secret; the employee's confirmation in the
   app is the delivery evidence.
5. Report sent as records stand on the first working day; a later correction produces a new
   revision automatically, the first stays on record.
**How:** person actions that need the server (sign out all devices, delete, block, role, archive)
go through the QR Worker with the service account and are logged in `admin_actions`; the
monthly report is created by the Worker's 07:00 run. Cost 0.

## DL-025 — Working hours of other staff; teachers free after the last lesson (2026-12-16)
**Status:** ACCEPTED (Director's messages of 2026-12-16)
1. Other staff work 08:00–16:00 unless the directory gives a person own hours. Two people have
   own hours; their names live only in Firestore (`settings/teacher_links.staff[].workStart /
   workEnd`), entered by the Director as a third column ("12:00-16:00") in "Spisak zaposlenih".
2. Arriving after the start → "Kasni dolazak na posao"; leaving before the end → "Odlazak prije
   kraja radnog vremena" (staff only, checked once the day is over).
3. "Nastavnik kada završi svoj posljednji čas slobodan je da ide kući": teachers (and educators)
   have no 8-hour presence norm. Their leaving is checked only against the end of their own last
   lesson (existing S04 check); the statistics norm column counts other staff only.
**How:** `dayControl` returns `workStartBy` / `workEndBy` per person; school default in
`settings/work_rules` (`staffStartTime`, `staffEndTime`), editable on the "Danas" board. Cost 0.

## DL-026 — Monthly report e-mail through Resend, like Chronos (2026-12-17)
**Status:** ACCEPTED (Director: "iskoristi DNS sa projekta Chronos")
The Apps Script e-mail left Google but never reached @idss.ba: idss.ba mail is hosted at
Crohost and its SPF does not allow Google to send for the domain. The school's Chronos app
already sends through Resend with idss.ba verified (DKIM `resend._domainkey`, `send.idss.ba`).
The Worker now prefers Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL` as Worker secrets, set
by the Director himself) and keeps the Apps Script only as a fallback. Recipients limited to
@idss.ba. Cost 0 (Resend free tier: 100 e-mails a day, 3,000 a month).

DL-026 addendum (2026-12-17): sender changed to attendance@idss.ba (Director). Mail from
direktor@idss.ba to direktor@idss.ba sent from outside was accepted by mail.idss.ba (Resend:
delivered) but never reached the mailbox. The address is a Worker secret, not in code.

DL-026 status (2026-12-17): **e-mail delivery NOT SOLVED**, parked by the Director. Tried in
order: Apps Script (Google not in idss.ba SPF), Resend from direktor@ (self-to-self),
Resend from attendance@, no web links, Chronos-identical HTML only. All "delivered" per
Resend, none visible in the mailbox. Next: hosting delivery log for mail.idss.ba.

## DL-027 — Wall screen at the entrance: account with role `kiosk` (2026-12-17)
Director: tablet on the wall at the entrance shows the QR; account "attendance@idss.ba".
- New role `kiosk` ("Zidni ekran (samo QR kod)"), set by the admin in the person card (Worker,
  logged in `admin_actions`). The account signs up like any employee and is then switched.
- It may only request the entrance QR token (`/api/qr/token`). Its scans are refused
  (`NEOVLASTEN_RACUN`). It sees no staff data and no menus: the app opens a full-screen
  bilingual (BS/DE) page with logo, school name, clock and the rotating QR.
- It is not staff: excluded from daily control, statistics, monthly reports and reminders
  (Worker `loadControl`, client lists); it stays visible in the full people list.
- Screen stays on via Screen Wake Lock where supported. On a network error the code retries
  every 5 s and shows a red notice. Sign-out needs two taps, so passers-by cannot end it by accident.
- Zero cost: any Android tablet ≥ 10" with Chrome, Wi-Fi, permanent power.

## DL-028 — One full screen on every device (2026-12-17)
Director: "svi sadržaji = jedan cijeli puni ekran", no scrolling, the most important
information large and visible at once; listed texts removed.
- The app is exactly one screen high (`h-dvh`) on every device; the page itself never scrolls.
  Header, tabs, bottom navigation and legal links always stay in view.
- Employee: home shows name, status, arrival / departure / time in school and a large scan
  button. Monthly and Requests have an inner switch on phones (Zbir | Statistika,
  Novi zahtjev | Moji zahtjevi) instead of stacking.
- Long lists (days of a month, requests, admin tables) move only inside their own framed box:
  they cannot fit on a phone otherwise. The admin menu stays fixed; the selected screen fills the rest.
- Removed: Član 8 note under the scan button, school name next to the logo (logo carries it),
  "IDSS Attendance PWA · Bosanski jezik (latinica)", English names of the legal documents,
  person category on the employee screen, the sign-in "about the system" section.
- Checked with fictional data (`npm run ui-demo`, emulators only) at 360×640, 375×812,
  768×1024, 1280×720 and 1920×1080: page height = screen height in every case.
- Deployed 2026-12-17 (Director: "Objavi"): hosting bundle index-CNRh-yHF.js; read back: new layout present, removed note absent, no emulator code in the build.
- Wall screen fix (2026-12-17, Director's phone screenshot): text overflowed and the buttons covered the QR on a phone with browser bars. The QR is now the largest square that fits the space left (ResizeObserver); short landscape screens get smaller text. Checked at 360x660, 412x780, 800x1280, 1280x800, 1024x600, 740x360, 800x400.
  Deployed 2026-12-17 (Director: "Objavi"): hosting bundle index-BDZQTHBO.js, read back.

## DL-029 — Security audit 2026-12-17: first fixes (QR server)
Director: "Kreni sa sanacijom". The audit report itself stays outside the public repository.
- F-02 morning rush: a scan's transaction now locks only that person's documents. Today's
  events are read before the transaction; the server-only day document `qr_days/{uid}_{date}`
  serialises one person's scans. Emulator: 40 simultaneous people 40/40 (before 0/40).
- F-04 quota: at most 20 stored rejected scans per person and day, none for an account
  without an active profile; Cloudflare rate limit of 10 requests per person per minute
  (binding `RATE_LIMITER`; the Worker runs without it if the binding is missing).
- F-11: an unknown signing-key id refreshes Google's keys at most once a minute.
- F-17: `http://localhost:3000` removed from the production CORS list.
- Rejected by the Director for F-01: accepting scans only from the school's internet address
  (phones at the entrance may not have the school Wi-Fi).
- Not yet published: needs the Director's go (rules + Worker).
- Deployed 2026-12-18 (Director: "Objavi"): rules (read back identical, qr_days server-only), Worker version 6e98fef2 with RATE_LIMITER; CORS read back without localhost. F-01: Director keeps the current wall-QR method (accepted risk). F-03: manual monthly backup chosen.
- F-03 (2026-12-18): full restorable backup (`src/domain/backup.ts`, button "Rezervna kopija baze"), `settings/backup_status`, monthly admin push when older than 30 days, restore script `scripts/restore-backup.ts`. Restore tested on the emulator: backup → wipe → restore → identical (tests/rules/backup.test.ts).
- Deployed 2026-12-18 (Director: "Objavi"): F-03 — rules (read back identical, backup_status), Worker ff107997, hosting assets/index-BKVvg5-3.js.
- Deployed 2026-12-18 (Director: "Objavi"): PWA auto-update (7f3af01), hosting bundle index-CrfeOoFe.js; read back: /, /index.html, /sw.js no-cache.
- F-05/F-08 (2026-12-18): self-registration only as plain employee (category/regime/department fixed, plain name, no self-rename); every admin change of a daily record needs its audit entry in the same batch (lastAuditId), own record included; app path for admin alternative QR entries closed. Audit probes A1a, A2, A3a, A3b now DENIED, all other probes unchanged. Terminology: user-visible "Odlazak" unified to "Izlazak" (Director).
- Deployed 2026-12-18 (Director: "Objavi"): F-05/F-08 + Izlazak wording — rules (read back identical), Worker bd3050c4, hosting assets/index-PQqkTGTL.js.
- F-07/F-12/F-14/F-18 (2026-12-18): another admin cannot be blocked, demoted, archived, deleted or signed out (rules + Worker; owner only via Firebase Console); e-mail immutable in the app; wall screen account cannot file correction requests or register push; Content-Security-Policy (script-src self, connect-src limited to Google APIs, the QR server and github.io timetable). Audit probes A3c, A3d, A3e, A5b, A5c now DENIED. F-19: test addresses must stay @idss.ba (domain checks); owner name only in governance docs — no change.
- Deployed 2026-12-18 (Director: "Objavi"): F-07/F-12/F-14/F-18 — rules (read back identical, isNotKiosk), Worker 3e18227f, hosting assets/index-PQqkTGTL.js; CSP header live; production sign-in page loads with no CSP violation. Signed-in use under CSP not yet verified (needs a real sign-in).
- 2026-12-18: Director confirmed sign-in and daily admin screens work on his phone under the new CSP.
- 2026-12-19 (Director approved F-06, F-15, F-13; F-16 not approved; F-09/F-10 accepted risk — paid plan needed): authorizedDomains now localhost + firebaseapp.com + web.app (read back); browser API key restricted to https://attendance-a35ad.web.app/* and https://attendance-a35ad.firebaseapp.com/* (API Keys API enabled, free; probe: no/foreign referrer PERMISSION_DENIED, own referrer OK); Dependabot alerts on (4 medium, same as audit npm audit).
- F-14 completed (2026-12-19): correction requests at most 3 per person and day (ids <uid>_<date>-1..3), only for the last 62 days; Worker push accepts the new ids. Final audit re-run: all 28 rules probes DENIED; Worker W1 (F-01, accepted risk) the only remaining acceptance; W9 now 409.
- Deployed 2026-12-19 (Director: "Objavi"): F-14 limits — rules (read back identical), Worker a141022e, hosting assets/index-XycfOdev.js.
- 2026-12-19 (Director): privacy policy v1.1 — GDPR principles stated, data protection officer section (name/e-mail/phone from untracked .env.local VITE_DPO_*, not in the public repo), processors (Google Firebase London, Cloudflare, e-mail provider), security measures, full list of rights incl. complaint to the BiH data protection agency.
- Deployed 2026-12-19 (Director: "Objavi"): privacy policy v1.1, hosting assets/index-D_NUgBto.js (read back: version, DPO contact, agency complaint present).
- 2026-12-19 (Director: "Da, ukloni"): DL-019 applied to completeness — no "Zapis čeka administrativnu verifikaciju." flag and no U_OBRADI for a clean QR day (also unblocks "Zaključaj mjesec", which skipped every U_OBRADI day); old stored records normalized on read; dashboard line "Dana u nezaključenom mjesecu".
- Deployed 2026-12-19 (Director: "Objavi"): DL-019 completeness fix — Worker ff276a1f, hosting assets/index-BUCHIjab.js (read back: new dashboard line present, old one gone).
