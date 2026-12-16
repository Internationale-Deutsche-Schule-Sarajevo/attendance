# Sprint 02 — Lessons (M-18)

1. **Read the platform's terms before choosing it.** Vercel Hobby was proposed for a school
   (commercial use) without reading ToS §4; corrected in DL-018. Rule: for every new
   platform, quote the usage clause in the decision entry before proposing it.
2. **Live checks must be ordered so each one can fire.** The replay test reused a code that
   had already expired, so expiry answered first and `DUPLI_SKEN` was not seen live. Owner
   steps must reuse a code within its validity window before the expiry step.
3. **Never put shell-special characters in double-quoted inline scripts.** Backticks in a
   bash heredoc-free `node -e "..."` were executed and emptied a STATUS line (second time:
   S01 too). Use a quoted heredoc or the Edit tool for Markdown containing backticks.
4. **Secrets go pipe-to-secret-store.** Service-account key and HMAC secret were generated
   and piped straight into `wrangler secret put`; nothing was printed or written to disk.
   Keep this pattern for every future secret.
5. **Test-only secrets are generated per run.** A fixed test HMAC string tripped the guard
   (E-29); `randomHex(32)` at run time is clean and equally deterministic for the tests.
