# Business logic and rules

All amounts are integers in **paise**. Pricing constants are in `src/lib/marketplace.ts`, in the `MARKET` object. Each charge row stores its own price and shares, so changing a constant never rewrites history.

| Constant | Value | Meaning |
|---|---|---|
| subscriptionPrice | 20000 | ₹200 per month, monthly plan |
| yearlyPrice | 200000 | ₹2,000 per year, yearly plan (2 months free) |
| chatQuota | 200 | AI chats included per month, both plans |
| classPrice | 10000 | ₹100 per student per class joined, paid once per enrolment |
| platformShare / teacherShare | 3000 / 7000 | ₹30 to the platform and ₹70 to the teacher, out of each ₹100 |
| graceDays | 7 | AI keeps working this long while a new period is unpaid |
| aiRepliesPerChatPerDay | 40 | Cost guard |
| affiliateRateBps | 2000 | 20% commission on every PAID subscription, with no time limit |
| referralCookieDays | 60 | How long the referral cookie lasts |

## Charge statuses
`ChargeStatus`: `DUE` → `PAID` | `WAIVED` | `REFUNDED`. These are used by both `teacher_subscriptions` and `post_enrollments`.

## Subscriptions
- **Periods:** each subscription row covers `[periodStart, periodEnd)`. Monthly periods are one month long; yearly periods are 12 months, but the AI quota resets every month.
- **Renewal window:** `periodToPay()` lets a teacher pay for the next period starting 7 days before `periodEnd`.
- **Proof flow:**
  1. The teacher submits a proof, which sets `proofUrl`, `proofRef` and `proofSubmittedAt`.
  2. The admin approves it: status becomes PAID, `paidAt` and `markedById` are set, and an affiliate commission is created.
  3. Or the admin rejects it: `reviewNote` is set, `proofSubmittedAt` is cleared, the teacher is notified and can submit again.
- **Plan switch:** if the current period is unpaid, the plan changes immediately and the amount is updated. If it's paid, the new plan takes effect from the next period.

## Class fees
- **Enrolment:**
  - Joining creates a `post_enrollments` row (status DUE, price 10000, platformShare 3000, teacherShare 7000).
  - RLS lets a student insert only their own row with status DUE.
- **Self-join requirements:** the post must be PUBLISHED and the teacher must be ACTIVE **and have a QR**.
- **Payment proof:**
  - The student submits a proof to the teacher.
  - The teacher confirms it (PAID, `paidVia=TEACHER`) or answers "Not received", which clears the proof.
  - The admin can mark it PAID (`paidVia=PLATFORM`), WAIVED, REFUNDED or DUE.
- **Teacher balance (`teacherBalance`):**
  - `earned` = Σ teacherShare of PAID fees collected by the platform
  - `collectedDirect` = Σ price of PAID fees with `paidVia=TEACHER`
  - `platformFeeOwed` = Σ platformShare of those direct fees
  - `balance` = earned − paidOut − platformFeeOwed. It can be negative, meaning the teacher owes the platform.

## Teacher QR (mandatory, added on 10 Dec)
- **What is blocked without a QR:** publishing a post (drafts are still allowed), enrolling students, and students joining (`assertHasQr`, error `QR_REQUIRED`).
- **Changing it:** a QR can be replaced but not cleared.

## Affiliates
- **Statuses:** PENDING, APPROVED, REJECTED, SUSPENDED. Only APPROVED affiliates have a working referral link and earn commission.
- **Attribution:**
  - The first referral cookie is never overwritten. Teacher sign-up reads it.
  - An affiliate can't refer themselves.
  - Attribution is stored in `teacher_profiles.affiliateId` and `referredAt`.
- **Commissions:**
  - One row per PAID subscription, unique per subscription: amount = baseAmount × 2000 / 10000.
  - Marking the subscription unpaid deletes the row.
- **Affiliate balance:** Σ commissions − Σ payouts. It can be negative.

## Calendar sessions
- **Creating:** sessions are created once or weekly on chosen weekdays, for at most 26 weeks.
- **Room codes:** `roomCode` is random and becomes the Jitsi room `NexoraTutors-<roomCode>`.
- **Who can see a session:** the teacher, the platform, and students enrolled with a status other than REFUNDED (RLS `cs_read`).
- **Join windows:**
  - The teacher can start from 60 minutes before.
  - A student can join from 15 minutes before until 30 minutes after the end.
- **Changes:** cancelling or rescheduling notifies the enrolled students.

## Student requests
- **Visibility:** OPEN requests are visible to ACTIVE teachers. A teacher sees the student's name as first name plus last initial.
- **Replies:** each response must point to one of the responding teacher's PUBLISHED posts.

## Quick questions
- **Teacher questions:** up to 15 `{q, a}` pairs in `market_posts.faqs`.
- **Automatic questions:** cost ("₹100 per class."), schedule and location, built from the post's fields (`src/lib/faq.ts`).

## Permissions summary
| Action | Student | Teacher | Affiliate | Super Admin |
|---|---|---|---|---|
| Browse or join classes, pay fee | ✔ | ✔ (as a learner) | ✔ | — |
| Post and publish classes | — | ✔ (needs QR) | — | — |
| Confirm class fee | — | own posts | — | ✔ (mark any) |
| Approve subscription proof | — | — | — | ✔ |
| Approve affiliates, record payouts | — | — | — | ✔ |
| View payment proof | own upload | payee | — | ✔ |
