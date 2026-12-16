# Sprint 04 — Lessons (M-18)

1. **`String.replace` expands `$'`, `$&`, `$1` in the replacement text.** Inserting Firestore
   rules that contain regexes with `$'` duplicated the whole file (+854 lines). Rule: when the
   inserted text can contain `$`, insert with `slice` or `split/join`, never `replace`.
2. **Stopping the shell task does not stop the dev server.** `npm run dev` leaves a node child
   running on port 3000. Rule: stop the node process found by its command line, then restart.
3. **Recognise people by e-mail, not by name.** Profiles of mailbox accounts carry names like
   "info"; timetable names differ from current surnames. Names alone would link the wrong
   person or nobody. Rule: the `@idss.ba` e-mail is the key; names are for display.
4. **Admin screens can be checked without signing in.** A server-side render test of every tab
   with a fake data set catches crashes that otherwise need the owner's admin login.
