# SPRINT 01 — Executable security rules tests

**Status:** DONE — approved 2026-12-15 ("Odobravam S01"), closed 2026-12-16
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

---

## Findings (reported to the Director 2026-12-16 — no rule changed yet)

| # | Gap (secure behaviour the Phase A rules do not enforce) | Risk | Owner |
|---|---|---|---|
| G1 | A verified `@idss.ba` account **without** an employee profile counts as "active" and can write QR events and daily records | low: the app creates the profile first, but a script could skip it | CLOSED 2026-12-16 — Director: "Da, ispravi G1 i G4"; deployed, read back |
| G2 | An employee can type own `workStart` / `workEnd` / `totalWorkingMinutes` in an unverified daily record | high: violates "never unverified manual time entry" | S02 — server-only daily-record sync |
| G3 | An employee can write a QR event with a self-made time and signature | high: the core trust problem of Phase A | S02 — server-only QR endpoints (DL-015) |
| G4 | Any signed-in account (any domain) can read the `test/connection` probe | negligible (empty probe) | CLOSED 2026-12-16 — deployed with G1 |
| G5 | An admin could change own role in the dashboard and lock themselves out (happened live 2026-12-16 00:03) | medium: loss of the only admin | CLOSED 2026-12-16 — Director: "da"; role restored by ACA (read back), rule + UI lock, test, deployed |

Each gap is pinned in `tests/rules/known-gaps.test.ts` with `it.fails`: the suite stays green
while the gap is open and turns red the day it is closed (then the marker is removed).

## Close-out (2026-12-16)

### Results
- `npm run test:rules`: **305 passed + 4 known gaps pinned (309)**, 4 files — locally and in CI
  (`rules-tests` job green on `7fc149e`).
- Mutation check (the tests are not vacuous): removing the `role == 'employee'` constraint →
  1 test red; loosening the domain regex to `.*idss.ba.*` → 3 tests red.
- `npm run lint` 0 · `npm run lint:rules` 0 · `npm run build` 0 · guard clean ·
  `npm audit` unchanged (1 high `xlsx` S03, 4 moderate tooling).

### Done Checklist (Commander v1.11.0) — sprint scope
| Area | Result |
|---|---|
| TypeScript, no `any` / `@ts-ignore`, no TODO, no `console.log` | PASS (tests included in `tsc`) |
| Security: rules deny-by-default, authorization matrix incl. refusals (E-20) | PASS — role × collection × get/list/delete for 11 identities; write paths per role |
| Live adversarial pass before real data | PARTIAL — emulator only; the live pass stays a gate before staff are invited (S02/S05) |
| Tokens / secrets in tests | PASS — forged at runtime by the emulator helpers, `demo-` project, nothing committed (E-29) |
| New dependencies logged | PASS — DL-017 |
| Test data in production | PASS — none; the suite never reaches `attendance-a35ad` |
| Build, CI | PASS |
| Lessons | PASS — `corrections/SPRINT_01_LESSONS.md` |

### COMMANDER COMPLIANCE — Sprint 01
```
Rules followed without reminder:        12/12
Rules violated, caught by ACA:          0
Rules violated, caught by Director:     0
Rules that slowed work or felt wrong:   none
New rules suggested by this sprint:     pin known security gaps with an expected-fail test
                                        instead of leaving them only in prose
```

### HANDOFF NOTE — Sprint 01
- **Completed:** executable rules suite (`tests/rules/`, `npm run test:rules`), CI job
  `rules-tests`, mutation check, four gaps found and pinned; descriptive
  `firestore.rules.test.ts` removed.
- **Not completed:** — (G1 + G4 closed and deployed 2026-12-16 after the close-out).
- **Risks:** G2 and G3 stay open until S02; staff are not invited before then.
- **Technical debt:** emulator on JDK 21 — firebase-tools 16 will need JDK 25 (CI pins 21).
- **Next sprint:** S02 — QR trust boundary on a free Vercel Hobby function (DL-015).
- Lessons captured: 7 entries in corrections/SPRINT_01_LESSONS.md
