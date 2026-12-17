# Deployment instructions

## Normal release (existing project, nothing to migrate)
1. Run the local tests and build:

```bash
npm run typecheck && npm run build && npm run test:market
```

2. If the Prisma schema changed, apply the matching SQL to Supabase (schema `batchwise`) with the MCP `apply_migration`, starting with `SET LOCAL search_path TO batchwise, public;`. Do this before step 3.
3. Commit, then push `main`:

```bash
git push origin main
```

4. Vercel deploys automatically. Confirm the deployment is READY (Vercel dashboard, or the MCP `list_deployments` for project `danceacademy`).
5. Smoke test https://danceacademy-tau.vercel.app: `/`, `/classes`, then log in.

## Redeploy without a code change (after changing env vars)
In Vercel: Deployments → **⋯** on the latest production deployment → **Redeploy**.

## Roll back
In Vercel: Deployments → choose an earlier READY production deployment → **Promote to Production** (instant rollback). If the database changed since then, check that the old code still works with the new schema; additive changes are fine.

## Disaster recovery: setting up from scratch in a new Vercel project
Only needed if the existing project is lost.
1. Vercel → Add New → Project → import the GitHub repo. Framework: Next.js; root `/`; default build settings.
2. Add every env var from `ENVIRONMENT_VARIABLES_TEMPLATE.md`, with the values from your password manager or Supabase.
3. Deploy. `vercel.json` sets the region and the cron.
4. Update `APP_URL` if the domain changed, then redeploy.

## Never
- Run `npm run db:seed`, `db:reset` or `prisma migrate deploy` against production.
- Set `ALLOW_DEMO_BOOTSTRAP=true` in production.
