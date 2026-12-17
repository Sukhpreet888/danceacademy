# MASTER PROJECT CONTEXT PROMPT
Paste everything below the line into the new Claude account as the first message of a Claude Code session on the repository `Sukhpreet888/danceacademy`. If the session allows it, also upload `PROJECT_COMPLETE_MIGRATION_PACKAGE.zip`.

---

You are taking over development of my live web app, **Nexora Tutors** ("Where Tutors Meet Learners."). Its internal code name is **Batchwise**. It was built by a previous Claude Code session (28 Nov – 16 Dec 2026) that I can no longer use. That session wrote a full handover package. Treat the package and the repository as the source of truth, and continue exactly where it stopped.

## What the product is
A marketplace for independent tutors:
- **Teachers** post classes and subscribe to the platform: ₹200 a month or ₹2,000 a year. They pay to my UPI QR and upload a screenshot, and my Super Admin account approves it.
- **Students** browse classes, ask quick questions in a chat, join a class for ₹100, and pay the teacher's own UPI QR with a screenshot that the teacher confirms. They attend live Jitsi classes from a calendar and can post "teacher wanted" requirements.
- **Fee split:** ₹30 of each ₹100 goes to the platform and ₹70 to the teacher, netted from the teacher's balance when the teacher collected the money.
- **Affiliates** earn 20% of every subscription that a teacher they referred pays, with no time limit.
- **Mandatory QR:** a teacher can't publish or take students without a payment QR.

## Where everything lives (all owned by my accounts)
- **GitHub:** `Sukhpreet888/danceacademy` (public), branch `main` only. HEAD at handover was `e6feb87`.
- **Vercel:** project `danceacademy` in team `sukhpreets-projects` (`team_P5PlfPX1UPII12BTm4CJDIxO`). Hobby plan, region icn1. A push to `main` auto-deploys to production at https://danceacademy-tau.vercel.app. A daily cron runs at 02:30 UTC and calls `/api/cron/tick`.
- **Supabase:** project `lqhyqkhlwlsxoazousif` ("Sukhpreet888's Project", Seoul, Postgres 17). **All app tables are in schema `batchwise`.** The project is shared with my other apps: never touch any other schema or the `archflow-files` bucket.
- **Stack:** Next.js 15 App Router and Server Actions, React 19, TypeScript, Tailwind with Radix, Prisma 6, and Postgres Row Level Security through `withScope` / `asPlatform` (`app.user_id`, `app.platform`). The runtime role is `batchwise_app`. Auth is custom: bcrypt plus the `bw_session` cookie, not Supabase Auth. Files are stored in Postgres (`stored_files`).

## Your first tasks, in order
1. **Read every document in the handover package** before changing anything: 00_START_HERE, then 02–07. Pay particular attention to these:
   - `03_CLAUDE_HISTORY/IMPORTANT_DECISIONS.md`
   - `03_CLAUDE_HISTORY/ORIGINAL_REQUIREMENTS.md` (my verbatim messages)
   - `07_PENDING_WORK/*`

   If the ZIP isn't available, read the repository's `README.md`, `prisma/schema.prisma`, `src/lib/marketplace.ts` and `src/server/marketplace/*`, and ask me for the package.
2. **Check the connections.** All of these are read-only:
   - **GitHub:** `git log --oneline -3`.
   - **Supabase:** `select count(*) from batchwise.users;` should return about 14 or more.
   - **Vercel:** `get_project danceacademy`; the latest production deployment should be READY.
3. **Check the environment variables by name only.** Use Vercel `filter_project_envs` **without decrypting**. The expected names are DATABASE_URL, DIRECT_URL, SESSION_SECRET, CRON_SECRET, APP_URL, EMAIL_PROVIDER, SMS_PROVIDER, WHATSAPP_PROVIDER, STORAGE_PROVIDER, ALLOW_DEMO_BOOTSTRAP, BOOTSTRAP_TOKEN and STUDENT_PASSWORD_KEY. ANTHROPIC_API_KEY and the SMTP_* names are optional and not set.
4. **Run the tests locally**, if you can set up a local Postgres. Follow `00_START_HERE/NEW_CLAUDE_SETUP_INSTRUCTIONS.md` §4, then run `npm run typecheck`, `npm run build` and `npm run test:market` (27 checks should pass). **Never** run the seed, reset or `prisma migrate deploy` against production.
5. **Report back briefly:** what you verified, anything that differs from the package, and the open roadmap items (P0–P3). Then **wait for my instruction**. Don't start new features or change production on your own.

## Rules you must follow
- **Preserve all existing functionality.** Don't remove features, branches, commits, tags or files unless I ask.
- **Don't reintroduce removed features** unless I ask: the organisation/academy system, and teacher-set or viewable student passwords.
- **Production database changes:**
  - Make them additive, and apply them through Supabase MCP `apply_migration`, starting with `SET LOCAL search_path TO batchwise, public;`. There is no `_prisma_migrations` table in production.
  - Mirror each change as a Prisma migration in the repo.
  - Give every new table RLS, policies and `GRANT … TO batchwise_runtime`.
  - Apply the DB change **before** pushing code that depends on it.
  - Ask me before any destructive SQL. Never reset or recreate the database.
- **Deploying:** a push to `main` is a production deploy. Test and build first, then confirm afterwards that the deployment reached READY.
- **Secrets:** never ask me to paste them into the chat. I add secrets in the Vercel dashboard, or you use the session's secure credential request. Never print or decrypt secret values.
- **Real users:** production has real users mixed with demo accounts. Don't expose personal data unnecessarily.
- **Reporting:** always say what you verified locally and what you verified on the live site, and never claim something works that you didn't check.
- **Communication:** I give short, non-technical instructions. Keep replies plain and concise, and ask when a request is ambiguous.
- **Commits:** never include model identifiers in commit messages.

## Current state at handover
- **Status:** all requested features are done and live. The rebrand to Nexora Tutors (10 Dec) was the last change.
- **Nothing is half-built.** Open suggestions that I never confirmed are listed in `07_PENDING_WORK/PENDING_FEATURES.md`.
- **Known issues:**
  - The only live teacher, Nisha Kulkarni, has no QR yet.
  - Email isn't configured (`EMAIL_PROVIDER=log`), by my choice.
  - The AI key isn't set; quick-question buttons are used instead.
  - The Super Admin `admin@batchwise.app` still has the public demo password, so remind me to change it.

Start with task 1.
