# Vercel deployment

| Setting | Value |
|---|---|
| Team | `sukhpreets-projects` (`team_P5PlfPX1UPII12BTm4CJDIxO`), Hobby plan |
| Project | `danceacademy` (`prj_rccbB6Ym3opEsqZMFGS8xj1WA1UG`) |
| Git repo | `Sukhpreet888/danceacademy`, production branch `main` (auto-deploy on push) |
| Framework preset | Next.js (auto-detected) |
| Build command | default: `next build`. `npm install` runs `postinstall` → `prisma generate` |
| Output | default Next.js output (`.next`) |
| Root directory | repository root |
| Node.js | 26.x (project setting) |
| Region | `icn1` (Seoul), set in `vercel.json`, next to the Supabase DB in ap-northeast-2 |
| Cron | `30 2 * * *` (02:30 UTC daily) → `GET /api/cron/tick`. Vercel sends `Authorization: Bearer $CRON_SECRET`. Hobby allows only daily crons. |
| Domains | `danceacademy-tau.vercel.app` (production). Also `danceacademy-sukhpreets-projects-dc4a7860.vercel.app` and `danceacademy-git-main-sukhpreets-projects-dc4a7860.vercel.app`. No custom domain. |
| Deployment protection | Vercel Authentication on, for all except custom domains. Preview and generated URLs need a Vercel login; the production alias is public. |
| Latest production deployment (2026-12-16) | `dpl_6o8QNQekyV9ktC3eMUCHZoU6MJwS`, READY, commit `e6feb87` |
| Web Analytics | not enabled |

## vercel.json (verbatim)
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["icn1"],
  "crons": [{ "path": "/api/cron/tick", "schedule": "30 2 * * *" }]
}
```

## next.config.ts (summary)
- **Security headers** on every route.
- **`serverExternalPackages`:** prisma, bcryptjs, exceljs, pdf-lib, nodemailer.
- **Server actions** body limit 2 MB.
- **`eslint.ignoreDuringBuilds: true`**.

## Environments
- **Production:** `main`.
- **Preview:** any other branch (none in use). Preview has the **same** env vars, including the production `DATABASE_URL`, so previews write to the production DB.

## Workflow used so far
1. Change and test locally (`npm run test:market`, `npm run typecheck`, `npm run build`).
2. If the schema changed, apply the migration to Supabase first (additive), using the MCP `apply_migration`.
3. `git push origin main`. Vercel builds and deploys in about 1–2 minutes.
4. Check the deployment state (Vercel MCP `list_deployments` / `get_deployment`) and, where possible, the live site.

## Build errors seen historically
- **Cron schedule:** on the Hobby plan, a cron more frequent than daily fails deployment. That is why it is set to daily.
- **No recent build failures.** All deployments since 01 Dec reached READY.
- **Code and DB out of sync:** for about 20 minutes on 02 Dec, the site errored because code was deployed before the DB migration was approved. **Lesson:** apply DB migrations **before** pushing code that needs them.

## Important considerations
- Pushing to `main` **is** a production deploy.
- Don't change env vars casually. `DATABASE_URL` must keep `pgbouncer=true&connection_limit=1`.
- Env var changes need a redeploy to take effect.
