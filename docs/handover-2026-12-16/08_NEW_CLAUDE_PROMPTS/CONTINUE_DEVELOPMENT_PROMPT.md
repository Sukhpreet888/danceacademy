# CONTINUE DEVELOPMENT PROMPT
Use this in a **new or later session**, after the master context prompt has been used once. Replace the last line with the task you want.

---

Continue development of **Nexora Tutors** (repo `Sukhpreet888/danceacademy`, branch `main`; Vercel project `danceacademy`; Supabase project `lqhyqkhlwlsxoazousif`, schema `batchwise`).

Before you change anything:
1. Pull the latest `main` and read `git log --oneline -10`.
2. Re-read the handover docs that matter for this task: `IMPORTANT_DECISIONS.md`, `BUSINESS_LOGIC.md`, `FEATURE_DOCUMENTATION.md` and `07_PENDING_WORK/*` (from the migration package, if available), plus `src/lib/marketplace.ts` and the relevant `src/server/marketplace/*` service.
3. Confirm Supabase and Vercel access with read-only calls.

How to work:
- **Process:** plan briefly, implement, then add or extend checks in `scripts/e2e-marketplace.ts`. Run `npm run typecheck`, `npm run build` and `npm run test:market` on a **local** database. Clear `rate_limits` first.
- **Schema changes:**
  - Add a Prisma migration locally.
  - Apply the same additive SQL to production with Supabase `apply_migration`, starting with `SET LOCAL search_path TO batchwise, public;` and without any `_prisma_migrations` insert.
  - Give new tables RLS, policies and grants to `batchwise_runtime`.
  - Do this **before** pushing the code.
- **Deploy:** push to `main` (that is the deploy), then check that the Vercel deployment is READY and, if possible, the live page.
- **Don't** remove existing features, run destructive SQL, run the seed against production, touch other Supabase schemas, or handle secret values. Ask me first when unsure.
- **Report:** what changed, what you tested locally, what you verified live, and anything left for me (for example, keys to add in Vercel).

Task: <describe the change you want here>
