# Phase B Roadmap — IDSS Attendance

Source: `docs/mandate/PHASE_B_MASTER_INSTRUCTIONS.md`. Each sprint starts only after the
Director approves its `sprints/SPRINT_XX.md` (Commander M-13). Order follows Commander
M-3: security and data integrity before features; tests before the rule changes they
protect.

| Sprint | Focus | Mandate items | Needs from the Director |
|---|---|---|---|
| **S00** | Commander bootstrap, repository, Firebase rebind, DL-003 removal, first admin | 1, 2 | repo access, visibility, Firebase CLI login, Auth providers |
| **S01** | Executable rules tests: Vitest + `@firebase/rules-unit-testing` on the emulator — Dirty Dozen, active/deactivated isolation, canonical IDs, immutability | 4 | — |
| **S02** | QR trust boundary (DL-018: Cloudflare Workers Free + Firestore REST, not Cloud Functions or Vercel; secrets in Cloudflare), Firestore transaction (replay store `qr_used_tokens` with TTL, `qr_events` / `qr_rejected_attempts`, `daily_records` sync never touching `VERIFICIRANO`), rules lockdown, App Check | 3 | free Cloudflare account (school), one `wrangler login`, go for the service-account key |
| **S03** | Camera readiness on every device (DL-021); test hosting for the Director; verification by exception + "Zaključaj mjesec" (DL-019); push to admins on anomalies (DL-020); printed reports fit the page (A4 landscape, all columns); exports: replace `xlsx@0.18.5` (`exceljs`), XLSX 1:1 with the 30 columns of `03_DNEVNA_EVIDENCIJA`, embedded UTF-8 font in jsPDF (č ć đ š ž), `npm audit` 0 high/critical | 5 | — |
| **S04** | Timetable + school calendar in the admin panel; lesson-start control (teacher late for first lesson), calendar-aware checks per person (APPROVED 2026-12-16, `sprints/SPRINT_04.md`) | — | Director 2026-12-16 |
| **S05** | Admin centre (PROPOSED, sprints/SPRINT_05.md): live board, statistics, full control, export/archive, automatic monthly report; includes data access (date-range queries + pagination) | 5 | Director's approval, questions 1–5 |
| **S06** | Go-live: Hosting deploy, authorized domain, live QR scan on a phone with a real `@idss.ba` account, legal review sign-off, DL-012 decisions, tag `v1.0.0` | DoD 6 | DL-012 (a)–(e), live scan |

## Definition of Done (whole Phase B)

`npm run lint` 0 · `npm run build` 0 · `npx eslint firestore.rules` 0 · emulator rules
suite 100 % (12+ scenarios) · `npm audit` 0 high/critical · live mobile QR scan on
`attendance-a35ad` with a real `@idss.ba` account.
