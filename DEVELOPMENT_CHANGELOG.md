# Development changelog

Newest first. Record every significant change: date, what changed, why (the user's request), what was verified locally and live. The detailed history before 2026-12-17 (25 commits, 28 Nov – 10 Dec 2026) is in `docs/handover-2026-12-16/03_CLAUDE_HISTORY/DEVELOPMENT_CHANGELOG.md` and `04_GITHUB/COMMIT_HISTORY.md`.

## 2026-12-17 — Redesign step 4: subject → board → time, 5 matching teachers, 3 demo classes
- **Change:** the student home (`/learn`) now starts with **Find your teacher**: pick one subject (from the Super Admin's list), a board and a weekly 1-hour time (IST). The subject is then locked; board and time can be changed. The student sees up to **5 matching teachers** (teaches that subject, for that board, free at that time, active, subscription paid or in grace), in an order that stays the same all day. Each card shows the next demo time and a **Book demo** button. **3 free demos per student**: a demo counts once its hour has passed, so the counter goes "3 demos left → 2 → 1 → No demos left". At most 3 booked at once, one per teacher; each demo lands in a different week (all are in the student's one slot) and the teacher's batch size caps demos at the same time. Student or teacher can cancel before the start; a cancelled demo doesn't count. Demo video rooms: `/meet/demo/[id]` → Jitsi `NexoraTutors-demo-<code>` (student from 15 min before, teacher from 1 hour). Teacher dashboard: **Demo classes** list (upcoming with Join/Cancel, last 30 days). The teacher is notified of bookings; the other side of a cancellation is notified. Admin Students tab: "Looking for" (subject · board · time) and demos done/booked. Existing students see the picker on their next visit (no code needed).
- **Database (additive):** new tables `student_preferences` (one row per student) and `demo_bookings` (RLS: student and teacher read their own, platform-only writes). Migration `20261217150000_student_demos`.
- **Why:** redesign step 4 (user: "Start step 4").
- **Verified locally:** `test:market` 23/23 (new check: slot-time maths, validation, subject lock, 5 shown, only matching teachers, stable order, one per teacher, batch size, different weeks, max 3, cancel by student/teacher gives the demo back, RLS read/write, join windows, counter 3 → 2 → 1 → 0, can't cancel once started); typecheck and build pass; browser run-through: new student signs up → picks Physics / CBSE / Monday 5–6 pm → sees 5 teachers → books a demo (counter shows "1 booked") → teacher sees it on the dashboard; admin Students tab shows the choice and demos.
- **Not decided yet (user):** what happens after the 3 demos.

## 2026-12-17 — Redesign step 3: student sign-up with phone, parent's phone and email code
- **Change:** student sign-up now asks for name, email, phone, parent's phone and password. Phones must be 10-digit Indian mobiles (stored as `+91…`). Once Gmail sending is set up (`EMAIL_PROVIDER=smtp` + `SMTP_*` in Vercel), the student gets a 6-digit code by email and the account is only created after they enter it (code valid 10 minutes, 5 wrong tries, "Send a new code" up to 5 an hour). **Until Gmail is set up, students sign up straight away without a code** (so live sign-up keeps working); the page wording follows the setting. Account page: students can edit phone and parent's phone. Admin console: new **Students** tab with phone, parent's phone, email confirmed and join date (visible only to the Super Admin). Daily cron deletes unfinished sign-ups older than 24 h. Teacher sign-up unchanged. Fixed leftover "free for students to ask" wording on the sign-in panel.
- **Database (additive):** `users` gets `parentPhone text` and `emailVerifiedAt timestamp`; new table `signup_codes` (pending sign-ups: details, hashed password, hashed code, tries, expiry; RLS platform-only read and write). Migration `20261217120000_student_signup_otp`.
- **Why:** redesign step 3 (user: "Start step 3").
- **Verified locally:** `test:market` 22/22 (new check: phone validation, direct sign-up without email set up, code emailed, no account before the code, wrong-code counter, new code replaces old, lock after 5 wrong tries, expiry, success stores both phones and marks email confirmed, code can't be reused, pending rows hidden from users by RLS); typecheck and build pass; browser run-through of sign-up → wrong code → right code → student home, Account page phones, admin Students tab.
- **Note:** switching `EMAIL_PROVIDER` to `smtp` also makes the app's other emails (notifications, password reset) actually send.

## 2026-12-17 — Redesign step 2: teacher profile (subjects, boards, time slots, batch size)
- **Change:** the teacher Profile page now has three parts: *About you*; *What you teach* (subjects from a fixed list, boards CBSE/ICSE/State Board/IB/IGCSE, students per batch); *When you're available* (weekly grid of 1-hour slots, 6 am–10 pm IST). New public teacher page `/teachers/[slug]` (subjects, boards, batch size, available times by day, classes); class pages show boards and batch size and link to it. Teacher dashboard shows a "Finish your profile" banner until subjects, boards, batch size and slots are set. Super Admin can edit the subject list in Settings → Subjects (stored in `platform_settings` key `subjects`; default 11 school subjects). Old free-text subjects already on a profile stay valid.
- **Database (additive):** `teacher_profiles` gets `boards text[]` (default empty) and `batchSize int` (1–100, nullable); new table `teacher_slots` (teacher, weekday, start hour; RLS: everyone reads, platform-only write; granted to `batchwise_runtime`). Migration `20261217090000_teacher_profile_slots`.
- **Why:** redesign step 2 (user: "Start step 2").
- **Verified locally:** `test:market` 21/21 (new check covers validation, slots, RLS, public page, subject-list editing; suspended teacher's page is hidden); typecheck and build pass; browser check of teacher profile save (subjects, boards, batch size, 4 slots persisted after reload; dashboard banner disappears), public teacher page, and admin Settings → Subjects.

## 2026-12-17 — Redesign step 1: chats and Posts by students removed
- **Change:** removed student–teacher chats, quick-question buttons, the optional AI assistant and Posts by students (requirements): pages `/t/chats`, `/learn/chats/[id]`, `/t/requests`, `/learn/requests` (now 404), their menus, components, server actions and services (`ai.ts`, `requests.ts`), and all marketing text about chats/AI. Teacher dashboard, student home, admin console, pricing, sign-up and home pages updated. `quotaFor` replaced by `subscriptionFor` (subscription + active flag). Teacher "Quick questions" field kept as **Common questions**, shown on the class page. Fixed a small wrapping glitch on the teacher dashboard.
- **Database:** no change. Old chat and requirement rows stay in `post_chats`, `post_chat_messages`, `student_requests`, `request_responses` (unused); subscription rows still store `chatQuota` (unused).
- **Why:** user's redesign request (remove chat and related features; plan approved 17 Dec).
- **Verified locally:** `test:market` 20/20 (the 7 chat/requirement checks removed with the features; subscription checks rewritten without chat quota); typecheck and build pass; browser check of home, classes, class page, pricing, sign-up, teacher dashboard, My posts, student home and admin tabs (no chat/AI wording; old chat and requirement URLs return 404).
- **Not removed:** the `@anthropic-ai/sdk` package (now unused; can be removed later).
- **Follow-up (same day):** after going live, found two leftover "ask a question" phrases shown when a teacher has no QR (class page and join error); reworded and pushed.

## 2026-12-17 — D1: students a teacher adds join free
- **Change:** when a teacher adds a student (dropdown or email), the enrolment is recorded as WAIVED (no ₹100 fee, so no ₹30/₹70 split), marked by the teacher. The teacher can remove students they added free; students the Super Admin waived or who paid still can't be removed by the teacher. Students who join by themselves still owe ₹100. The student's notification says there's no fee; the class page shows "No fee for you ✓"; "My classes" shows "Free"; the roster badge says "Added free". The teacher QR is still required to add students (unchanged rule). No database change (uses the existing WAIVED status and `markedById`).
- **Files:** `src/server/marketplace/service.ts` (`enrollStudent`, `removeStudent`, `classRoster`), `src/components/market/students.tsx`, `src/app/classes/[id]/page.tsx`, `src/app/learn/page.tsx`, `scripts/e2e-marketplace.ts`.
- **Why:** user asked for D1 ("Do D1 free adds").
- **Verified locally:** `test:market` 27/27 (roster step extended: free status, no pending fee or platform share, teacher can remove free adds, can't remove paid or admin-waived, self-join still DUE); typecheck and build pass; checked the Students window in a local browser.
- **Existing data:** the one production enrolment keeps its current status; only new teacher adds are free.

## 2026-12-17 — README cleanup
- **Change:** removed the demo passwords from `README.md` (emails kept; the seed still prints the password locally), corrected the test count (20 → 27), listed `STORAGE_PROVIDER=database`, dropped the outdated "login emails" note (feature removed 02 Dec) and the old "Bright Academy" example. No app code changed.
- **Why:** user asked to push the docs and clean up the README (roadmap P0-1 / K3, K8).
- **Note:** the old passwords stay visible in git history, so changing the Super Admin password at `/account` is still the real fix.

## 2026-12-17 — Takeover by a new Claude account
- **Change:** no application code changed. Added project memory files (`CLAUDE.md`, `PROJECT_CONTEXT.md`, `DEVELOPMENT_CHANGELOG.md`, `PENDING_WORK.md`, `DECISIONS.md`) and preserved the handover package docs in `docs/handover-2026-12-16/`.
- **Verified (read-only):** GitHub `main` at `e6feb87`, identical to the handover source; Supabase schema counts match the docs; Vercel latest production deployment READY on `e6feb87`; env var names match (not decrypted); no runtime errors in 7 days.
- **Verified locally:** fresh Postgres 16, 12 migrations + seed, `test:market` 27/27, typecheck and build pass.
- **Not verified:** the live pages themselves (this session's network can't reach the site yet).

## Summary of earlier work (before takeover)
| Date | Main change |
|---|---|
| 2026-11-28 | Initial multi-tenant academy SaaS "Batchwise"; deployed to Vercel + Supabase schema `batchwise` |
| 2026-12-01 | Teacher marketplace (posts, chat assistant, ₹200 plan, ₹100 fee 30/70, admin ledger) |
| 2026-12-02 | Organisation system removed (marketplace only); yearly plan; affiliates (20%, no limit); quick questions |
| 2026-12-03 | Calendar with Jitsi; "My posts"; weekly timetables; teachers add students; posts by students |
| 2026-12-10 | QR payments (platform QR for subscriptions, teacher QR for fees); QR mandatory; favicon; rebrand to Nexora Tutors |
| 2026-12-16 | Handover package produced (no code changes) |
