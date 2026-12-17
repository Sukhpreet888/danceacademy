# Complete project documentation: Nexora Tutors

This is the master document. It summarises the project and points to the detailed files.

## 1. Purpose
Nexora Tutors connects independent tutors with learners. Teachers advertise classes, answer questions, run live online sessions and collect fees by UPI. The platform owner earns from teacher subscriptions and a ₹30 share of every ₹100 class fee. Affiliates who bring in teachers earn 20% of those teachers' subscriptions.

## 2. Who uses it
Visitors, students, teachers, affiliates and one Super Admin. See `00_START_HERE/PROJECT_OVERVIEW.md` (Roles).

## 3. Features
All features are fully implemented and live (category A). There are no partial (B) or in-progress (C) items. Proposed items (D) and removed ones (E) are listed separately. Details: `FEATURE_DOCUMENTATION.md`.
- **Accounts and auth:** custom auth with password reset and session management.
- **Teacher posts:** the "My posts" marketplace, with publishing that requires a QR.
- **Chat:** quick-question FAQ buttons and teacher replies, plus an optional Claude AI assistant.
- **Payments and enrolment:**
  - Enrolment with a ₹100 fee paid to the teacher's QR, with screenshot proof and teacher confirmation.
  - Teacher roster management, with a dropdown of all students.
- **Calendar:** online classes in Jitsi, with weekly timetables.
- **Posts by students:** requirements that teachers reply to.
- **Teacher subscriptions:** monthly or yearly, paid to the platform QR, with Super Admin approval of the screenshot.
- **Affiliate programme:** 20% with no time limit.
- **Super Admin console:** approvals, ledger, payouts, affiliates, audit log, settings.
- **Teacher earnings and balance.**
- **Notifications:** in-app now; external channels are available as adapters.
- **Branding:** Nexora Tutors.
- **Background job tick:** daily cron.
- **Secure uploads:** private payment proofs.

## 4. Architecture
Next.js 15 on Vercel (Seoul) → Prisma → Supabase Postgres (schema `batchwise`) with RLS. See `PROJECT_ARCHITECTURE.md`.

## 5. Business rules
Prices, splits, statuses, renewal, the QR requirement, affiliate attribution and session access windows. See `BUSINESS_LOGIC.md`.

## 6. UI/UX
Navigation by role, branding, and the UX choices the user asked for. See `UI_UX_DOCUMENTATION.md`.

## 7. APIs
Server actions and route handlers. See `API_DOCUMENTATION.md`.

## 8. Database
22 tables, RLS on 15 of them, 34 policies, 2 functions, and no triggers, views or edge functions. See `05_SUPABASE/`.

## 9. Deployment
Push to `main`, and Vercel auto-deploys. See `06_VERCEL/`.

## 10. History
Built 28 Nov – 10 Dec 2026 in 25 commits. The project began as a multi-tenant academy SaaS and became marketplace-only on 02 Dec. See `03_CLAUDE_HISTORY/`.

## 11. What's next
Nothing is in progress. A proposed P0–P3 roadmap and known issues are in `07_PENDING_WORK/`.

## 12. Testing
- **Command:** `npm run test:market`, which runs `scripts/e2e-marketplace.ts` against a **local** Postgres.
- **Result:** 27 checks, all passing at the last commit.
- **Coverage:** quota, AI and teacher chat (with a stubbed AI), the 30/70 split, plans, affiliates and commissions, payouts, RLS isolation, quick questions, sessions and join windows, timetables, rosters, student requests, QR payments, proof privacy and the mandatory QR.
- **Before re-running:** clear `rate_limits`.
