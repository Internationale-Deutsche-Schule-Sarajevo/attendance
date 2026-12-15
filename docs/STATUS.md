# STATUS — IDSS Attendance

**Updated:** 2026-12-15
**Commander:** v1.11.0
**Current sprint:** `sprints/SPRINT_00.md` — APPROVED 2026-12-15, in progress
**Repository:** `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance` — public
(DL-013); `main` @ `eb0ecac`; CI and Commander Project Guard green on `eb0ecac`.
Push identity: owner account via `gh` (signed in 2026-12-15).
**Firebase:** `attendance-a35ad`. `(default)` database does NOT exist yet (DL-014: API
needs billing; owner creates it in the console). Auth: Email/Password + Email link on,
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
| 9 | Deploy rules + indexes | waiting for `(default)` database + Director's go on the exact command |
| 10 | First administrator | waiting for item 9 |
| — | Firebase auth: Google off, Bosnian templates | Google off; templates partly (DL-014) |

## Checks on `eb0ecac` (local)
`npm run lint` 0 errors · `npm run build` 0 errors · `npm run lint:rules` 0 errors ·
guard clean · `npm audit`: 1 high (`xlsx`, Sprint 03 scope), 4 moderate (build tooling).

## Waiting on
- Director: create the `(default)` database in the Firebase Console (`docs/KORACI_DIREKTORA.md`).
- Director (before S02): Blaze plan with a budget alert (DL-008); this would also allow
  Bosnian e-mail texts (DL-014).
- Director / management / legal counsel (before S05): DL-012 (a)–(e).
