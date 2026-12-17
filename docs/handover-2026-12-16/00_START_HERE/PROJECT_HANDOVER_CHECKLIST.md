# Handover checklist

## Package (done by the outgoing session)
- [x] Source code exported at `e6feb87` (150 tracked files) → `01_SOURCE_CODE`
- [x] 12 Prisma migrations copied → `05_SUPABASE/MIGRATIONS`
- [x] Live schema checked read-only: 22 tables, 242 columns, 34 RLS policies, 2 functions, 0 triggers, 0 views, 0 edge functions
- [x] RLS, functions and full DDL exported as SQL (reference only)
- [x] Vercel settings and env var **names** documented (values excluded)
- [x] User requests extracted verbatim from the chat transcripts → `03_CLAUDE_HISTORY/ORIGINAL_REQUIREMENTS.md`
- [x] Changelog built from git plus transcripts
- [x] Pending work, known bugs and tech debt listed
- [x] Secret scan of the package (see the completeness report delivered with the ZIP)

## You (account owner)
- [ ] Keep access to GitHub `Sukhpreet888`, the Supabase org that owns `lqhyqkhlwlsxoazousif`, and the Vercel team `sukhpreets-projects`
- [ ] In the new Claude account, connect GitHub, Supabase and Vercel (see `NEW_CLAUDE_SETUP_INSTRUCTIONS.md`)
- [ ] Paste `MASTER_PROJECT_CONTEXT_PROMPT.md` into the new Claude
- [ ] Change the Super Admin password (`admin@batchwise.app`), because the default is public in the README
- [ ] Optional: remove the unused `STUDENT_PASSWORD_KEY` and `BOOTSTRAP_TOKEN` from Vercel (they do nothing now; see TECHNICAL_DEBT)
- [ ] Optional: decide whether the repo should be private
- [ ] Optional: ask Nisha Kulkarni to add her payment QR

## New Claude (first session)
- [ ] Read every document in this package
- [ ] `git log --oneline | head` shows `e6feb87` or newer
- [ ] Supabase read-only `select count(*) from batchwise.users` works
- [ ] Vercel `get_project danceacademy` shows the latest deployment READY
- [ ] `filter_project_envs` (no decrypt) lists the 12 expected names
- [ ] Local DB set up, and `npm run test:market` shows 27 passing (if a dev DB is available)
- [ ] `npm run typecheck` and `npm run build` pass
- [ ] Wait for the user's next instruction; don't change production unprompted
