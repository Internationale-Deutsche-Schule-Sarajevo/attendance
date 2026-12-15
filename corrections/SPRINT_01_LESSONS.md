# Sprint 01 — Lessons

## Corrections Applied
- A test expected management to be refused when recording its own QR event. Management
  staff clock in like anyone else; the rule was right, the expectation was wrong. Check
  the business role before calling a refusal "secure".

## Gotchas Discovered
- `firebase-tools` as a devDependency pulls a high `tar` advisory and 14 moderate ones into
  `npm audit`; the mandate requires 0 high. Run it with a pinned `npx -y firebase-tools@X`
  instead (DL-017).
- `@firebase/rules-unit-testing` 6 works with the modular SDK when its compat
  `ctx.firestore()` is cast to `Firestore`; `serverTimestamp()` is how a write satisfies
  `== request.time`, and seeded fixtures must use a fixed past `Timestamp`.
- A green rules suite proves nothing on its own: a mutation run (break one rule, expect
  red) showed the tests bite.

## Commander Improvement Candidates
- Pin known, deferred security gaps with an expected-fail test (`it.fails`) so they turn red
  automatically when closed, instead of living only in a findings table.
