# Sprint 01 — Lessons

## Corrections Applied
- A test expected management to be refused when recording its own QR event. Management
  staff clock in like anyone else; the rule was right, the expectation was wrong. Check
  the business role before calling a refusal "secure".

- The admin dashboard let the only administrator demote himself (Phase A). The rules allowed it, so no rules test could flag it: the matrix tested other people's rows, not one's own. Self-targeted writes are a separate axis of the E-20 matrix.
- A stopped background `npm run dev` left its child `tsx server.ts` holding port 3000; the restart failed silently and curl kept hitting the old server. Stop the child by PID (checked by command line).

- I replaced the sidebar graphic when the Director meant the large mosaic on the sign-in screen; "dashboard" was ambiguous and I did not ask which picture. Then the first browser check showed the old mosaic: the Phase A dev server disables file watching (DISABLE_HMR, AI Studio), so every source edit needs a server restart before a visual check.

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
