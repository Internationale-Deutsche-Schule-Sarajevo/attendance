# STATUS — IDSS Attendance

**Updated:** 2026-12-16
**Commander:** v1.11.0
**Current sprint:** Sprint 02 DONE (tag s02-done). Next: Sprint 03 proposal (DL-019 verification by exception, DL-020 push on anomalies, exports, print layout).
**Repository:** `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance` — public
(DL-013); `main` up to date; CI and Commander Project Guard green.
Push identity: owner account via `gh` (signed in 2026-12-15).
**Firebase:** `attendance-a35ad`. `(default)` database EXISTS (Standard, europe-west2, delete protection on; DL-015). Rules and indexes deployed.
Auth: Email/Password + Email link on,
Google OFF, sender "IDSS Attendance", `defaultLocale: bs`; Firebase's own `bs` template text (DL-014).
**Production:** Firestore rules + indexes; QR Worker on Cloudflare (`idss-attendance-qr.idss-attendance.workers.dev`); no hosting deploy.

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
`npm run test:rules`: 308 passed + 2 known gaps pinned (G2, G3 → S02); G1, G4, G5 closed and deployed 2026-12-16; CI job `rules-tests` green.

## Checks on `eb0ecac` (local)
`npm run lint` 0 errors · `npm run build` 0 errors · `npm run lint:rules` 0 errors ·
guard clean · `npm audit`: 1 high (`xlsx`, Sprint 03 scope), 4 moderate (build tooling).

## Waiting on
- Director: approval of Sprint 02; public-facing name "Attendance" in the console.
- Zero cost only (DL-015, corrected by DL-018): no Blaze; QR endpoints on Cloudflare Workers Free in Sprint 02.
- Director / management / legal counsel (before S05): DL-012 (a)–(e).
