# CLAUDE.md — Nexora Tutors (code name Batchwise)

Permanent instructions for any Claude session working in this repository. Read this first, then `PROJECT_CONTEXT.md`, `DECISIONS.md` and `PENDING_WORK.md`. The full handover from the original build session (28 Nov – 16 Dec 2026) is preserved verbatim in `docs/handover-2026-12-16/`.

## What this is
A live marketplace for independent tutors: teachers post classes and pay a subscription (₹200/month or ₹2,000/year), students join classes for ₹100 (all to the teacher since 17 Dec; was ₹30 platform / ₹70 teacher), affiliates earn 20% of referred teachers' subscriptions. Payments are UPI QR + screenshot + manual approval; there is no payment gateway.

## Where things live
| Thing | Value |
|---|---|
| GitHub | `Sukhpreet888/danceacademy`, branch `main` only (public repo) |
| Live URL | https://danceacademy-tau.vercel.app |
| Vercel | project `danceacademy` (`prj_rccbB6Ym3opEsqZMFGS8xj1WA1UG`), team `team_P5PlfPX1UPII12BTm4CJDIxO`, Hobby, region `icn1`, daily cron 02:30 UTC → `/api/cron/tick` |
| Supabase | project `lqhyqkhlwlsxoazousif`, Postgres 17, **schema `batchwise` only** |

## Hard rules
1. **A push to `main` is a production deploy.** Only push when the user has approved the change. Never put model identifiers in commit messages.
2. **Supabase is shared with other apps.** Touch only schema `batchwise`. Never touch other schemas (archflow, accountsync, public) or the `archflow-files` bucket, and never change project-level settings.
3. **Production DB changes:** additive only, via Supabase MCP `apply_migration`, SQL starting with `SET LOCAL search_path TO batchwise, public;`, no `_prisma_migrations` insert (prod has no such table). Mirror each as a Prisma migration in `prisma/migrations/`. New tables need `ENABLE ROW LEVEL SECURITY`, a read policy, a platform-only write policy, and `GRANT SELECT, INSERT, UPDATE, DELETE … TO batchwise_runtime`. **Apply the DB change before pushing code that needs it.** Ask before any destructive SQL.
4. **Never** run `npm run db:seed`, `db:reset` or `prisma migrate deploy` against production (the seed wipes data). Production has real users mixed with demo accounts.
5. **Secrets:** never ask the user to paste them in chat, never decrypt or print env values. The user adds secrets in Vercel; use the secure credential request if a key is needed.
6. **Don't reintroduce removed features** (organisation/academy system; teacher-set or viewable student passwords) unless asked. Don't remove existing features.
7. **Reporting:** always say what was verified locally and what was verified live. Keep replies short and plain; the user is non-technical.
8. After significant work, update `DEVELOPMENT_CHANGELOG.md`, `PENDING_WORK.md`, and `DECISIONS.md` / `PROJECT_CONTEXT.md` when relevant, and commit them with the code.

## Stack and architecture (short)
Next.js 15 App Router + Server Actions, React 19, TypeScript, Tailwind + Radix (shadcn-style), Prisma 6, Postgres RLS.
- **Auth:** custom (bcrypt + httpOnly `bw_session` cookie, hashed in `auth_sessions`). Not Supabase Auth. `src/middleware.ts` gates `/admin /account /t /learn /affiliate /meet`.
- **RLS:** app connects as `batchwise_app` (member of `batchwise_runtime`, no BYPASSRLS). Every query runs in `withScope({userId})` or `asPlatform(fn)` (`src/server/db.ts`), which set `app.user_id` / `app.platform`. Policies use `batchwise.app_user_id()` / `batchwise.app_platform()`.
- **Actions:** `src/server/actions/*` are thin zod-validated wrappers via `run()` → `ActionResult`; business logic in `src/server/marketplace/*`, `src/server/affiliates/service.ts`, `src/server/services/auth.ts`. Errors: `AppError` (`src/server/errors.ts`).
- **Prices/constants:** `src/lib/marketplace.ts` (`MARKET`), amounts in **paise**. Charge rows store their own price and shares.
- **Files:** stored in Postgres `stored_files` (`STORAGE_PROVIDER=database`); payment proofs are private (`/api/files/proof/...`).
- **Video:** Jitsi rooms `NexoraTutors-<roomCode>`, opened in a new tab.
- **Chats / AI assistant / Posts by students:** removed 17 Dec (redesign). Their DB tables remain but are unused.

## Workflow
1. Pull `main`, read `git log --oneline -10` and the relevant docs/service files.
2. Plan briefly; implement; add or extend checks in `scripts/e2e-marketplace.ts`.
3. Local DB (cloud container has Postgres 16):
   ```bash
   service postgresql start
   su postgres -c "psql -f scripts/db-setup.sql"        # once
   # .env: DATABASE_URL=batchwise_app:app_pw ..., DIRECT_URL=batchwise_owner:owner_pw ..., STORAGE_PROVIDER=local
   npx prisma migrate deploy && npm run db:seed          # LOCAL ONLY
   su postgres -c "psql -d batchwise -c 'DELETE FROM rate_limits'"
   ```
4. Run `npm run typecheck`, `npm run build`, `npm run test:market` (27 checks at handover).
5. If schema changed: Prisma migration locally + `apply_migration` in production first.
6. With the user's approval: commit to `main`, push, then confirm the Vercel deployment is READY (`list_deployments`) and check the live site if network allows.

## Naming
User-facing name is **Nexora Tutors** ("Where Tutors Meet Learners."). Internal name `batchwise` is kept on purpose (package, DB schema/roles, cookie, `admin@batchwise.app`, `public/pay/batchwise-qr.jpg`). Repo/Vercel are called `danceacademy` for historical reasons.
