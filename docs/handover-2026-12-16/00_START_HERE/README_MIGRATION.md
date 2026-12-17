# README — Nexora Tutors migration package

**Package date:** 2026-12-16
**Source state:** GitHub `Sukhpreet888/danceacademy`, branch `main`, commit `e6feb87` (HEAD). This is the same code that is live on Vercel. The production deployment is `dpl_6o8QNQekyV9ktC3eMUCHZoU6MJwS` (READY).
**Prepared by:** the Claude Code session that built the project (28 Nov – 16 Dec 2026).

The package was built read-only. Nothing in GitHub, Supabase or Vercel was changed, redeployed, reset or deleted to produce it.

## What this project is, in one paragraph
**Nexora Tutors** (tagline *"Where Tutors Meet Learners."*) is a marketplace for independent tutors.
- **Teachers** post classes, pay the platform a subscription (₹200 a month or ₹2,000 a year) and collect ₹100 class fees through their own UPI QR.
- **Students** browse classes, chat about them through quick questions, join and pay, attend live Jitsi classes from a calendar, and post "teacher wanted" requirements.
- **Affiliates** earn 20% of every subscription their referred teachers pay.
- **The Super Admin** approves subscription payment screenshots and keeps the ledger: a ₹30 / ₹70 split of each class fee, payouts and affiliates.

The internal code name is **Batchwise**. The repo, package, database schema and admin email still use that name.

## Read in this order
1. `00_START_HERE/PROJECT_OVERVIEW.md` — what exists, where it lives, and its current state.
2. `00_START_HERE/NEW_CLAUDE_SETUP_INSTRUCTIONS.md` — connecting the new Claude account to GitHub, Supabase and Vercel.
3. `00_START_HERE/PROJECT_HANDOVER_CHECKLIST.md` — tick through this list. `MIGRATION_COMPLETENESS_REPORT.md` covers the QC results, the limitations and your manual actions; `FILE_INVENTORY.md` lists every file.
4. `08_NEW_CLAUDE_PROMPTS/MASTER_PROJECT_CONTEXT_PROMPT.md` — paste this into the new Claude as its first message.
5. Everything else, as needed:

| Folder | Contents |
|---|---|
| 01_SOURCE_CODE | Full tracked source at `e6feb87` (150 files, made with `git archive`). It has no `.env`, `node_modules`, `.next`, `storage/` or `.git`. |
| 02_PROJECT_DOCUMENTATION | Architecture, features, business logic, UI/UX, API (server actions and routes). |
| 03_CLAUDE_HISTORY | Conversation handover, changelog, decisions, original requirements (taken from the real chat transcripts). |
| 04_GITHUB | Repo, branch and commit history, and how to move or clone the repo. |
| 05_SUPABASE | Schema, relationships, RLS policies, functions, storage, migrations. |
| 06_VERCEL | Deployment config, the env var template (names only), deploy instructions. |
| 07_PENDING_WORK | Pending features, known bugs, roadmap, technical debt. |
| 08_NEW_CLAUDE_PROMPTS | Master context prompt and continue-development prompt. |

## Important: nothing secret is in this package
- **Excluded:** database passwords, `SESSION_SECRET`, `CRON_SECRET`, `BOOTSTRAP_TOKEN`, `STUDENT_PASSWORD_KEY`, the local `.env`, and all production user data.
- **Where the real values live:** the Vercel project settings (encrypted) and Supabase (the database role passwords). You keep access to both through your own accounts. See `06_VERCEL/ENVIRONMENT_VARIABLES_TEMPLATE.md`.
- **Already public before this package:** the demo account passwords (for example `admin@batchwise.app` / `Admin@123`). They are in the repository README, and the repository is public. Change the Super Admin password; this is item P0-1 in `07_PENDING_WORK`.

## "Migrating" here means re-connecting, not copying
- **GitHub, Supabase and Vercel are owned by your accounts, not by Claude.** A new Claude account just needs its connectors authorised against those same accounts. You don't need to move or recreate any infrastructure.
- **Where the code lives:** in GitHub (`Sukhpreet888/danceacademy`). The copy in `01_SOURCE_CODE` is a backup and a reference.
- **The history can't be moved:** the previous chat cannot be transferred into a new Claude account. `03_CLAUDE_HISTORY` is the substitute: summaries and verbatim user requests taken from the transcripts.
