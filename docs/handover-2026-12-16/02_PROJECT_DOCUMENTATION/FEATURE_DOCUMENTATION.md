# Feature documentation

Status categories:
- **A**: fully implemented and live
- **B**: partially implemented
- **C**: under development
- **D**: planned or offered, not built
- **E**: deprecated or removed

There are currently **no B or C items**. Every requested feature was finished and deployed before the handover. Money amounts are stored in **paise** (₹1 = 100).

---

## A. Fully implemented (live)

### A1. Accounts and authentication
- **Purpose:** sign-up, sign-in, password reset, profile and session management.
- **User journey:**
  - Students sign up at `/signup/student`; teachers at `/signup/teacher` (or `/teach`).
  - `/login` (with `?next=`), then `/forgot-password` → `/reset-password/[token]`.
  - `/account` covers profile, password change and signing out other sessions.
- **Inputs:** name, email (citext, unique), phone (optional), password.
- **Outputs:** the `bw_session` cookie and an `auth_sessions` row.
- **Business logic:** bcrypt passwords, rate limits, hashed reset tokens. A password change revokes the user's other sessions; a password reset revokes all of them.
- **Tables:** users, auth_sessions, password_reset_tokens, rate_limits.
- **APIs:** loginAction, logoutAction, forgotPasswordAction, resetPasswordAction, changePasswordAction, updateProfileAction, revokeSessionsAction, learnerSignupAction, teacherSignupAction, becomeTeacherAction.
- **Files:** `src/server/services/auth.ts`, `src/server/actions/auth.ts`, `src/components/auth/*`, `src/components/market/signup-forms.tsx`, `src/app/(auth)/*`, `src/middleware.ts`.
- **Limitations:** reset emails aren't delivered in production (`EMAIL_PROVIDER=log`), so users need the admin's help. This is not Supabase Auth.

### A2. Teacher marketplace: posts ("My posts")
- **Purpose:** teachers publish classes that students can browse at `/classes` and `/classes/[id]`.
- **How it works:** in `/t/posts`, the teacher creates or edits a post: title, subject, summary, body, mode, location, schedule text, price, FAQs and an optional timetable.
- **Statuses:** DRAFT, PUBLISHED, ARCHIVED.
- **QR rule:** **publishing requires a payment QR**. Without one, the post can only be saved as a draft.
- **Tables:** market_posts, teacher_profiles.
- **APIs:** upsertPostAction, setPostStatusAction.
- **Permissions:** owner teacher (RLS `mp_write`); anyone can read PUBLISHED posts.
- **Files:** `src/server/marketplace/service.ts`, `src/components/market/teacher-forms.tsx`, `post-actions.tsx`, `src/app/t/posts`, `src/app/classes/*`.
- **Status:** A. The menu label was renamed "My classes" → "My posts" on 03 Dec at the user's request.

### A3. Post chats and quick questions (FAQ chatbot)
- **Purpose:** students ask about a post. Preset questions answer instantly; typed questions go to the teacher, or to the AI if it's configured.
- **How it works:**
  - The teacher writes up to 15 `Q:`/`A:` pairs in the post form.
  - Three automatic questions are added: cost ("₹100 per class."), schedule and location.
  - The student taps a button and gets the answer straight away.
  - A typed message notifies the teacher, who replies in `/t/chats/[id]`.
  - The class page shows "Common questions".
- **Tables:** post_chats, post_chat_messages, market_posts.faqs (jsonb).
- **APIs:** openChatAction, studentMessageAction, quickQuestionAction, teacherReplyAction, setChatAiAction, chatMessagesAction.
- **Files:** `src/lib/faq.ts`, `src/components/market/chat.tsx`, `src/app/t/chats/*`, `src/app/learn/chats/[id]`.
- **Permissions:** the chat's student, the teacher and the platform (RLS `pc_*`, `pcm_*`).

### A4. Optional Claude AI assistant
- **Behaviour:** when `ANTHROPIC_API_KEY` is set, typed questions get an AI answer based on the post. The teacher can turn AI off per chat.
- **Quota:** 200 AI chats per month per teacher subscription; 40 replies per chat per day; 7-day grace period after the period ends unpaid.
- **Status:** A (the code is live) but **inactive in production because no key is set**. The user chose FAQ buttons instead ("is there any other way for chat bot instead of key…").
- **Files:** `src/server/marketplace/ai.ts`.

### A5. Enrolment and class fees, with teacher QR payment
- **Purpose:** students join a class for ₹100; the teacher collects it on their own UPI QR.
- **Student journey:**
  1. On the class page, click **Join** (blocked if the teacher has no QR). This creates a `post_enrollments` row with status DUE.
  2. **Pay ₹100** shows the teacher's QR, UPI ID and a `upi://pay` deep link.
  3. Upload the screenshot and an optional UPI reference.
- **Teacher journey:** gets a notification, then chooses **Confirm paid** or **Not received** under My posts → Students.
- **Business logic:**
  - Confirming sets status PAID and `paidVia='TEACHER'` (when the admin marks a fee paid it is `'PLATFORM'`).
  - The ₹30 platform share then becomes `platformFeeOwed` on the teacher's balance.
  - The Super Admin can also mark a fee PAID, WAIVED or REFUNDED.
- **Tables:** post_enrollments (paidVia, proofUrl, proofRef, proofSubmittedAt), teacher_profiles (paymentQrUrl, paymentUpi).
- **APIs:** joinPostAction, setTeacherQrAction, submitFeeProofAction, confirmFeePaymentAction, setChargeStatusAction.
- **Files:** `src/server/marketplace/payments.ts`, `src/components/market/payments.tsx`, `students.tsx`, `/api/upload?kind=proof`, `/api/files/proof/...`.
- **QR rule:** the QR is **mandatory**. Once set, it can be changed but not removed. Demo teachers use `/pay/demo-qr.svg`.

### A6. Teachers add or remove students (roster)
- **How it works:**
  - The **Students** button on a post or a calendar session opens a dropdown of every student on the platform: the teacher's own students first, then everyone else A–Z, shown with a masked email. A filter box appears when there are more than 12.
  - The teacher can also add a student by email.
  - The teacher can remove unpaid students only.
- **Business logic:** an added student gets a DUE ₹100 fee, the same as self-join. The teacher must have a QR.
- **APIs:** classRosterAction, enrollStudentAction, removeStudentAction.
- **Files:** `src/components/market/students.tsx`, `service.ts`.

### A7. Calendar and live online classes (Jitsi)
- **How it works:**
  - Teachers go to `/t/calendar` → Schedule class: choose a post, start time, length, and either once or weekly by chosen weekdays for up to 26 weeks. A timetable can also be set while creating a post.
  - Each session gets a Jitsi room, or the teacher's own meeting link.
  - Students see sessions for classes they've joined, at `/learn/calendar`.
- **Join windows:** the teacher's "Start class" opens 60 minutes before the start. The student's "Join class" opens 15 minutes before and stays open until 30 minutes after the end.
- **Edits:** editing or cancelling a session notifies the students.
- **Tables:** class_sessions (roomCode, meetingUrl, status SCHEDULED/CANCELLED).
- **APIs:** scheduleSessionsAction, updateSessionAction, cancelSessionAction.
- **Files:** `src/server/marketplace/sessions.ts`, `src/components/market/calendar.tsx`, `timetable.ts`, `src/lib/schedule.ts`, `src/app/meet/[id]`.
- **Limitations:**
  - On public Jitsi, a moderator (the teacher) must sign in with Google, GitHub or Facebook to start the meeting.
  - The room opens in a new tab, not embedded.
  - Unpaid students can still join sessions; only REFUNDED students lose access.

### A8. Posts by students (requirements)
- **Student side:** on Find classes, click **Post a requirement** (title, subject, details, mode, location, schedule, budget). Manage them at `/learn/requests`.
- **Teacher side:** active teachers see OPEN requirements at `/t/requests` and reply by suggesting one of their published posts. The student is notified with a link.
- **Privacy:** teachers see only the student's first name and last initial.
- **Tables:** student_requests, request_responses.
- **APIs:** createRequestAction, updateRequestAction, setRequestStatusAction, respondToRequestAction.
- **Files:** `src/server/marketplace/requests.ts`, `src/components/market/requests.tsx`.

### A9. Teacher subscription plans, paid by the platform QR
- **Plans:** Monthly ₹200 or Yearly ₹2,000.
- **Teacher journey:**
  1. **Start subscription** (on the dashboard banner or under `/t/earnings`) opens the platform QR, amount and payee.
  2. The teacher picks a plan, uploads a screenshot and an optional UPI reference, and sees "Awaiting approval".
  3. The Super Admin reviews it under Admin → Payment approvals.
     - **Approve:** the subscription becomes PAID, the affiliate commission is created, and the teacher is notified.
     - **Reject:** the admin gives a reason, and the teacher can upload again.
- **Renewal:** opens 7 days before `periodEnd` (`periodToPay`).
- **Plan switch:** if the current period is unpaid, the switch applies immediately; otherwise it applies at the next renewal.
- **Platform QR and UPI:** come from PlatformSetting `payments`, falling back to defaults: `public/pay/batchwise-qr.jpg`, `sukhpreet08@ptaxis`, SUKHPREET KAUR. They can be edited at `/admin/settings`.
- **Tables:** teacher_subscriptions (proofUrl, proofRef, proofSubmittedAt, reviewNote), platform_settings.
- **APIs:** submitSubscriptionProofAction, reviewSubscriptionProofAction, setPlatformPayToAction, setBillingIntervalAction, setSubscriptionStatusAction.

### A10. Affiliate programme
- **Journey:**
  1. Anyone applies at `/affiliates`.
  2. The Super Admin approves, rejects or suspends at `/admin/affiliates`.
  3. An approved affiliate gets `/r/<code>`. Its cookie lasts 60 days, and the first link clicked wins.
  4. A teacher who signs up with that cookie is linked to the affiliate (`teacher_profiles.affiliateId`).
- **Commission:** 20% of **every** PAID subscription with no time limit (₹40 monthly, ₹400 yearly), only while the affiliate is APPROVED, with no self-referral. Marking a payment unpaid reverses the commission, and the balance can go negative.
- **Affiliate dashboard (`/affiliate`):** link, referred teachers with their subscription status, commission and payouts.
- **Tables:** affiliates, affiliate_commissions, affiliate_payouts.
- **APIs:** applyAffiliateAction, setAffiliateStatusAction, recordAffiliatePayoutAction.
- **Files:** `src/server/affiliates/service.ts`, `src/components/market/affiliate.tsx`, `src/app/affiliate*`, `src/app/r/[code]/route.ts`.

### A11. Super Admin console
- **`/admin` tabs:** Payment approvals, Teachers & earnings, Class fees, Subscriptions, Payouts.
- **Other pages:** `/admin/affiliates`, `/admin/audit` (audit log), and `/admin/settings` (platform QR and UPI, run jobs now, test email).
- **Actions:** mark fees and subscriptions, record payouts, suspend teachers (setTeacherStatusAction).
- **Files:** `src/app/admin/*`, `src/components/market/admin-actions.tsx`, `src/components/admin/dialogs.tsx`, `src/server/actions/admin.ts`.

### A12. Teacher earnings and balance
- **Location:** `/t/earnings` shows earned (₹70 shares of PAID fees), paid out, pending, collected directly, platform fee owed, and the balance.
- **Formula:** `balance = earned − paidOut − platformFeeOwed`, as computed by `teacherBalance` in `service.ts`.

### A13. Notifications
- **What exists:** an in-app bell (`notifications`, IN_APP channel), plus a queue for email, SMS and WhatsApp.
- **Production:** all providers are set to `log`. Read state is updated through markNotificationsReadAction.

### A14. Branding
- **Name and tagline:** Nexora Tutors, "Where Tutors Meet Learners."
- **Logo:** `public/logo.png` and `logo-512.png`.
- **Icons:** favicon (`src/app/icon.png`, `favicon.ico`) and the dark apple-icon.
- **Where the logo shows:** public header, auth pages, app sidebar and the home hero.
- **Where the tagline shows:** the home page title, the hero pill and the auth headline.

### A15. Background jobs
- **What runs:** `runTick()` delivers notifications and does housekeeping, under an advisory lock.
- **Triggers:** Vercel Cron calls `/api/cron/tick` daily at 02:30 UTC, authenticated by `CRON_SECRET`. Locally, `npm run worker` runs it.

### A16. File uploads
- **Endpoint:** `/api/upload` accepts PNG, JPEG, WebP or GIF, at most 2 MB, with the type detected from the file bytes. It is limited to 60 uploads per hour per user.
- **Proof uploads:** `?kind=proof` stores the file privately.

---

## D. Planned / offered but not built (only on request)
- **D1. Free enrolment for teacher-added students.** Currently they get a DUE ₹100 fee. Offered on 03 Dec; the user didn't respond.
- **D2. Restrict Jitsi join to PAID students only.** A one-line change; offered on 03 Dec.
- **D3. Reword leftover "AI chats" marketing text** if the AI is dropped for good. Offered on 02 Dec.
- **D4. Embedded video** (JaaS or Daily.co, needs an API key). Offered on 03 Dec.
- **D5. Custom domain for Nexora Tutors.** Offered on 10 Dec.
- **D6. Email delivery (SMTP)** so students get login and reset emails. Started on 01 Dec; the user said "leave this".

## E. Deprecated / removed
- **E1. Multi-tenant organisation (academy) system.** Removed on 02 Dec in commit `c495788`, at the user's request ("remove the organisation system"). The removal deleted 4 organisations and 85 students in production. It covered:
  - organisations
  - batches
  - staff roles and permissions
  - academy students and student portal
  - attendance
  - fees ledger and PDF receipts
  - demo bookings
  - academy public pages and registration
  - Excel exports
- **E2. Staff-created student logins** (create a login in the enrol window, manage passwords, view passwords, `STUDENT_PASSWORD_KEY` encryption). Built on 28 Nov–01 Dec, then removed on 02 Dec (`9e11a02`) at the user's request: "remove the feature of teacher creating login password for students". The `STUDENT_PASSWORD_KEY` env var still exists in Vercel but is unused.
- **E3. Academy student self-signup by email and phone match** (`/login/<academy-slug>`, `/student-signup`). Built on 02 Dec and removed the same day with E1.
- **E4. Affiliate 12-month limit and 60-day "earning until" column.** Replaced by unlimited 20% (`18542ed`).
- **E5. Demo bootstrap endpoint** (`/api/admin/bootstrap`). Still in the code but disabled (`ALLOW_DEMO_BOOTSTRAP=false`).
