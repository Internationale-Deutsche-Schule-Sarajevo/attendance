# IDSS Attendance

Official attendance and working-time PWA of Internationale Deutsche Schule Sarajevo (IDSS),
built to the FBiH *Pravilnik o sadržaju i načinu vođenja evidencije o radnicima*
(Sl. novine FBiH 92/16). User interface in Bosnian; code and technical docs in English.

Governed by [Commander](https://github.com/IDSS123a/commander) v1.11.0 — start with
[`CLAUDE.md`](CLAUDE.md), [`CONSTITUTION.md`](CONSTITUTION.md), [`docs/STATUS.md`](docs/STATUS.md)
and the current sprint in [`sprints/`](sprints/).

## Stack

React 19 + Vite PWA · Firebase Auth (Email/Password + Email Link, `@idss.ba` only) ·
Firestore `(default)` in `attendance-a35ad` · Cloud Functions v2 (from Sprint 02) ·
Firebase Hosting. Decisions: [`DECISION_LOG.md`](DECISION_LOG.md).

## Local development

Requirements: Node.js 22+.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the web config
   (`npx firebase-tools apps:sdkconfig WEB --project attendance-a35ad`).
3. `npm run dev` — app and the local QR API on http://localhost:3000

## Checks

| Command | What |
|---|---|
| `npm run lint` | TypeScript (`tsc --noEmit`) |
| `npm run build` | production build into `dist/` |
| `npm run lint:rules` | ESLint on `firestore.rules` |
| `npm run test:rules` | Firestore rules suite on the local emulator (needs Java 21+) |
| `npm run guard` | Commander project guard (secrets, private addresses) |

Never commit `.env*`, service-account keys or `QR_HMAC_SECRET`.
