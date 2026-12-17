# Sprint 06 — Wall screen with the entrance QR (DL-027)

**Status:** DEPLOYED 2026-12-17 (Director: "Objavi"): rules (read back identical, 31,119 chars), Worker e9832f70 (health 200), hosting (bundle index-DV3Jqdkf.js contains the wall screen).
**Requested by the Director:** "razmisli kako ćemo riješiti prikazivanje qr koda … mali tablet
koji bi stajao na zidu (logo škole naziv evidencija radnog vremena (na bosanskom i na
njemačkom) i veliki qr kod)"; account: attendance@idss.ba.

## Scope
- Role `kiosk` in types, rules shape check, Worker person action and person card.
- Worker: kiosk may issue the entrance token; kiosk scans refused; kiosk excluded from control.
- Client: `KioskWall` full-screen page (logo, school name, "Evidencija radnog vremena /
  Arbeitszeiterfassung", BS/DE instruction, Sarajevo clock, large QR, expiry bar, error notice,
  full-screen button, two-tap sign-out); shared `useKioskToken` hook (also used by the admin QR tab).
- Staff lists, statistics and today board ignore the wall account.

## Checks
unit 58/58 · rules 329/329 · worker 40/40 · lint 0 · build OK · guard clean ·
layout checked in the browser at 1280×800 (landscape) and 800×1280 (portrait).

## Definition of Done
- [x] Director's go, deploy rules + Worker + hosting, read back.
- [ ] attendance@idss.ba activated on the tablet, role switched to "Zidni ekran".
- [ ] A staff phone scans the code from the wall tablet successfully.
