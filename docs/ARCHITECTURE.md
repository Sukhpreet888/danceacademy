# Batchwise architecture

## 1. Layout

```
prisma/
  schema.prisma                 normalised relational model (30 tables)
  migrations/*_init             generated DDL
  migrations/*_rls_constraints  RLS policies, exclusion constraints, partial unique indexes, grants
  seed.ts                       realistic data, created through the service layer
src/
  lib/                          shared utils (money, time zones, status tones) + permission catalogue
  server/
    db.ts                       Prisma client + withScope(): per-transaction RLS context
    context.ts                  OrgCtx: actor, membership, permissions, batch scope, support mode
    services/                   ALL business logic (framework-agnostic, unit-of-work = 1 transaction)
      orgs · auth · catalogue · schedule · students · fees · demos · staff · attendance
    notify/                     templates · enqueue (outbox) · adapters (providers) · dispatcher
    jobs/                       reminder engine + scheduler tick (advisory-locked)
    queries/                    read models for pages, reports, exports, receipts
    actions/                    Next.js Server Actions → services (thin)
    web/                        cookies/session, nav, presenters
  app/                          routes: (auth) · admin · o/[slug] · portal · organisation · demo · api
  components/                   ui (shadcn-style) · app (shell, forms, calendar, charts) · org · admin · portal
scripts/
  worker.ts · e2e-workflows.ts · ui-smoke.cjs · db-setup.sql
```

Server Actions, route handlers, the worker and the end-to-end tests all call the same `services/*` functions. A test therefore exercises exactly the code path a button click does.

## 2. Hierarchy and data model

```
Platform ─ users (isSuperAdmin)
  └─ organisations ─ organisation_settings, plans
       ├─ roles ─ role_permissions ─ permissions (global catalogue)
       ├─ organisation_members (user × org × role) ─ invitations
       ├─ services ─ batches ─ batch_staff (many staff, one isPrimary)
       │                    ├─ class_schedules (recurring rules) ─ class_sessions (materialised classes)
       │                    └─ enrolments ─ fee_invoices ─ invoice_items
       │                                  └─ payments ─ payment_allocations ─ fee_invoices
       ├─ students ─ student_guardians, notification_preferences, attendance
       ├─ demo_bookings (→ class_sessions, → students as leads, → enrolments on conversion)
       ├─ calendar_events (holidays, events, staff unavailability)
       └─ notifications (outbox) · notification_templates · announcements · audit_logs
```

* A student links to batches only through `enrolments`. Multiple concurrent enrolments are allowed, and each has its own fee record.
* The "assigned instructor" for an enrolment comes from the batch's primary `batch_staff` row. A batch can have several staff members.
* Historical records are never hard-deleted:
  * Students, organisations and services are soft-deleted or archived.
  * Payments are voided or refunded rather than edited.
  * Sessions are cancelled or rescheduled rather than removed.
* Money is stored as integer paise. Dates that represent a calendar day use `@db.Date`. Instants are stored in UTC, and wall-clock times are interpreted in the organisation's IANA time zone.

## 3. Tenant isolation (defence in depth)

1. **PostgreSQL row-level security** is enabled on every organisation-owned table.
   * The app connects as `batchwise_app`. That role is not the table owner and does not have `BYPASSRLS`.
   * `withScope()` opens a transaction and runs `set_config('app.org_id' | 'app.user_id' | 'app.student_id' | 'app.platform', …, true)`. These settings are transaction-local, so pooled connections never leak context between requests.
2. **Policies.**
   * `organisationId = app_org_id()`.
   * Student-owned tables also require `studentId = app_student_id()` when a student context is set (the portal).
   * Audit logs are SELECT/INSERT only for the runtime role. UPDATE and DELETE are revoked.
   * A query with no context returns **zero rows**, so the system fails closed (verified in `test:e2e`).
3. **Application permissions.**
   * `buildOrgCtx()` resolves the caller's membership and role permissions.
   * Staff without `batches.view_all` get a batch scope that limits batches, students, sessions and demos.
   * Every service starts with `assertPerm` and `assertWrite`.
4. **Super Admin support access** is explicit, audited and scoped to one organisation and one session. Read-only mode blocks every mutation in `assertWrite`.

`app.platform = on` is used only by Super Admin screens, background jobs and narrowly-scoped lookups such as token-based invite acceptance.

## 4. Roles and permissions

Permissions are fine-grained keys in `src/lib/permissions.ts`, for example `fees.manage`, `sessions.manage_own` and `students.view_all`. Each organisation gets five editable system roles plus any custom roles:

| Role | Highlights |
| --- | --- |
| Organisation Admin | Everything; this role can't be removed from the last admin |
| Manager | Operations, all classes, demos, reports; can view fees but not record them |
| Instructor | Assigned batches only; cancel/reschedule own classes; attendance; no fees |
| Accountant | Fees, payments, refunds, finance reports |
| Receptionist | Demo bookings, student registration, fee view |
| Student | Portal; own records only (enforced by RLS `app.student_id`) |

## 5. Scheduling

* **Schedules.** A `class_schedule` is a rule: days of week, local start and end time, effective range, instructor.
* **Generating sessions.** `generateSessions()` creates the `class_sessions` up to a rolling horizon (`sessionHorizonDays`, 90 by default). Holidays are skipped. The hourly maintenance job extends the horizon.
* **Conflicts are checked twice.**
  * Before insert, the app looks for clashes across the instructor's other classes, custom demo slots and unavailability, and the batch's own classes. A strict check rejects a new schedule that clashes.
  * At the database level, `EXCLUDE USING gist` constraints guarantee that no instructor and no batch can ever hold two overlapping `SCHEDULED` sessions. This holds even under concurrency, together with `pg_advisory_xact_lock` per instructor.
* **Cancelling a class** updates only that `class_session`: status, who cancelled it, when and why. The schedule and the batch are untouched.
  * Queued reminders for that class are marked `SKIPPED`.
  * Students, guardians, assigned staff and any demo visitors are notified.
* **Rescheduling** keeps the original row (`RESCHEDULED`) and creates a new session linked by `rescheduledFromId`.
  * Demo visitors move with the class.
  * Before and after times go into the audit log.
  * A cancelled class can also get a replacement this way.
* **Editing a recurring schedule** regenerates only future, untouched sessions. Sessions with attendance, demos or manual changes are kept.

## 6. Fees: a ledger, not a balance

* At enrolment, a fee plan (one-time, monthly, quarterly or custom instalments) becomes `fee_invoices` with signed `invoice_items`: course fee, registration fee, a discount share, a scholarship share, and later any late fees.
* `payments` is append-only. A refund is a separate row linked to its payment, and a mistake is `VOID`ed, not deleted. Receipt and invoice numbers come from a row-locked sequence per organisation.
* `reallocate(enrolment)` recomputes all allocations deterministically inside the same transaction. It takes each payment's net value (minus its refunds), applies it FIFO across invoices by due date, and refreshes each invoice's cached `total`, `amountPaid` and `status`. Any excess becomes advance credit.
* `summarise()` derives final payable, paid, outstanding, overdue, next due date and the payment status (Paid, Partially paid, Pending, Overdue, Refunded) **from transactions only**.
* Payments for an enrolment are serialised with `SELECT … FOR UPDATE`. Batch capacity is also enforced under a row lock.

## 7. Notifications and background jobs

```
service (in a transaction) ──notify()──▶ notifications (outbox, unique dedupeKey)
                                          │ IN_APP → delivered immediately
worker / cron ──claim (FOR UPDATE SKIP LOCKED)──▶ re-validate ──▶ ChannelAdapter.send()
                                          │ success → SENT · failure → backoff 2^n min (max 5) → FAILED
```

* **Exactly-once intent.** Every logical event has an idempotency key, for example `class-reminder:{session}:{offset}:{recipient}:{channel}`. Duplicate inserts are ignored, so re-running jobs never sends twice.
* **Re-validation at send time.** Just before sending, the dispatcher re-checks that the message still applies. A class reminder for a session that has since been cancelled is `SKIPPED`, as is a fee reminder for an invoice that has been paid.
* **Adapters.**
  * Email: `log` or `smtp`.
  * SMS: `log`, `twilio` or `webhook` (signed with HMAC).
  * WhatsApp: `log`, `twilio`, `meta` (Cloud API) or `webhook`.
  * In-app is built in.

  Providers are chosen by environment variable. Adding a vendor means implementing one interface.
* **Preferences.** Students can opt out of `REMINDER` and `MARKETING` messages per channel. `ESSENTIAL` messages (cancellations, reschedules, receipts) are always sent.
* **Templates.** There are code defaults, then platform overrides (Super Admin), then organisation overrides, each per channel, using `{{placeholders}}`.
* **Reminder engine.**
  * Class reminders use the configured offsets, for example 24h, 2h and 30m. A reminder stays due only until the next smaller offset takes over, so after downtime there is one relevant reminder rather than a burst.
  * Fee reminders cover N days before the due date, the due date itself, and repeats every N days while overdue. They mention partial payments, run once per local day, and only after 09:00 local time.
* **Scheduling the jobs.** `runTick()` is guarded by `pg_try_advisory_lock`, so the worker (`npm run worker`) and `/api/cron/tick` can coexist. Each run is recorded in `job_runs` and visible to the Super Admin.

## 8. Security checklist

* Passwords: bcrypt (cost 12). Sessions: random 256-bit tokens, stored as SHA-256 hashes, in httpOnly, SameSite=Lax cookies that are Secure in production. Sliding activity tracking.
* Password reset: single-use tokens hashed at rest, valid for 60 minutes. A reset revokes every session. There is no user enumeration.
* Rate limits backed by Postgres apply to login (per IP and per email), password reset, registration, public demo booking (per IP and per phone), invite acceptance and uploads.
* The public booking form has a honeypot field. Capacity and duplicate checks run under row locks, and a unique partial index prevents duplicate live bookings.
* Every input is validated with zod on the server. Server Actions carry Next.js's built-in origin checks.
* Uploads are checked by magic bytes, limited to 2 MB and given random keys. They are served with `nosniff`.
* CSV export guards against formula injection.
* Security headers are set: X-Frame-Options, nosniff, Referrer-Policy and Permissions-Policy.
* The audit log captures logins, password changes, every create/update/delete, status changes, payments, refunds, voids, cancellations, reschedules, exports and support access. Each entry records the actor, IP, user agent, before/after values and a support-mode flag.
