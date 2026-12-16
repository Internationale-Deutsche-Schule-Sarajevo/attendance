# SPRINT 03 — Less admin work, camera on every device, correct reports (zero cost)

**Status:** APPROVED 2026-12-16 ("Odobravam S03") — in progress
**Roadmap:** `docs/PHASE_B_ROADMAP.md` · **Decisions:** DL-019, DL-020, DL-021 (this sprint)

## Goal

The Director does not verify days one by one, hears about problems by push, every phone
gets the camera working without guesswork, and printed/exported reports are complete and
readable. Cost: 0 KM.

## IN scope

1. **Camera on every device (DL-021, Director 2026-12-16).**
   - Before scanning, the app checks the camera state itself: available / not yet allowed /
     blocked / no camera / insecure page.
   - Not yet allowed → one big button "Uključi kameru" that opens the browser's own
     permission question.
   - Blocked → the app recognises the device and browser (iPhone Safari, Android Chrome,
     Samsung Internet, Windows/Mac Chrome, Edge, Firefox) and shows short steps with
     pictures for exactly that device; the moment the permission is given the camera starts
     by itself (no reload).
   - Always available fallback: "Fotografiši QR kod" (the phone's own camera app), no
     permission needed; same server check.
   - Plain Bosnian messages; the technical "okvir (iframe)" text disappears.
   - Honest limit: no web page may switch a camera on by itself — every browser requires
     the user's one-time "Dozvoli" per device. After that it is remembered.
   - The kiosk screen needs no camera (it only shows the code).
2. **Verification by exception (DL-019).** List "Zahtijeva pažnju" with only flagged days;
   complete QR days need nothing; "Zaključaj mjesec" sets `VERIFICIRANO` on all complete
   days of a month in one step, with an audit entry; flagged days stay open.
3. **Push to admins at 18:00 (DL-020).** Cloudflare Cron Trigger runs five checks (arrival
   without departure; day over 12 h; 3+ rejected scans; scan outside 06:00–22:00; working
   day with no scan and no recorded absence) and sends Firebase Cloud Messaging web push to
   active admins; tapping it opens "Zahtijeva pažnju". Admins switch push on once in the app.
4. **Printed reports fit the page.** A4 landscape, all columns visible, no scroll bars in
   print, header repeated on every page, signature block kept together (Director's PDF
   `IZVJESTAJ-POGRESAN-FORMAT.pdf`).
5. **Exports.** Replace `xlsx@0.18.5` (known high advisory) with `exceljs`; XLSX 1:1 with
   the 30 columns of `03_DNEVNA_EVIDENCIJA`; PDF with an embedded font so č ć đ š ž print
   correctly.
6. **Test hosting (recommended).** Camera and push on a phone need a real https address;
   `localhost` works only on this PC. Publish the app to the free Firebase Hosting address
   `attendance-a35ad.web.app` for the Director's own tests — staff are not invited (that
   stays S05). Deploy only on the Director's go (M-4).

## OUT of scope
Inviting staff, custom domain, pagination/performance (S04), go-live (S05).

## Tests and acceptance
- Unit tests: camera state detection and device instructions; anomaly checks (each of the
  five, plus "nothing to report" sends nothing); month lock skips flagged days.
- Emulator: Worker cron path; rules for month lock (admin only) and push subscriptions
  (own token only); rules suite stays 100 %.
- Print: PDF of the daily and monthly report checked page by page (all columns visible).
- XLSX: column headers equal to the regulatory workbook; `npm audit` 0 high/critical.
- Live (on the Director's phone, test hosting): camera starts after one "Dozvoli"; a blocked
  camera shows the right steps; photo fallback works; a test push arrives.

## Needs from the Director
- Approval of this sprint, and later the go for the test hosting deploy.
- About 10 minutes on his phone at the end: open the test address, allow the camera and
  notifications once, scan, and confirm the test push.

## Deploy record — 2026-12-16 (Director: "Da, objavi")

| Step | Result | Read-back |
|---|---|---|
| FCM APIs + send role for `qr-worker` | fcm, fcmregistrations, firebaseinstallations ENABLED; role `roles/firebasecloudmessaging.admin` added | SA roles: datastore.user, firebasecloudmessaging.admin |
| QR Worker | version d6ca0157, crons `0 16 * * *`, `0 17 * * *` | /api/health 200; /api/push/test without token 401; CORS allowlist only |
| Firestore rules | released 00:58:19Z (unused `isValidQrRejectedAttempt` removed) | live = local; calendar + push_tokens present |
| Test hosting | https://attendance-a35ad.web.app | pages 200; real Chrome: app SW active, push SW registers at /push/; bundle has no secrets |

Not verified yet: a real push on a real device (needs the Director's tap "Uključi obavijesti"), camera on a phone.
Note: the 18:00 check will report working days without records for everyone until staff start using the app.
