# Sprint 00 — Lessons Learned
Date: 2026-12-15

## Corrections Applied
- The Phase A handover docs, mandates and code carried two private Gmail addresses (the
  Phase A owner test account and the Firebase owner account) → redacted in every
  tracked document before the first commit; code occurrences are removed in S00 itself
  (DL-009) → M-15, E-13.
- `public/assets/aistudio/` served the internal SMP mandate and a duplicate of the
  Pravilnik PDF to anyone, with no reference from the code → scheduled for removal in
  S00 → M-15.

## Gotchas Discovered
- The target repository exists but is empty, PUBLIC, and the ACA account has READ only —
  the same situation as the teacher-monthly-report takeover. Check `viewerPermission`
  with `gh repo view` before planning any push (E-12).
- Firebase CLI on this machine is not installed globally and not signed in;
  `npx -y firebase-tools@latest` works (v15.40.0) but needs the owner's `firebase login`.
- The Phase B mandate places the project in OneDrive; the working copy lives in
  `C:\Users\WIN11\projects\attendance` instead (E-12).

- A read-only probe of the Identity Toolkit config printed the whole `signIn` object,
  which includes `hashConfig.signerKey` (the password-hash key of the project). It went
  only to the session transcript, never to a file. Probes print an allowlist of fields,
  never a whole sub-object (E-8 "redact by allowlist") → E-8.
- The mandate said "Firestore `(default)`", but the project only had the AI Studio named
  database (Enterprise edition). Read the live database list before writing config
  (M-10: verify live state).
- The Director keeps the repo public and will not add `IDSS123a`; pushing goes through
  the owner account signed into `gh` (DL-013).

- On a project without billing, `firestore:databases:create` (API) answers 403
  "requires billing" even for `(default)`; the console path is free (E-12).
- Identity Toolkit `PATCH config` accepted a template body with HTTP 200 and did not store
  it; only the read-back showed it. Subjects return `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`.
  A 200 is not a result — read back every setting (E-5, M-4).
- `gh auth login --web` reuses the browser's GitHub session: the owner signed in as
  `IDSS123a` again. Owner sign-in to a second account goes through an InPrivate window
  (E-12).

- I told the Director that creating `(default)` in the console is free on Spark without
  checking it; the console refused (Blaze needed for a second database in a project that
  AI Studio had already provisioned). Platform plan facts are verified before they reach
  an owner step (M-4 v1.9.0, repeated violation).
- The Director rejects any paid plan (DL-015). Ask the budget question before planning a
  mandate that names paid-plan services (Cloud Functions, Secret Manager).

- First real sign-up (`@idss.ba`) was refused by the rules: after verification the app
  called `user.reload()` (client `emailVerified` → true) but kept the cached ID token whose
  `email_verified` claim was still false; the rules read the token. Phase A never hit it
  because the private-address bootstrap admin bypassed the profile create path. Fix:
  `getIdToken(true)` when the claim is false, before the first Firestore write. Removing a
  bypass exposes the real path — exercise it before the owner does (M-4 "verify", E-19).
- Firebase project-level names (public-facing name, IAM owners) set by AI Studio carried
  the private account; a code-only grep could never find them (M-15: every surface).

## Commander Improvement Candidates
- Bootstrap Step 2 could ask "Is any paid plan acceptable?" — the Phase B mandate assumed
  Blaze-only services and cost a planning round when the answer was no.
- Commander probes of platform config should name the allowlist of fields to print; a
  whole-object dump of an auth config exposes signing keys.
- `initial_instructions.md` Step 3 assumes a new `IDSS123a/web-app-[naziv]` repository and
  an immediate first commit and push. For a takeover into a repository the Director names
  (owned by another account, possibly public), the bootstrap needs a branch: verify write
  permission and visibility first, and hold the first commit until the pre-push audit is
  clean, so nothing private enters a public history.
