# SPRINT 00 — Commander bootstrap, repository and Firebase rebind

**Status:** PROPOSED — waiting for the Director's approval
**Mode:** FULL (Commander M-20 not applicable: production system)
**Roadmap:** `docs/PHASE_B_ROADMAP.md`

## Goal

The Phase A code lives in the Commander-governed repository
`Internationale-Deutsche-Schule-Sarajevo/attendance`, is bound to Firebase project
`attendance-a35ad` (`(default)` database), carries no private address, no secret and
no LLM dependency, and the first `@idss.ba` administrator exists. No behaviour of
the QR flow changes in this sprint (that is Sprint 02).

## Already done during bootstrap (2026-12-15, before approval)

- Working copy `C:\Users\WIN11\projects\attendance` created from the Desktop input,
  without `idss-attendance.zip` and `.aistudio/`.
- Commander automation installed from tag `v1.11.0` (hooks, skills, `project-guard.yml`);
  every hook smoke-tested with `{}` on stdin (exit 0).
- `.claude/project-guard.config.json`: secret, service-account, JWT, `QR_HMAC_SECRET`
  and private-address patterns; proven on the known violations (13 found).
- Governance files: `CLAUDE.md`, `CONSTITUTION.md`, `DECISION_LOG.md` (DL-007…DL-013),
  `docs/STATUS.md`, `docs/PHASE_B_ROADMAP.md`, `corrections/`.
- Mandates moved to `docs/mandate/`, Phase A docs to `docs/phase-a/`, the workbook and
  the Pravilnik to `docs/reference/`; private addresses redacted in documentation.
- `.gitignore` extended; `git init -b main` (no commit yet); owner steps in
  `docs/KORACI_DIREKTORA.md`.
- Guard scan after bootstrap: 5 violations left, all in code (`firestore.rules` ×2,
  `server.ts`, `src/lib/firebase/client.ts`, untracked `firebase-applet-config.json`) —
  exactly IN-scope items 1 and 2 below.
- Application code untouched. Nothing committed, nothing pushed, nothing deployed.

## IN scope (after approval)

1. **Remove DL-003** (DL-009): private-address exception out of `firestore.rules`,
   `server.ts`, `src/lib/firebase/client.ts`; remove the Phase A Google test button and
   `GoogleAuthProvider` from `AuthScreen.tsx` / `client.ts`.
2. **Firebase config from env** (DL-010): `VITE_FIREBASE_*` in `.env.local`,
   `.env.example` with names only, `firebase-applet-config.json` git-ignored and no
   longer imported; `firestoreDatabaseId` = `(default)`.
3. **Firebase CLI binding:** `firebase.json` (firestore rules + indexes for `(default)`,
   hosting `dist/` with SPA rewrite and security headers, emulators), `.firebaserc`
   → `attendance-a35ad`. The `functions/` entry is added in Sprint 02.
4. **Remove LLM leftovers** (DL-011): `@google/genai`, `GEMINI_API_KEY`, the AI Studio
   capability in `metadata.json`, AI Studio README.
5. **Remove internal files from `public/`:** the SMP paste and the duplicate Pravilnik
   PDF are served publicly today (`public/assets/aistudio/`); nothing references them.
   The logo stays exactly where it is.
6. **Hygiene:** `.gitattributes` (LF); `start` script via `cross-env` (E-12); move
   build-only packages out of `dependencies` where they are not used at runtime;
   package name `idss-attendance`.
7. **CI:** `.github/workflows/ci.yml` — `npm ci`, `npm run lint`, `npm run build`,
   `npm run lint:rules`, guard scan (project-guard.yml already installed).
8. **First commit and push** to `main` after the pre-push audit (E-4: full-tree guard
   scan, tracked-binary list), baseline tag `v0.1.0-phase-a-baseline`.
9. **Deploy rules and indexes** to `attendance-a35ad` (Director confirms the exact
   command before it runs — M-4 emergency brake).
10. **First administrator** (DL-009, E-19): rehearsal on the emulator, then the
    Director signs up with his `@idss.ba` address in the locally running app, verifies
    the e-mail, and sets `role: "admin"` in the Firebase Console; ACA verifies by
    reading the document, never by signing in as him (M-24).

## OUT of scope

Cloud Functions, App Check and the rules lockdown (Sprint 02); rules unit tests
(Sprint 01); exports (Sprint 03); pagination (Sprint 04); hosting deploy and go-live
(Sprint 05).

## Owner steps (Director) — detailed in `docs/KORACI_DIREKTORA.md`

Status 2026-12-15 (verified live, read-only):
- Repository visibility: public, decided (DL-013). `IDSS123a` will not be added.
- Firebase CLI: signed in as the school Gmail account idsssarajevo — DONE.
- Email/Password and Email link: enabled — DONE. Google: still enabled (DL-014).
- E-mail templates: English.

Remaining:
1. Sign `gh` in once with the owner account `Internationale-Deutsche-Schule-Sarajevo`
   (`gh auth login --web`), so the ACA can push (DL-013).

ACA does on approval (via the signed-in CLI, Identity Toolkit admin API):
- create the `(default)` database (DL-014);
- switch the Google provider off (DL-006);
- Bosnian subject/body for the verification, password-reset and e-mail-change
  templates, sender name "IDSS Attendance", and `auth.languageCode = 'bs'` in the
  client so the e-mail-link message follows the same language where Firebase offers it.

## Acceptance

- `npm run lint`, `npm run build`, `npm run lint:rules` — 0 errors, locally and in CI.
- `node .claude/hooks/project-guard.js --scan` — 0 violations on the pushed tree.
- `git log` contains no private address and no API key (guard scan over every commit).
- Rules and indexes live on `attendance-a35ad` (read back with the CLI).
- `/employees/{uid}` of the Director: `role: "admin"`, `active: true` (read back).

## Risks

- The app stops working against the AI Studio sandbox once rebound — intended.
- Until Sprint 02, QR events are still written by the client (Phase A design); the
  production rules must not be opened to staff before Sprint 02 is live.
