# Architecture

## High level
```
Browser ──HTTPS──> Vercel (Next.js 15, region icn1)
                    ├─ Server Components (pages)        read data via withScope()
                    ├─ Server Actions (src/server/actions/*)  → run() wrapper → services
                    ├─ Route handlers (src/app/api/*, /r/[code])
                    ├─ middleware.ts (cookie gate for protected paths)
                    └─ Vercel Cron  02:30 UTC daily → /api/cron/tick
                          │ Prisma 6 (pgbouncer, connection_limit=1)
                          ▼
            Supabase Postgres 17 (schema batchwise, role batchwise_app, RLS enforced)
External, no key: Jitsi Meet (meet.jit.si rooms "NexoraTutors-<code>"), UPI deep links
Optional:         Anthropic API (ANTHROPIC_API_KEY), SMTP / Twilio / Meta WhatsApp adapters
```

## Repository layout
| Path | Purpose |
|---|---|
| `src/app/` | App Router pages. The groups: `(auth)` (login, signup, password reset), `t/` (teacher), `learn/` (student), `affiliate/`, `admin/`, `classes/`, `meet/[id]`, `api/*`, `r/[code]` |
| `src/server/actions/` | Server actions: `auth.ts`, `market.ts`, `affiliate.ts`, `admin.ts`. They are thin wrappers that call services through `run()` |
| `src/server/marketplace/` | Business logic. `service.ts` covers posts, chats, enrolments, ledger, balances and assertHasQr. The others are `payments.ts` (QR flows), `sessions.ts` (calendar/Jitsi), `requests.ts` (student requirements), `ai.ts` (Claude assistant), `pages.ts` (page data loaders) and `post-link.ts` |
| `src/server/affiliates/service.ts` | Affiliate applications, codes, commissions, payouts |
| `src/server/services/auth.ts` | Sign-up, login, sessions, password reset (custom auth) |
| `src/server/db.ts` | Prisma client, `withScope`, `asPlatform`, error helpers |
| `src/server/web/` | `action.ts` (`run()` → ActionResult), `session.ts` (`getAuth`), `nav.ts`, `present.ts` (formatters) |
| `src/server/notify/` | Notification queue: enqueue, templates, dispatcher, and adapters for log/smtp/twilio/meta/webhook |
| `src/server/jobs/tick.ts` | Scheduler tick under an advisory lock: notification delivery, cleanup |
| `src/server/storage.ts` | Storage adapters (local/database/supabase) and `putPrivate` for payment proofs (always DB) |
| `src/server/rate-limit.ts`, `crypto.ts`, `audit.ts`, `errors.ts`, `context.ts` | Infrastructure helpers |
| `src/server/seed/demo.ts`, `prisma/seed.ts` | Demo data. **Wipes the DB**, so use it locally only |
| `src/components/` | `ui/` (primitives), `app/` (shell, forms, uploads), `market/` (feature components), `auth/`, `admin/` |
| `src/lib/` | `marketplace.ts` (pricing constants), `faq.ts`, `schedule.ts`, `utils.ts` |
| `prisma/` | `schema.prisma`, `migrations/` (12), `seed.ts` |
| `scripts/` | `db-setup.sql` (local roles), `e2e-marketplace.ts` (27 checks), `worker.ts` (local job loop) |
| `public/` | `logo.png`, `logo-512.png`, `pay/batchwise-qr.jpg` (the platform's real UPI QR), `pay/demo-qr.svg` |

## Authentication (custom, not Supabase Auth)
- **Passwords:** bcrypt hashes in `users.passwordHash`.
- **Sessions:** a random token in the httpOnly cookie `bw_session`. Only its hash is stored in `auth_sessions.tokenHash`.
- **Page protection:** `middleware.ts` redirects to `/login?next=…` when the cookie is missing on `/admin`, `/account`, `/t`, `/learn`, `/affiliate` and `/meet`. Pages then call `getAuth()` and check the role: teacher profile, `isSuperAdmin`, or affiliate row.
- **Password reset:** tokens are hashed in `password_reset_tokens`. With `EMAIL_PROVIDER=log`, the reset link is shown on screen in development.
- **Rate limits:** stored in the `rate_limits` table, covering login, sign-up and uploads.

## Data access and RLS
- **Connection:** the app connects as **`batchwise_app`**: not the owner, no BYPASSRLS, and a member of `batchwise_runtime`, which holds the table grants.
- **Per-transaction context:** every query runs inside `withScope({userId})` or `asPlatform(fn)`. Each sets `app.user_id` and `app.platform` with `set_config(…, true)`.
- **Policies:** these call `batchwise.app_user_id()` and `batchwise.app_platform()`. The usual pattern is "read own rows, or platform", with writes limited to the platform. Writes go through server code under `asPlatform` after the service has checked permissions.
- **Tables without RLS:** `users`, `auth_sessions`, `password_reset_tokens`, `rate_limits`, `platform_settings`, `stored_files`, `job_runs`. Only server code reaches them.

## Server action contract
```ts
type ActionResult<T> = { ok: true; data: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string,string> }
```
- **Wrapping:** each action is wrapped in `run()`. It validates input with zod, catches `AppError`s and returns friendly messages.
- **Client side:** client components call actions through `useAction()` (`src/components/app/use-action.ts`) and show sonner toasts.

## Storage
- **Production:** `STORAGE_PROVIDER=database`. Images are stored in `stored_files.data` (bytea, 2 MB maximum, image types detected from the file bytes).
- **Public images** (`img/…`) are served by `/api/files/img/...` with immutable cache headers.
- **Payment proofs** (`proof/…`) are always stored in the DB with `uploadedById`. They are served only to the uploader, the payee teacher or a Super Admin, with no-store; anyone else gets a 404.

## Notifications
- **Queueing:** `notify(tx, {templateKey, channels, …})` inserts rows into `notifications`.
- **Delivery:** IN_APP rows show in the bell. EMAIL/SMS/WHATSAPP rows are delivered by the tick through adapters.
- **Production:** every provider is set to `log`, so nothing is sent outside the app.

## Video classes
- **Rooms:** each `class_sessions` row has a `roomCode`. `/meet/[id]` checks access, then opens `https://meet.jit.si/NexoraTutors-<roomCode>`, with the display name filled in, in a new tab.
- **Custom links:** a teacher can set their own `meetingUrl` (Zoom or Meet) instead.

## AI assistant (optional)
- **When it runs:** with `ANTHROPIC_API_KEY` set, `src/server/marketplace/ai.ts` answers typed student questions in chats. The model is `ANTHROPIC_MODEL`, defaulting to `claude-opus-5-5`.
- **Limits:** 200 AI chats per teacher per month, and 40 replies per chat per day.
- **Without a key:** the quick-question FAQ buttons answer immediately, and typed questions go to the teacher.

## Security headers (`next.config.ts`)
- **Headers:** X-Frame-Options DENY, nosniff, Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy (camera, mic and geo off).
- **Server actions:** body limit 2 MB.
- **Lint:** `eslint.ignoreDuringBuilds` is set, and no ESLint config is committed.
