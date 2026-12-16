# STATUS — IDSS Attendance

**Updated:** 2026-12-16
**Commander:** v1.11.0
**Current sprint:** Sprint 04 APPROVED, DEPLOYED 2026-12-16 (rules, Worker 4908d9f7, hosting); live setup with the Director pending (sprints/SPRINT_04.md). Sprint 05 PROPOSED (admin centre). UX fixes (198b4f1) deployed with S04.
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
- Director: phone test (KORACI_DIREKTORA.md, Sprint 03 korak 5): camera, scan, push on, test push.
- Zero cost only (DL-015, corrected by DL-018): no Blaze; QR endpoints on Cloudflare Workers Free in Sprint 02.
- Director / management / legal counsel (before S05): DL-012 (a)–(e).
