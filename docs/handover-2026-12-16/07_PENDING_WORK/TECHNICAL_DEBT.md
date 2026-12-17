# Technical debt

| # | Item | Notes |
|---|---|---|
| T1 | Internal name `batchwise` everywhere (package, DB schema and roles, `bw_session` cookie, `admin@batchwise.app`, `public/pay/batchwise-qr.jpg`) | Deliberately kept at the rebrand. Renaming the schema or roles would need coordinated DB and env var changes |
| T2 | Repo and Vercel project named `danceacademy`; URL `danceacademy-tau.vercel.app` | Historical. A custom domain fixes the URL |
| T3 | Unused deps: `exceljs`, `pdf-lib`, `recharts` (no imports in `src/`) | Left over from the removed organisation system; also listed in `serverExternalPackages` |
| T4 | Dead or disabled code: `/api/admin/bootstrap` and `src/server/seed/demo.ts` used by it | Disabled by env; could be deleted |
| T5 | No ESLint config; `eslint.ignoreDuringBuilds: true` | `npm run lint` isn't meaningful |
| T6 | No FK constraints on the `*UserId` columns and some `teacherId` columns | See `05_SUPABASE/TABLE_RELATIONSHIPS.md` |
| T7 | Production migrations applied by hand through MCP; no `_prisma_migrations` table in production | Keep the local Prisma migrations as the source of truth and mirror them by hand |
| T8 | Preview env shares the production DB | See K4 |
| T9 | Unused env vars in Vercel: `STUDENT_PASSWORD_KEY`; `SESSION_SECRET` is set but not read by the code | Harmless |
| T10 | Only e2e tests (`scripts/e2e-marketplace.ts`, 27 checks, needs a local DB); no unit tests and no CI | Add CI later if wanted |
| T11 | Some enum values left over from the organisation era (e.g. `RecipientType` GUARDIAN, STAFF, LEAD) | Harmless |
| T12 | Supabase project shared with other apps | Be careful with any project-level setting (pausing, upgrades, auth config) |
