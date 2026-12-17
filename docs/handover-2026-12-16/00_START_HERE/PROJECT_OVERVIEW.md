# Project overview — Nexora Tutors

## Identity
| Item | Value |
|---|---|
| Product name (user-facing) | **Nexora Tutors**, tagline "Where Tutors Meet Learners." (renamed on 2026-12-10) |
| Code name | `batchwise`: npm package name, DB schema, DB roles, admin email domain, `bw_session` cookie |
| Live URL | https://danceacademy-tau.vercel.app |
| GitHub | https://github.com/Sukhpreet888/danceacademy (public), `main` only |
| Vercel | Project `danceacademy` (`prj_rccbB6Ym3opEsqZMFGS8xj1WA1UG`); team "sukhpreets-projects" (`team_P5PlfPX1UPII12BTm4CJDIxO`); Hobby plan; region `icn1` (Seoul) |
| Supabase | Project "Sukhpreet888's Project", ref `lqhyqkhlwlsxoazousif`, region ap-northeast-2 (Seoul), Postgres 17. All app tables are in schema **`batchwise`** |
| Shared Supabase project | Yes. The same project also holds unrelated apps of the user's (archflow, accountsync) in other schemas, and the `archflow-files` storage bucket. **Never touch anything outside schema `batchwise`.** |

## Stack
Next.js 15 (App Router, Server Components, Server Actions) · React 19 · TypeScript 5.9 · Tailwind 3 with Radix UI (shadcn-style) · Prisma 6 · PostgreSQL with Row Level Security · zod · bcryptjs · Anthropic SDK (optional AI) · Jitsi Meet (video, no key).

## Roles
| Role | How you become it | Home |
|---|---|---|
| Visitor | — | `/`, `/classes`, `/pricing`, `/affiliates` |
| Student (learner) | Sign up at `/signup/student` (any user with no teacher profile) | `/learn` |
| Teacher | Sign up at `/signup/teacher`, or "become a teacher" (creates a `teacher_profiles` row) | `/t` |
| Affiliate | Apply at `/affiliates`; the Super Admin approves (`affiliates` row) | `/affiliate` |
| Super Admin | `users.isSuperAdmin = true` | `/admin` |

## Money model (tracked, not processed: no payment gateway)
- **Teacher subscription:** ₹200 a month or ₹2,000 a year. The teacher pays to the platform UPI QR (`sukhpreet08@ptaxis`, payee SUKHPREET KAUR) and uploads a screenshot. The Super Admin approves it, and the subscription becomes PAID. The plan includes 200 AI chats a month and a 7-day grace period.
- **Class fee:** ₹100 per student per class. The student pays to the **teacher's** QR and uploads a screenshot, and the teacher confirms. The ledger splits it ₹30 to the platform and ₹70 to the teacher. When the teacher collected the money directly, the ₹30 is netted against their balance.
- **Affiliates:** 20% of every PAID subscription from teachers they referred, with no time limit, while the affiliate is APPROVED.
- **Payouts:** the Super Admin records teacher and affiliate payouts manually.

## Current production state (read-only check, 2026-12-16)
- **Data:** 14 users, mostly demo accounts seeded on 28 Nov plus at least one real student sign-up. Also 1 teacher (Nisha Kulkarni), 1 published post, 1 enrolment, 1 subscription, 1 class session, 0 affiliates and 0 student requests.
- **Nisha Kulkarni has not added a payment QR,** so students can't join her class until she does.
- **The Super Admin account is `admin@batchwise.app`.** Its seeded password is public in the README, so change it.
- **`platform_settings` is empty,** so the platform QR and UPI details come from code defaults (`public/pay/batchwise-qr.jpg`).
- **Optional features not configured:** email (`EMAIL_PROVIDER=log`) and the AI assistant (no `ANTHROPIC_API_KEY`).
- **Cron:** `/api/cron/tick` runs once a day at 02:30 UTC, the most the Hobby plan allows.

## Development state
- **Status:** all requested features are implemented and deployed. Nothing was half-built when the handover was requested (see `07_PENDING_WORK`).
- **Tests:** `npm run test:market` ran 27 checks, all passing, at the last feature commit.
- **Last feature work:** rebrand to Nexora Tutors (2026-12-10).
