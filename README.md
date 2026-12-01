# Batchwise

A multi-tenant SaaS for organisations that teach in batches: coaching institutes, tuition centres, language schools, skill academies and dance studios.

A **Super Admin** runs a network of **affiliate organisations**. Each organisation manages its own services, batches, staff, students, recurring class schedules, demo bookings, fees and notifications in an isolated workspace.

| Area | What's included |
| --- | --- |
| Platform (Super Admin) | Network dashboard · approve/reject/suspend/activate/delete organisations · plans with enforced limits · audited read-only/support access · platform-wide demos, payments and calendar · notification templates · announcements · audit logs · background-job monitor |
| Organisation | Dashboard with filters (service/batch/staff/date) · services · batches with capacity, fees, primary + additional staff · recurring schedules → auto-generated classes · students, guardians, multi-batch enrolments · staff invites, roles, custom permissions, workload · calendar (day/week/month/agenda) · per-class cancel/reschedule · attendance · demo bookings & conversion · fee ledger, receipts, refunds · notifications & announcements · 17 reports with CSV/Excel export · settings |
| Staff | Role-scoped workspace ("My batches", "My students", "My calendar", attendance, demo classes). Instructors see only assigned batches and never see fees |
| Student portal | Classes, cancellations/reschedules, fees, payment history with PDF receipts, demo bookings, notifications, profile and communication preferences |
| Teacher marketplace | Independent teacher sign-up (`/signup/teacher`) · class posts on a public marketplace (`/classes`) · per-post student chat answered by a Claude class assistant, with the teacher able to reply or take over · ₹200/month teacher subscription for 200 AI chats (7-day grace) · ₹100 per student per class, split ₹30 platform / ₹70 teacher · Super Admin ledger (`/admin/marketplace`): mark subscriptions and fees paid, record payouts, suspend teachers |
| Public | `/organisation/<slug>` profile page · `/demo/<slug>` booking wizard with live seat availability · organisation self-registration |

## Tech stack

Next.js 15 (App Router, Server Actions, TypeScript) · Tailwind CSS with shadcn-style Radix components · PostgreSQL 16 · Prisma 6 · zod · recharts · pdf-lib · exceljs.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the design: tenancy and RLS, permissions, scheduling, the fee ledger, the notification pipeline and background jobs.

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
npm run db:seed        # realistic demo data (wipes the database first)
```

```bash
npm run dev            # http://localhost:3000
```

```bash
npm run worker         # background jobs: notification delivery, reminders, maintenance
```

### Demo accounts (after seeding)

| Role | Email | Password |
| --- | --- | --- |
| Super Admin | admin@batchwise.app | `Admin@123` |
| Organisation Admin | owner@brightacademy.in | `Password1` |
| Manager | meera@brightacademy.in | `Password1` |
| Instructor (French) | claire@brightacademy.in | `Password1` |
| Instructor (Maths) | arjun@brightacademy.in | `Password1` |
| Accountant | priya@brightacademy.in | `Password1` |
| Receptionist | kavya@brightacademy.in | `Password1` |
| Student | student@example.com | `Password1` |
| Pending organisation | owner@linguahub.in | `Password1` |

Public pages: `/organisation/bright-academy` and `/demo/bright-academy`.

In development, email, SMS and WhatsApp use the **log** adapter. Messages are written to the console and to `storage/outbox.log`, and password-reset/invite links are shown on screen.

## Tests

```bash
npm run test:e2e       # 36 business-workflow & security checks against the real DB (through RLS)
```

```bash
npm run test:market    # 14 marketplace checks: quota, AI/teacher chat, 30/70 split, payouts, RLS
```

```bash
npm run test:ui        # Playwright smoke test: every page, every role (needs `npm run dev`)
```

```bash
npm run typecheck
```

`test:e2e` covers every workflow in the brief: Super Admin creates an organisation → service → multiple batches → staff invite/accept → batch assignment → enrolment → public demo booking → confirm → attended → convert to enrolment → partial payment and outstanding calculation (₹12,000 − ₹1,000 discount − ₹5,000 paid = ₹6,000) → fee reminder without duplicates → an instructor cancels one class → every student, guardian and staff member is notified → the recurring schedule is unchanged → no reminders for the cancelled class → reschedule with conflict detection → updated-schedule notifications.

It also checks cross-tenant RLS isolation, student-level isolation, the append-only audit log, retry on delivery failure, double-booking and capacity guards, and login rate limiting.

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
| `STUDENT_PASSWORD_KEY` | 32+ random characters. Encrypts staff-set student portal passwords so staff can view them. Changing it makes stored passwords unviewable (set a new one). |
| `STORAGE_PROVIDER` | `local` \| `supabase` (+ `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`) |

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
3. **Vercel.** Import the GitHub repository and set the environment variables, including `STORAGE_PROVIDER=database`. `vercel.json` pins functions to `icn1` (Seoul, next to the database) and schedules a daily `/api/cron/tick`; Hobby plans allow daily crons only. For minute-level reminders, call `/api/cron/tick` every 5 minutes from any external scheduler with `Authorization: Bearer $CRON_SECRET`.
4. **Demo data (optional, first run only).** Set `ALLOW_DEMO_BOOTSTRAP=true` and `POST /api/admin/bootstrap` with the cron bearer token. The endpoint refuses to run if any user exists. Remove the variable afterwards.

### Email setup

Set these in Vercel (Project → Settings → Environment Variables), then redeploy:

| Variable | Example |
| --- | --- |
| `EMAIL_PROVIDER` | `smtp` |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `587` (Gmail) · `smtp-relay.brevo.com` / `587` (Brevo) · `smtp.resend.com` / `465` (Resend) |
| `SMTP_USER` / `SMTP_PASS` | the account login and an app password or SMTP key |
| `EMAIL_FROM` | `Bright Academy <you@yourdomain.com>`. Must be an address the provider lets you send from |

Then use **Super Admin → Settings & jobs → Send test email**.

- **Delivery timing:** messages are sent right after the action that created them, not only by the scheduler.
- **Login emails:** login details go by email only, and the password is removed from the stored copy once it's sent.
- **Stale messages:** anything queued more than 48 hours ago is skipped.
- **Demo addresses:** the seeded demo domains are never emailed. Change the list with `EMAIL_BLOCKED_DOMAINS` (comma-separated).

**Auth** is built in (bcrypt, httpOnly sessions stored in the database, hashed one-time tokens, rate limiting) and sits behind `src/server/services/auth.ts`. To move to Supabase Auth, replace that module and `getAuth()` in `src/server/web/session.ts`. The RLS context (`app.user_id`) is set from whichever identity provider is used.
