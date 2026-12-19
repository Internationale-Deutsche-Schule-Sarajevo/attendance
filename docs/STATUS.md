# STATUS — IDSS Attendance

**Updated:** 2026-12-19
**Commander:** v1.11.0
**Current sprint:** Security audit remediation DONE (DL-029, CONDITIONAL PASS 2026-12-19). Next: go-live (roadmap "Go-live" row): live scan with a real account, DL-012 (a)–(e), wall tablet at the entrance, staff invitations, tag `v1.0.0`.
**Repository:** `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance` — public
(DL-013); `main` up to date; CI and Commander Project Guard green.
Push identity: owner account via `gh` (signed in 2026-12-15).
**Firebase:** `attendance-a35ad`. `(default)` database EXISTS (Standard, europe-west2, delete protection on; DL-015). Rules and indexes deployed.
Auth: Email/Password + Email link on,
Google OFF, sender "IDSS Attendance", `defaultLocale: bs`; Firebase's own `bs` template text (DL-014).
**Production (2026-12-16, Director's go "Da, objavi"):** Firestore rules (S03, released 00:58:19Z, read back identical);
QR Worker with daily 18:00 check (`idss-attendance-qr.idss-attendance.workers.dev`, version d6ca0157);
test hosting `https://attendance-a35ad.web.app` (Director's test only, staff not invited).
Service account `qr-worker`: roles/datastore.user + roles/firebasecloudmessaging.admin (read back).

## Sprint 00 items
| # | Item | State |
|---|---|---|
| 1 | DL-003 removed, Google test sign-in removed | done (`eb0ecac`) |
| 2 | Web config from `.env.local` | done |
| 3 | `firebase.json`, `.firebaserc` | done |
| 4 | LLM leftovers removed | done |
| 5 | Internal files out of `public/` | done |
| 6 | Hygiene (`.gitattributes`, package cleanup) | done |
| 7 | CI | done, green |
| 8 | First commit and push | done (`eb0ecac`) |
| 9 | Deploy rules + indexes | done 2026-12-15 22:04 UTC; live ruleset read back = local file (24,609 chars, `@idss.ba` only) |
| 10 | First administrator | done: direktor@idss.ba role admin, active (read back) |
| — | Firebase auth: Google off, Bosnian templates | Google off; templates partly (DL-014) |

## Rules tests
`npm run test:rules` 315 · `npm run test:worker` 24 · `npm run test:unit` 21 — all pass; no known gaps open.

## Checks (S03 deploy)
`npm run lint` 0 · `npm run build` 0 · `npm run lint:rules` 0 · guard clean · built bundle scanned: no secrets ·
`npm audit`: 0 high, 5 moderate (build tooling).

## Waiting on
- **OPEN — monthly report e-mail NOT SOLVED (2026-12-17, Director: "zabilježi da je email ne riješen i idemo dalje").**
  Worker sends through Resend (same account, key and verified idss.ba domain as Chronos;
  sender attendance@idss.ba; Chronos-style HTML, no links). Resend reports every test as
  "delivered" to mail.idss.ba, yet none reached direktor@idss.ba (inbox and spam), while
  Chronos e-mails do arrive. Not tried yet: hosting (Optima / Crohost) delivery log for
  mail.idss.ba, a full-mailbox search and Outlook rules. Report still reaches staff in the
  app and by push. Details: DL-026.
- Director: phone test (KORACI_DIREKTORA.md, Sprint 03 korak 5): camera, scan, push on, test push.
- Zero cost only (DL-015, corrected by DL-018): no Blaze; QR endpoints on Cloudflare Workers Free in Sprint 02.
- Director / management / legal counsel (before S05): DL-012 (a)–(e).
