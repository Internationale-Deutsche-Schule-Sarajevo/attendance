# STATUS — IDSS Attendance

**Updated:** 2026-12-15
**Commander:** v1.11.0
**Current sprint:** `sprints/SPRINT_00.md` — APPROVED 2026-12-15, in progress
**Repository:** `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance` — public
(DL-013); `main` @ `eb0ecac`; CI and Commander Project Guard green on `eb0ecac`.
Push identity: owner account via `gh` (signed in 2026-12-15).
**Firebase:** `attendance-a35ad`. `(default)` database EXISTS (Standard, europe-west2, delete protection on; DL-015). Rules not deployed yet.
Auth: Email/Password + Email link on,
Google OFF, sender "IDSS Attendance", `defaultLocale: bs`; template text still English.
**Production:** nothing deployed.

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
| 10 | First administrator | app running locally (`npm run dev`, http://localhost:3000); waiting for the Director's sign-up + console promotion |
| — | Firebase auth: Google off, Bosnian templates | Google off; templates partly (DL-014) |

## Checks on `eb0ecac` (local)
`npm run lint` 0 errors · `npm run build` 0 errors · `npm run lint:rules` 0 errors ·
guard clean · `npm audit`: 1 high (`xlsx`, Sprint 03 scope), 4 moderate (build tooling).

## Waiting on
- Director: sign up with his `@idss.ba` address and set `role: "admin"` in the console
  (`docs/KORACI_DIREKTORA.md`).
- Zero cost only (DL-015): no Blaze. QR endpoints go to Vercel Hobby in Sprint 02.
- Director / management / legal counsel (before S05): DL-012 (a)–(e).
