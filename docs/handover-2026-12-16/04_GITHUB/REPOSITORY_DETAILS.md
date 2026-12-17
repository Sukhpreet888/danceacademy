# Repository details

| Item | Value |
|---|---|
| URL | https://github.com/Sukhpreet888/danceacademy |
| Visibility | **Public** |
| Owner | GitHub user `Sukhpreet888` |
| Default branch | `main` |
| Branches | `main` only |
| Tags / releases | none |
| Commits | 25, from `c9f0712` (2026-11-28) to `e6feb87` (2026-12-10) |
| Tracked files | 150 (a full copy is in `01_SOURCE_CODE`) |
| Connected to | Vercel project `danceacademy`; every push to `main` deploys to production |
| Package name | `batchwise` 1.0.0 (private) |

**About the name:** the repository is called "danceacademy" only because it was the existing repo available on 28 Nov. Its content is Nexora Tutors (code name Batchwise).

## Top-level structure
```
.env.example          env var names (no values)
.gitignore            node_modules .next .env storage/ *.tsbuildinfo next-env.d.ts test-results/
README.md             product summary, setup, demo accounts (public demo passwords)
next.config.ts        security headers, server actions 2 MB, serverExternalPackages
vercel.json           region icn1, daily cron 02:30 UTC → /api/cron/tick
package.json / package-lock.json
postcss.config.mjs, tailwind.config.ts, tsconfig.json
prisma/               schema.prisma, 12 migrations, seed.ts
public/               logo.png, logo-512.png, pay/batchwise-qr.jpg, pay/demo-qr.svg
scripts/              db-setup.sql, e2e-marketplace.ts, worker.ts
src/app/              routes (see 02_PROJECT_DOCUMENTATION/PROJECT_ARCHITECTURE.md)
src/components/       ui, app, market, auth, admin
src/lib/              marketplace.ts (prices), faq.ts, schedule.ts, utils.ts
src/server/           actions, marketplace, affiliates, services, notify, jobs, web, db, storage
src/middleware.ts     auth cookie gate
```

## Dependencies (package.json)
- **Runtime:** @anthropic-ai/sdk ^1.15.0, @prisma/client ^6.19.3, @radix-ui/react-{avatar,checkbox,dialog,dropdown-menu,label,popover,select,slot,switch,tabs,tooltip}, bcryptjs ^3.0.3, class-variance-authority, clsx, date-fns ^4.4, date-fns-tz ^3.2, exceljs ^4.4, lucide-react, next ^15.5.29, next-themes, nodemailer ^10.6, pdf-lib ^1.17, react / react-dom ^19.3.1, recharts ^2.15, sonner ^2, tailwind-merge ^3.7, zod ^3.25.76.
- **Development:** @types/{bcryptjs,node,nodemailer,react,react-dom}, autoprefixer, eslint ^9 and eslint-config-next (installed but no config committed), postcss, prisma ^6.19.3, tailwindcss ^3.4.19, tailwindcss-animate, tsx ^4.23, typescript ^5.9.3.
- **Leftovers:** `exceljs`, `pdf-lib` and `recharts` are not imported anywhere in `src/`. They were used by the removed organisation features (see TECHNICAL_DEBT).

## npm scripts
`dev`, `build`, `start`, `lint` (no ESLint config is committed), `typecheck`, `db:migrate` (prisma migrate deploy, **local only**), `db:migrate:dev`, `db:seed` (**wipes the DB**), `db:reset`, `worker`, `postinstall` (prisma generate), `test:market`.
