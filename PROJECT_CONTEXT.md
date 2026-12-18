# Project context — Nexora Tutors

Last reviewed: 2026-12-17 (takeover by a new Claude account). Detailed reference docs: `docs/handover-2026-12-16/` (02_PROJECT_DOCUMENTATION for features, business logic, architecture, UI and API; 05_SUPABASE for the schema).

## Product
**Nexora Tutors** — "Where Tutors Meet Learners." A marketplace for independent tutors. Internal code name **Batchwise**.

| Role | Becomes it by | Home |
|---|---|---|
| Visitor | — | `/`, `/classes`, `/pricing`, `/affiliates` |
| Student | `/signup/student` | `/learn` (my classes, calendar) |
| Teacher | `/signup/teacher` or "become a teacher" | `/t` (dashboard, calendar, earnings & billing, profile) |
| Affiliate | apply at `/affiliates`, Super Admin approves | `/affiliate` |
| Super Admin | `users.isSuperAdmin` (`admin@batchwise.app`); signs in **only** at `/superadminlogin` (the normal `/login` refuses Super Admins, and `/superadminlogin` refuses everyone else) | `/admin` (payment approvals, teachers, class fees, subscriptions, payouts, affiliates, audit, settings) |

## Money model (tracked, not processed)
| Item | Rule |
|---|---|
| Teacher subscription | ₹200/month or ₹2,000/year, paid to the platform UPI QR; teacher uploads a screenshot; Super Admin approves → PAID. Renewal opens 7 days before period end. 7-day grace. |
| Class fee | ₹100 per student per class, paid to the **teacher's** QR; student uploads proof; teacher confirms (`paidVia=TEACHER`). All ₹100 to the teacher since 17 Dec 2026 (before: ₹30 platform / ₹70 teacher, netted from the balance; old rows keep that). Also used for weekly classes with a chosen teacher. |
| Teacher QR | Students pay their ₹100 weekly class fee to it. Can be replaced, not removed. |
| Affiliates | 20% of every PAID subscription of referred teachers, no time limit, only while APPROVED, no self-referral. 60-day first-click referral cookie via `/r/<code>`. |
| Payouts | Recorded manually by the Super Admin. |

## Features (all live)
Accounts & custom auth (student sign-up with phone, parent's phone and an email code once Gmail is set up) · teacher profile with subjects, boards, batch size and weekly 1-hour slots, public at `/teachers/[slug]` · student adds one or more subjects (each a request with its own class 1–12, board and weekly time), pays ₹99 per subject to the platform QR (Super Admin approves), sees up to 5 matching teachers and books 3 demo classes for that subject, then chooses one teacher per subject for ₹100 classes Monday to Friday at their time (since 18 Dec; was weekly), each paid before the class · calendar of demos and weekly classes (join via the teacher's Zoom link or a Jitsi room) · (class posts, enrolment and the class marketplace removed 18 Dec; their data is kept) · subscriptions via platform QR with admin approval · affiliate programme · Super Admin console · teacher earnings/balance · in-app notifications (email/SMS/WhatsApp adapters set to `log`) · Nexora branding · daily cron tick · private payment-proof uploads.

## Tech stack
Next.js 15 (App Router, Server Actions) · React 19 · TypeScript 5.9 · Tailwind 3 + Radix · Prisma 6 · Supabase Postgres 17 with RLS · zod · bcryptjs · Jitsi Meet.

## Infrastructure
| Service | Details |
|---|---|
| GitHub | `Sukhpreet888/danceacademy` (public), `main` only; push = deploy |
| Vercel | `danceacademy`, team `sukhpreets-projects`, Hobby, `icn1`, Node 26.x; cron `30 2 * * *`; Vercel Authentication on for preview/generated URLs, production alias public |
| Supabase | `lqhyqkhlwlsxoazousif` (Seoul), shared with other apps; app uses schema `batchwise` only; no storage buckets, no edge functions, no Supabase Auth |
| Env vars (Vercel, 12) | DATABASE_URL, DIRECT_URL, SESSION_SECRET (unread), CRON_SECRET, APP_URL, EMAIL/SMS/WHATSAPP_PROVIDER=log, STORAGE_PROVIDER=database, ALLOW_DEMO_BOOTSTRAP=false, BOOTSTRAP_TOKEN (unused), STUDENT_PASSWORD_KEY (unused) |

## Database (schema `batchwise`)
*(Since takeover: + `teacher_slots` table and `teacher_profiles.boards` / `batchSize` — redesign step 2; + `signup_codes` table and `users.parentPhone` / `emailVerifiedAt` — step 3; + `student_preferences`, `demo_bookings` — step 4; + `student_teachers`, `tutor_classes` — weekly classes; + `grades`/`grade` columns — classes 1–12; + `teacher_profiles.meetingUrl` — Zoom link; `student_preferences` one row per subject with ₹99 fee columns, `student_teachers` one per subject.)*
22 tables, 242 columns, RLS on 15 tables, 34 policies, 2 own functions (`app_user_id`, `app_platform`) plus 47 functions owned by the `citext` extension, 0 triggers, 0 views. 12 Prisma migrations locally; 10 hand-applied migration entries in production (same resulting schema). Full DDL: `docs/handover-2026-12-16/05_SUPABASE/COMPLETE_SCHEMA.sql`.

## State at takeover (verified 2026-12-17)
- `main` HEAD `e6feb87` "Rebrand to Nexora Tutors…"; the repo matches the handover source copy file-for-file.
- Production deployment `dpl_6o8QNQekyV9ktC3eMUCHZoU6MJwS` READY on `e6feb87`; no runtime errors in the last 7 days.
- Production data: 14 users (all created 28 Nov), 1 teacher (no QR), 1 post, 1 enrolment, 1 subscription, 1 session, 0 affiliates, 0 requests, `platform_settings` empty.
- Locally: `npm run test:market` 27/27 passed; typecheck and build clean.
