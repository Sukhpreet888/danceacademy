# Nexora Tutors

A marketplace for independent teachers, their students and affiliates.

| Area | What's included |
| --- | --- |
| Teachers | Sign up (`/signup/teacher`) · post classes on the public marketplace (`/classes`) · per-post student chat answered by a Claude class assistant, with the teacher able to reply or take over · earnings, billing and plan switching (`/t/earnings`) |
| Teacher plans | **Monthly** ₹200/month or **Yearly** ₹2,000/year (2 months free). Both include 200 AI chats every month and a 7-day grace period to pay. Switching while a period is unpaid applies immediately; otherwise from the next renewal |
| Students | Browse classes, ask the assistant or the teacher anything, join a class for ₹100 (₹30 platform / ₹70 teacher) |
| Affiliates | Anyone can apply (`/affiliates` → `/affiliate`). Super Admin approves. Approved affiliates get a referral link (`/r/<code>`, remembered for 60 days); teachers who sign up through it earn the affiliate **20% of every subscription they buy (monthly or yearly), with no time limit**. No self-referrals; commission is reversed if a payment is marked unpaid |
| Super Admin | Teachers & earnings ledger (`/admin`): mark subscriptions and class fees paid, record teacher payouts, suspend teachers · Affiliates (`/admin/affiliates`): approve/reject/suspend, commission, record payouts · audit logs · settings & jobs |

Money is tracked, not collected: the platform records what is due and paid.

## Tech stack

Next.js 15 (App Router, Server Actions, TypeScript) · Tailwind CSS with shadcn-style Radix components · PostgreSQL 16 with row-level security · Prisma 6 · zod · Anthropic SDK.

## Getting started

Prerequisites: Node 20+ and PostgreSQL 14+ (with the `citext` and `btree_gist` extensions available).

```bash
npm install
```

Create the database roles once, as a Postgres superuser (`scripts/db-setup.sql`):

```bash
psql -U postgres -f scripts/db-setup.sql
```

```bash
cp .env.example .env   # then set DATABASE_URL (runtime role) and DIRECT_URL (owner role)
```

```bash
npm run db:migrate     # applies schema + RLS policies + constraints
```

```bash
npm run db:seed        # demo data (wipes the database first)
```

```bash
npm run dev            # http://localhost:3000
```

```bash
npm run worker         # background job: email/notification delivery
```

### Demo accounts (after seeding, local only)

The seed creates these accounts. Their shared demo password is printed at the end of `npm run db:seed` and shown on the local login page (never in production).

| Role | Email |
| --- | --- |
| Super Admin | admin@batchwise.app |
| Teacher (monthly) | priya@example.com |
| Teacher (yearly, referred by Meera) | rohan@example.com |
| Student | student@example.com |
| Affiliate (approved) | affiliate@example.com |
| Affiliate (pending application) | applicant@example.com |

**Never run the seed against production:** it wipes the database first. Production passwords are not the demo ones.

In development, email uses the **log** adapter: messages are written to the console and to `storage/outbox.log`, and password-reset links are shown on screen.

## Tests

```bash
npm run test:market    # 27 checks: chats & quick questions, 30/70 split, plans, affiliates, payouts, RLS, calendar, requests, QR payments
```

```bash
npm run typecheck
```

## Configuration

All credentials come from environment variables (`.env.example` lists them). No secret is sent to the browser.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Runtime connection. Must be a **non-owner** role without `BYPASSRLS` (member of `batchwise_runtime`). |
| `DIRECT_URL` | Owner connection, for migrations and seeding only. |
| `APP_URL` | Absolute URL used in emails (invites, password resets). |
| `CRON_SECRET` | Bearer token for `/api/cron/tick`. |
| `EMAIL_PROVIDER` | `log` \| `smtp` (+ `SMTP_*`, `EMAIL_FROM`) |
| `SMS_PROVIDER` | `log` \| `twilio` \| `webhook` |
| `WHATSAPP_PROVIDER` | `log` \| `twilio` \| `meta` \| `webhook` |
| `ANTHROPIC_API_KEY` | Enables the marketplace class assistant (Claude). Without it, chats go to the teacher only. Optional `ANTHROPIC_MODEL` overrides the model. |
| `STORAGE_PROVIDER` | `local` \| `database` (files in Postgres, used in production) \| `supabase` (+ `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`) |

### Deploying on Supabase + Vercel

The app can live in its own schema (e.g. `batchwise`) of an existing Supabase project, or in a dedicated project.

1. **Database (Supabase SQL editor, as `postgres`).** Create the `batchwise_runtime` and `batchwise_app` roles (see `scripts/db-setup.sql`). Then:
   - create the schema;
   - `CREATE EXTENSION citext SCHEMA batchwise` and `CREATE EXTENSION btree_gist SCHEMA extensions`;
   - `ALTER ROLE batchwise_app SET search_path TO batchwise, extensions`;
   - apply each `prisma/migrations/*/migration.sql` with `SET search_path TO batchwise, extensions` first.
2. **Connection.** Point `DATABASE_URL` at the Supavisor **transaction pooler** as the runtime role:

   ```
   postgresql://batchwise_app.<project-ref>:<pw>@aws-<n>-<region>.pooler.supabase.com:6543/postgres?schema=batchwise&pgbouncer=true&connection_limit=1
   ```

   Vercel has no IPv6, so the direct `db.<ref>.supabase.co` host can't be used.
3. **Vercel.** Import the GitHub repository and set the environment variables, including `STORAGE_PROVIDER=database`. `vercel.json` pins functions to `icn1` (Seoul, next to the database) and schedules a daily `/api/cron/tick`; Hobby plans allow daily crons only. For faster email delivery, call `/api/cron/tick` every 5 minutes from any external scheduler with `Authorization: Bearer $CRON_SECRET`.
4. **Demo data (optional, first run only).** Set `ALLOW_DEMO_BOOTSTRAP=true` and `POST /api/admin/bootstrap` with the cron bearer token. The endpoint refuses to run if any user exists. Remove the variable afterwards.

### Email setup

Set these in Vercel (Project → Settings → Environment Variables), then redeploy:

| Variable | Example |
| --- | --- |
| `EMAIL_PROVIDER` | `smtp` |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `587` (Gmail) · `smtp-relay.brevo.com` / `587` (Brevo) · `smtp.resend.com` / `465` (Resend) |
| `SMTP_USER` / `SMTP_PASS` | the account login and an app password or SMTP key |
| `EMAIL_FROM` | `Nexora Tutors <you@yourdomain.com>`. Must be an address the provider lets you send from |

Then use **Super Admin → Settings & jobs → Send test email**.

- **Delivery timing:** messages are sent right after the action that created them, not only by the scheduler.
- **Stale messages:** anything queued more than 48 hours ago is skipped.
- **Demo addresses:** the seeded demo domains are never emailed. Change the list with `EMAIL_BLOCKED_DOMAINS` (comma-separated).

**Auth** is built in (bcrypt, httpOnly sessions stored in the database, hashed one-time tokens, rate limiting) and sits behind `src/server/services/auth.ts`. To move to Supabase Auth, replace that module and `getAuth()` in `src/server/web/session.ts`. The RLS context (`app.user_id`) is set from whichever identity provider is used.
