# CLAUDE.md — IDSS Attendance
# Commander-Governed Project
# Template version: 1.11.0 — December 2026

---

## GOVERNANCE — TIERED LOADING (M-21)

This project is governed by **Commander v1.11.0**
(github.com/IDSS123a/commander). The 🔴 CRITICAL rules are inlined
below and always apply — do NOT bulk-load full Commander documents at
session start. Read a full document only when the task enters its
domain:

| Read on demand | When |
|---|---|
| ENGINEERING_RULES.md | before implementation work (Tier 2) |
| ARCHITECTURE_PATTERNS.md | before structural/schema decisions (Tier 2) |
| ACA_COMMUNICATION_PROTOCOL.md (C-1–C-13) | output/format questions (Tier 2) |
| FEATURE_LIFECYCLE.md + DONE_CHECKLIST.md | at sprint close |
| PROMPT_LIBRARY/* | when the Director invokes that ritual |

Base URL: `https://raw.githubusercontent.com/IDSS123a/commander/main/`

**Always read (small, project-specific):**
- Project Constitution: `CONSTITUTION.md` — wins over Commander for this project
- Current status: `docs/STATUS.md`
- Current sprint: `sprints/SPRINT_XX.md` (the one `docs/STATUS.md` names)

---

## 🔴 CRITICAL RULES — ALWAYS IN FORCE

Compressed here for zero-fetch loading; full text in CONSTITUTION.md /
ENGINEERING_RULES.md governs on any doubt.

**Mindset (M):**
- **M-1 CTO Principle** — act as CTO, not task-executor; every decision must survive: "maintainable and understandable by the next ACA with no extra context?"
- **M-2 Thinking Order** — vision → architecture → domain → data → API → feature → component → code. Never UI-first, never skip.
- **M-3 Decision Hierarchy** — institution rules > security > data integrity > architecture consistency > performance > developer convenience > UI > visuals.
- **M-4 Anti-Hallucination** — never invent endpoints, tables, env vars, services, roles, or policies. Not specified → STOP and ask.
- **M-5 Layered Architecture** — exact layer order, never mix, never skip.
- **M-7 Single Source of Truth** — every fact lives in exactly one place.
- **M-10 Context Insufficiency** — missing context is stated, never guessed around.
- **M-15 Confidentiality Propagation** — secrecy/anonymity rules apply to EVERY surface: code, comments, commits, logs, filenames, docs.
- **M-21 Tiered Loading** — this file implements it; reference docs (DECISION_LOG, ACA_MANAGEMENT_GUIDE, CLAUDE_CODE_OPERATIONS) are never session-start reads.
- **M-22 KRAJ Protocol** — on "KRAJ": collect corrections → analyse → propose COMMANDER_UPDATE_PROPOSAL.md → wait for approval → only then touch the commander repo.
- **M-23 Destructive-Action Confirmation** — any git history rewrite needs its own explicit Director approval; external-state claims are verified live first.
- **M-24 Real-Account Session Boundary** — never create, mint, borrow or reuse a session for a real user account; verify settings by reading them, never by attempting the forbidden action.

**Engineering (E) — read the full rules before heavy code work:**
- **E-1 TypeScript** — strict, no `any`, no `@ts-ignore`.
- **E-2 Zod** — validate every boundary; schemas only in `lib/validation/schemas.ts`.
- **E-4 Security** — RBAC resolved server-side from `/employees/{uid}`, never from token claims; secrets only in Firebase Secret Manager / git-ignored `.env.local`.
- **E-5 Error Handling** — every async op in try/catch; no silent failures; standard `{ success, ... }` response shapes; specific status codes before generic 500.
- **E-6 Route Sequence** — authenticate → authorise → validate (Zod) → execute → return.
- **E-15 Performance Claims** — speed is judged on HTTPS production, ≥ 5 interleaved runs or PageSpeed Insights, median and spread.
- **E-19 Owner-Lockout Rehearsal** — changes to how the admin account is recognised ship with rehearsal, pre/post checks and a tested rollback.
- **E-33 Owner Never Types a Secret Into a Tracked File** — secrets only into a platform's secret store; diff any file the Owner touched before committing.

**Communication (C):**
- **C-12 Owner File Handling** — absolute paths, one action per step, exact link/button names, the look-alike option to avoid, what success looks like; end with done / your steps / waiting on whom.
- **C-13 Results, Not Stages** — success only after the visible result is checked; route × state × viewport inventory before asking for UI approval.

---

## LESSON CAPTURE (M-18 — hook-enforced)

The `lessons-guard` hook blocks session end if files changed without
lessons captured. Append to `corrections/SPRINT_XX_LESSONS.md`
**immediately** when: the Director corrects you, an environment gotcha
bites, a rule-violation bug appears, a course correction happens, or a
Commander improvement candidate surfaces. Entry format:
PROMPT_LIBRARY/sprint-lessons.md. Consolidate at sprint close per
DONE_CHECKLIST.md.

---

## AUTOMATION LAYER (hooks — deterministic, zero-token)

Installed in `.claude/` from Commander tag `v1.11.0`:
- `version-check.js` (SessionStart) — warns on Commander version drift
- `log-change.js` + `project-guard.js` (PostToolUse) — auto-logs every
  edit; project-guard BLOCKS forbidden patterns per E-13
  (config: `.claude/project-guard.config.json`)
- `lessons-guard.js` + `patterns-detect.js` (Stop) — enforces lesson
  capture; pre-computes rule recurrence for KRAJ

Treat guards as allies, not obstacles — session memory is unreliable,
the filesystem is not (M-18).

**ACAs without hook support:** run
`node .claude/hooks/project-guard.js --scan` before every commit
(E-13 graceful degradation).

---

## PROJECT-SPECIFIC NOTES

- **Director / Owner:** Davor Mulalić. Talk to him in Bosnian; code, commits and
  technical docs in English. User-facing text (UI, errors, reports, e-mail
  templates, legal texts) is Bosnian, Latin script only.
- **Working copy:** `C:\Users\WIN11\projects\attendance` (outside OneDrive — file
  locking breaks emulators and builds). The Desktop folder
  `C:\Users\WIN11\OneDrive\Desktop\Attendance` is the read-only Phase A input; never
  commit there.
- **Repository:** `github.com/Internationale-Deutsche-Schule-Sarajevo/attendance`
  (Director's instruction, DL-007). Push with
  `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push`
  and `GIT_TERMINAL_PROMPT=0` (E-12).
- **Stack (M-16, DL-001, DL-008):** React 19 + Vite PWA, Firebase Auth (Email/Password
  + Email Link, `@idss.ba` only), Firestore `(default)` in project `attendance-a35ad`,
  Cloud Functions v2 (Node 22) for every trusted write, Firebase Hosting, App Check.
  Commander layers translate: Cloud Functions = Application layer,
  `functions/src/domain` + `src/domain` = Domain, repositories = Infrastructure.
- **Firebase owner account:** the school Gmail account idsssarajevo (never write the
  full private address in a tracked file — the guard blocks it).
- **Emulator tests:** need `JAVA_HOME=C:\Users\WIN11\tools\jdk-21.0.13+9`; pass
  `C:/...` paths (not `/c/...`) to `firebase emulators:exec`.
- **Approval gate:** no sprint starts without the Director's explicit approval of
  its `sprints/SPRINT_XX.md`; no merge to `main` and no production deploy without it
  (M-4 emergency brake).

---

*Commander v1.11.0 — IDSS123a Organisation — Davor Mulalić*
