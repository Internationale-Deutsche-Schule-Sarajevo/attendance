# SPRINT 04 — Timetable and school calendar: lesson-start control (zero cost)

**Status:** APPROVED 2026-12-16 ("Odobravam S04", proposed answers to questions 1–4 accepted) — in progress
**Requested by:** Director, 2026-12-16 ("sistem maksimalno iskoristim za kontrolu")
**Roadmap:** inserted as S04; former S04 (data access) becomes S05, go-live becomes S06.
**Cost:** 0 KM (Firestore Spark, Cloudflare Workers Free; no new service).

## Goal

The admin panel knows who teaches which lesson when, and which days are working days for
whom. A teacher whose first lesson starts at 08:00 and who scans in at 08:01 shows up as
"čas kasnio s početkom — 1 min" without anybody checking by hand.

## Sources (read 2026-12-16)

- **Timetable:** `https://idss123a.github.io/time-table-html/` — 23 teachers, Mon–Fri,
  7 lessons: 1. 08:00–08:45 · 2. 09:05–09:50 · 3. 09:55–10:40 · 4. 10:45–11:30 ·
  5. 12:15–13:00 · 6. 13:05–13:50 · 7. 13:55–14:40 (data embedded in the page as
  `teacherData` + `timeLabels`).
- **Calendar:** `IDSS_School_Calendar_2026-2027.pdf` (Director's attachment) — transcribed
  in the table below; the colours carry the holiday ranges, so it is checked by hand, not
  parsed automatically.

## IN scope

1. **Timetable in the admin panel ("Raspored časova" tab).**
   - "Učitaj raspored" reads the published page, shows what changed against the current
     timetable (teachers / lessons added, removed, moved) and saves it only after "Potvrdi".
   - Every saved timetable is a version with a "važi od" date; past days are always judged by
     the timetable that applied on that day. Old versions are kept (audit).
   - Page address editable (for a new school year or a new page).
   - Teacher ↔ employee link: names matched automatically (č ć đ š ž and order of names
     tolerated); unmatched names are listed for the admin to link once. Saved.
   - View per teacher: week grid, first lesson each day.
2. **School calendar in the admin panel ("Školski kalendar").**
   - 2026/27 pre-loaded from the PDF (table below), shown as a year view with colours.
   - Each entry: from–to, type (neradni dan / raspust / nenastavni dan / projektna sedmica /
     događaj), and **for whom it is a day off: svi / nastavnici / ostali zaposleni**.
   - Admin can add, change or remove entries; "Novi školski kalendar" starts the next year.
   - Replaces the simple "Neradni dani" list of S03 (its dates move over automatically).
3. **Lesson-start control (core of the request).**
   - Teachers = employees in category *Nastavno osoblje* linked to the timetable.
   - On a teaching day, the first arrival scan is compared with the start of the teacher's
     first lesson: later than the start minute → **"Čas kasnio s početkom: N min"**
     (08:00 lesson, scan 08:01 → 1 min).
   - Further checks (proposed, see question 3): departure before the end of the last lesson;
     an exit (IZLAZAK) that falls inside one of the teacher's own lessons; no scan at all on
     a day with lessons.
   - Results appear in "Zahtijeva pažnju", in the 18:00 push (counts only), and in a new
     monthly overview "Kontrola nastave" (per teacher: days late, total minutes), printable
     A4 landscape and exportable.
4. **Calendar-aware checks everywhere.** "Working day without a record" (S03) and the month
   lock use the calendar per person: a teacher on winter holiday 05.–08.01.2027 is not
   flagged; a non-teaching employee on those days is.
5. **Rules + tests.** New collections (timetable versions, teacher links, calendar) — admin
   writes, admin/management reads, nobody else; emulator tests; unit tests for the page
   reader, name matching, lateness and the calendar.

## OUT of scope

- Automatic reading of a calendar PDF (colours carry the meaning; would be unreliable).
- Substitutions (Vertretung) and one-off timetable changes per day — possible later.
- Students, rooms, consultation hours.

## School calendar 2026/27 (transcribed from the PDF)

| Dates | Type | Day off for |
|---|---|---|
| 01.09.2026 | first school day | — |
| 19.–23.10.2026 | autumn holidays (non-teaching) | see question 2 |
| 25.11.2026 | Statehood Day BH | all |
| 21.12.2026–08.01.2027 | winter holidays | **teachers** |
| 21.12.2026–04.01.2027 | winter holidays | **other staff** (Director 2026-12-16) |
| 25.12.2026 | Catholic Christmas | all |
| 01.–02.01.2027 | New Year | all |
| 07.01.2027 | Orthodox Christmas | all |
| 29.01.2027 / 01.02.2027 | last day of 1st semester / first day of 2nd | — |
| 01.03.2027 | Independence Day BH | all |
| 09.03.2027 | Eid al-Fitr | all |
| 22.–26.03.2027 | project week (lessons differ) | — |
| 28.03.2027 | Catholic Easter (Sunday) | all |
| 29.03.–02.04.2027 | spring holidays (non-teaching) | see question 2 |
| 01.–03.05.2027 | Labour Day (1st Sat, 3rd Mon) | all |
| 02.05.2027 | Orthodox Easter (Sunday) | all |
| 16.–17.05.2027 | Eid al-Adha | all |
| 21.06.2027 | last school day | — |
| 22.06.–31.08.2027 | summer holidays, with summer school (02.–06.08., 09.–13.08.) and preparation week (18.–20.08., 23.–31.08.) | see question 2 |

## Questions for the Director (business, with proposed defaults)

1. **When is a teacher late?** Default: arrival scan later than the start minute of the first
   lesson (08:00 → 08:01 is late). Alternative: the teacher must be in N minutes before.
2. **Autumn, spring and summer holidays.** Default: these are *non-teaching* days for
   teachers (no lessons, no lateness check) but **working days** for everybody; teachers'
   days off in summer to be entered by the admin once the plan for 2027 is known.
3. **Extra checks** (departure before the end of the last lesson; exit during own lesson;
   no scan on a day with lessons). Default: all three on.
4. **Winter holidays of other staff "do 04.01.27".** Default: 04.01. is the last day off,
   back on 05.01. (same reading as teachers "do 08.01." = back on 11.01.).

## Definition of Done

- Timetable read from the live page, version saved, all 23 teachers linked (or listed as
  unlinked with a reason); calendar 2026/27 entered and checked against the PDF.
- Lateness shown correctly for a test case (08:00 lesson, scan 08:01 → 1 min) in the
  emulator and once live with the Director.
- Rules deployed and read back; Worker redeployed with the calendar-aware 18:00 check.
- lint 0 · build 0 · guard clean · unit / rules / worker tests green · lessons file · tag
  `s04-done`.

## Progress (2026-12-16, built, not deployed)

Director's additions during the sprint (2026-12-16), recorded in DL-023:
- A replacement teacher takes over the lessons of a person named in the timetable: manual
  link "timetable name → person who teaches", shown with the badge "zamjena".
- Staff directory with three groups: teachers, pre-school educators (teachers' calendar, not
  in the timetable), support staff (other-staff calendar, never compared with the timetable).
- People are recognised by their `@idss.ba` e-mail, before and after they sign up; timetable
  names link to e-mails automatically (also when the name differs but the mailbox matches).
- Names and e-mails live only in Firestore (`settings/teacher_links`), entered by the admin
  in "Nastava i kalendar → Spisak zaposlenih" (paste from Excel). Never in the public code.

Built: timetable reader + versions, calendar 2026/27 + editor + year view, lesson-start
control (monthly table, PDF, Excel), staff directory, 18:00 Worker check with calendar and
timetable. Checks: lint 0 · lint:rules 0 · unit 42/42 (incl. render test of all four tabs) ·
rules 320/320 · worker 26/26 · build 0 · guard clean.

Open: deploy (rules, Worker, hosting) with the Director's go; live setup (paste the staff list,
load the timetable, link the replacement, save the calendar); live lateness test; tag.

### Addition: pre-school calendar (Director, 2026-12-16)
"IDSS predškolska grupa prati nešto drugačiji kalendar … zapisati u admin bazu po istim
principima kao i školski kalendar." Transcribed from IDSS-PRESCHOOL_School_Calendar_2026-2027.pdf
into `PRESCHOOL_CALENDAR_2026_27`; stored in `settings/preschool_calendar`, own tab
"Predškolski kalendar" with the same editor. Applies to educators (directory group ODGAJATELJ).
Winter holidays 21.12.2026–03.01.2027; summer holidays 12.–31.07.2027 (open in August); staff
training days (25.09., 16.04.) and spring holidays are working days (answer 2). Unit 44/44,
rules 320/320 (with pre-school calendar checks), worker 26/26, build 0, guard clean.

## Deploy record (2026-12-16, Director's go "objavi")
- Firestore rules released 2026-12-16T02:03:25Z; live ruleset read back identical to local
  (28,410 chars; `preschool_calendar` and `staff` present).
- QR Worker version 4908d9f7 (correction push + calendar/timetable-aware 18:00 check);
  crons 0 16 / 0 17 UTC; health 200; `/api/push/correction` without token 401.
- Hosting `https://attendance-a35ad.web.app`: build of b22d5f7 (+ UX fixes 198b4f1); `/`,
  `/push-sw.js`, manifest 200; live bundle = local build, contains the new tabs; no secrets in `dist`.
- Still open: live setup (staff list, timetable load, replacement link, both calendars saved),
  live lateness test with the Director, tag `s04-done`.
