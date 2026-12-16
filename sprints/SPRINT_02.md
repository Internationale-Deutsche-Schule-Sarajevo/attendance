# SPRINT 02 — QR trust boundary on the server (zero cost)

**Status:** DONE 2026-12-16 (approved "Odobravam S02")
**Roadmap:** `docs/PHASE_B_ROADMAP.md` (mandate item 3) · **Platform:** DL-018

## Goal

Only the server decides that a scan is valid, what time it happened and what it means
(DOLAZAK / IZLAZAK / POVRATAK). Phones can no longer write QR events or working times.
Closes gaps G2 and G3 from Sprint 01. Cost: 0 KM.

## Why now
Phase A: the server only checks the QR code; the phone then writes the event and the daily
times itself (`qr_events`, `daily_records`). The rules suite proves a phone can write a
self-made time (G2, G3). Staff are not invited until this is closed.

## IN scope
1. **Cloudflare Worker (Free plan)** `api/` with two endpoints, same contract as Phase A:
   - `GET /api/qr/token` — active admin/management kiosk gets a rotating HMAC-signed token;
   - `POST /api/qr/validate` — verifies the Firebase ID token (Google public keys, issuer,
     audience, expiry, `email_verified`, `@idss.ba`), the active profile, the QR signature,
     expiry and replay; then in **one Firestore transaction**: replay record
     (`qr_used_tokens/{uid}_{tokenId}`, with an expiry for TTL cleanup), the `qr_events` entry
     with server time and signature, and the `daily_records` sync — never touching a record
     that is `VERIFICIRANO`; rejected scans go to `qr_rejected_attempts`.
   - Firestore access with a dedicated service account (least privilege: Datastore User),
     key only as a Cloudflare secret; `QR_HMAC_SECRET` only as a Cloudflare secret.
   - Event type decided on the server from the day's sequence (no client input).
   - CORS allowlist (app origins only), no secrets in the client bundle.
2. **Rules lockdown:** clients can no longer create `qr_events`, `qr_rejected_attempts` or
   `qr_used_tokens`, nor change time fields of `daily_records` (G2, G3 → real tests,
   `it.fails` removed). Admin corrections stay, always with an `audit_corrections` entry.
3. **App:** scanner and kiosk call the Worker URL (from env); the client write path for QR
   events is removed. The Express `server.ts` stays only as the local dev host.
4. **Tests:** Worker unit tests (token, signature, expiry, replay, domain, deactivated,
   sequence, verified-record guard) + an emulator integration test of the transaction;
   rules suite updated. CI runs both.
5. **Deploy and live check:** Worker deployed; rules deployed (Director's go on the exact
   command, M-4); one live scan on a phone with the Director's `@idss.ba` account (DoD 6
   rehearsal). App Check: only if it is free — probed, not assumed; otherwise logged.

## OUT of scope
Hosting go-live and authorized domains (S05), exports (S03), pagination (S04).

## Needs from the Director (one time, ~10 minutes, steps in `docs/KORACI_DIREKTORA.md`)
- A free Cloudflare account in the school's name (sign-up and e-mail confirmation are his).
- Sign in once on this PC when the ACA starts `wrangler login` (browser window).
- Go for creating the service account and its key in `attendance-a35ad` (security step).

## Acceptance
- Worker tests and the rules suite 100 % (G2, G3 now real passing tests); lint, build,
  `lint:rules` 0; guard clean; `npm audit` no new high/critical.
- Live: a valid scan is accepted and written by the server; the same token again → `DUPLI_SKEN`;
  an expired code → `ISTEKAO_QR`; a phone write to `qr_events` → refused.

## Close-out (2026-12-16)

| Acceptance item | Evidence |
|---|---|
| Worker tests 100 % | `npm run test:worker` 17/17; mutation checks (VERIFICIRANO guard, replay) each caught |
| Rules suite 100 %, G2/G3 real tests | `npm run test:rules` 309/309, no `it.fails` left |
| lint, build, lint:rules, guard | 0 / OK / 0 / clean; CI green incl. worker tests + wrangler dry-run |
| npm audit | unchanged: 1 high (`xlsx`, S03), 4 moderate — no new |
| Worker deployed | `idss-attendance-qr.idss-attendance.workers.dev`; secrets only in Cloudflare; SA `qr-worker` = `roles/datastore.user` only (read back) |
| Rules deployed | 2026-12-16T00:20:32Z, read back identical to `firestore.rules` (Director's go "Objavi pravila") |
| Live: valid scan written by the server | DOLAZAK 00:13, IZLAZAK 00:14, and after the lockdown POVRATAK 00:24 (UTC) |
| Live: expired code | `ISTEKAO_QR` logged by the server 00:25:03 UTC |
| Live: same token again → `DUPLI_SKEN` | not observed live (the reused code had already expired, and expiry is checked first); covered by emulator tests incl. concurrency |
| Live: phone write to `qr_events` refused | deployed rules identical to the tested file; emulator proves refusal (no real-user session used, M-24) |

**Deferred, logged:**
- Phone camera scan with the Director's account → S05 (needs hosting; phones cannot reach localhost).
- App Check → S05 probe (free reCAPTCHA tier plus token check in the Worker); not assumed.
- Rules warning: unused `isValidQrRejectedAttempt` → remove with the next rules change.
- Printed daily report cut off at the right edge (Director's PDF, 2026-12-16) → S03.
