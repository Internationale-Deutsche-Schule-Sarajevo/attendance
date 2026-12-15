# SPRINT 01 — Executable security rules tests

**Status:** APPROVED 2026-12-15 ("Odobravam S01") — in progress
**Roadmap:** `docs/PHASE_B_ROADMAP.md` (mandate item 4)

## Goal

Every security promise of `firestore.rules` is proven by a test that runs on the Firebase
Emulator Suite, locally and in CI, before Sprint 02 changes the rules (QR lockdown).
Costs nothing: the emulator runs on this PC and in GitHub Actions.

## IN scope
1. Dev dependencies `vitest`, `@firebase/rules-unit-testing`, `firebase-tools` (pinned);
   script `npm run test:rules` (`firebase emulators:exec --only firestore`), JDK path per
   `CLAUDE.md`.
2. Replace the descriptive `firestore.rules.test.ts` with a runnable suite in `tests/rules/`:
   - the 12 "Dirty Dozen" scenarios (`docs/phase-a/security_spec.md`) — each must be DENIED;
   - the matching allowed paths (a test that only checks denials proves nothing);
   - active vs deactivated account isolation (deactivated admin reads/writes nothing);
   - canonical IDs (`{uid}_{dateKey}` for daily records, ID poisoning);
   - immutability of `qr_events`, `qr_rejected_attempts`, `audit_corrections`;
   - E-20 authorization matrix: role (`employee`, `management`, `admin`, unauthenticated,
     unverified, non-`@idss.ba`) × collection × operation, refusals included;
   - the first-admin path (DL-009): self-registration can only create `role: employee`.
3. Tokens forged at runtime by the emulator helpers, never committed (E-29).
4. CI job `rules-tests` (Java + emulator) next to the existing checks.
5. Any rule defect a test exposes is reported to the Director with the failing test before
   the rule is changed (rule changes are deployed only with his go).

## OUT of scope
QR endpoints and rule lockdown (S02), exports (S03), pagination (S04), UI colours.

## Acceptance
`npm run test:rules` 100 % passing with ≥ 12 denial scenarios plus the matrix, locally and in
CI; `npm run lint`, `npm run build`, `npm run lint:rules` 0 errors; guard clean.

## Note for Sprint 02 (DL-015)
Zero cost: the QR endpoints move to a free Vercel Hobby function (Firebase Admin SDK), not
to Cloud Functions. S02 needs the Director once: confirm the school's Vercel account to use.
