# Setting up the new Claude account

The infrastructure stays where it is. You are only giving the new Claude account access to it.

## 1. GitHub
1. In the new account, open claude.ai → **Settings → Connectors** (or start a Claude Code session on the web) and connect **GitHub**. Install or authorise the Claude GitHub App for the account `Sukhpreet888`, with access to the repository **`danceacademy`**.
2. Start a Claude Code session with the repository `Sukhpreet888/danceacademy`, branch `main`.
3. Check that the session can see the code. Ask it to run `git log --oneline | head -3`. The top commit should be `e6feb87 Rebrand to Nexora Tutors…` or newer.

The previous session worked in `/home/user/batchwise` and pushed to `main`. A new session will simply clone `danceacademy`, and the folder name doesn't matter.

## 2. Supabase
1. In the new Claude account, connect the **Supabase** connector and sign in with the **same Supabase account** that owns the organisation containing the project "Sukhpreet888's Project" (ref `lqhyqkhlwlsxoazousif`).
2. Ask Claude to run `list_projects` and then a read-only query, for example:
   `select count(*) from batchwise.users;`
   It should return about 14 or more rows.
3. Rules for Claude on this project:
   - Only touch schema **`batchwise`**. The other schemas (archflow, accountsync) and the `archflow-files` bucket belong to other apps.
   - Apply schema changes with `apply_migration` and start the SQL with `SET LOCAL search_path TO batchwise, public;`.
   - There is **no** `_prisma_migrations` table in production, so never run `prisma migrate deploy` against production.
   - Every new table needs `ENABLE ROW LEVEL SECURITY`, a read policy, a write policy limited to the platform, and `GRANT SELECT, INSERT, UPDATE, DELETE … TO batchwise_runtime`.

## 3. Vercel
1. Connect the **Vercel** connector in the new account and sign in with the Vercel user that owns the team `sukhpreets-projects` (`team_P5PlfPX1UPII12BTm4CJDIxO`).
2. Check that it works: ask Claude to run `get_project danceacademy`. The latest production deployment should be READY.
3. The Vercel project is connected to GitHub `Sukhpreet888/danceacademy`, so every push to `main` deploys to production automatically. You don't need any extra deploy step.
4. Environment variables are already set in Vercel. **Don't re-create them.** Claude can list their names with `filter_project_envs` (without decrypting) to confirm they exist. They are listed in `06_VERCEL/ENVIRONMENT_VARIABLES_TEMPLATE.md`.

## 4. Optional: a local or cloud dev database for running tests
The e2e tests (`npm run test:market`) need a **local** Postgres. Never point them at production, because the seed wipes data.

```bash
service postgresql start
```

```bash
psql -U postgres -f scripts/db-setup.sql
```

```bash
cp .env.example .env
```

Fill in `.env` with local values. `DATABASE_URL` is the `batchwise_app` role and `DIRECT_URL` is the `batchwise_owner` role. Set `SESSION_SECRET` and `CRON_SECRET` to any random 32+ character strings.

```bash
npm install && npx prisma migrate deploy && npm run db:seed && npm run test:market
```

Before re-running the tests, clear the rate limits:

```bash
psql "<DIRECT_URL without query string>" -c "DELETE FROM rate_limits"
```

## 5. Hand over context
Paste `08_NEW_CLAUDE_PROMPTS/MASTER_PROJECT_CONTEXT_PROMPT.md` as the first message, and attach or upload this ZIP if the surface allows it. After that, use `CONTINUE_DEVELOPMENT_PROMPT.md` when you want work to resume.

## 6. Secrets
- **Never paste secrets into the chat.** Add or rotate them yourself in Vercel → Project → Settings → Environment Variables.
- **API keys for a host:** in Claude Code on the web, the session can ask for a key through its secure credential form instead.
