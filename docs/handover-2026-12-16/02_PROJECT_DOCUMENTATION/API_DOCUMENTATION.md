# API documentation

The app has **no public REST API**. Mutations are **Next.js Server Actions** that return `ActionResult`. A few route handlers cover files, uploads, cron and referrals.

## Route handlers
| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/upload` | Signed in (`bw_session`) | Multipart `file`. PNG, JPEG, WebP or GIF, 2 MB or less, type detected from the file bytes. Limited to 60 per hour per user. Returns `{url}`. With `?kind=proof`, the file is stored privately in the DB with `uploadedById`. |
| `GET /api/files/img/YYYY/MM/<24hex>.<ext>` | Public | Serves an uploaded public image (immutable cache). |
| `GET /api/files/proof/YYYY/MM/<24hex>.<ext>` | Uploader, payee teacher or Super Admin | Serves a payment screenshot (`no-store`). Anyone else gets 404. |
| `GET/POST /api/cron/tick` | `Authorization: Bearer $CRON_SECRET` | Runs one scheduler tick (notification delivery, housekeeping). Called by Vercel Cron daily at 02:30 UTC. |
| `GET /r/<code>` | Public | Sets the httpOnly referral cookie (60 days, first one wins) and redirects to `/signup/teacher`. |
| `GET/POST /api/admin/bootstrap` | `ALLOW_DEMO_BOOTSTRAP=true` plus a token | Loads demo data once. **Disabled in production.** |

## Server actions (`src/server/actions/*`)
### auth.ts
`loginAction`, `logoutAction`, `forgotPasswordAction`, `resetPasswordAction`, `changePasswordAction`, `updateProfileAction`, `revokeSessionsAction`, `markNotificationsReadAction` (plus the helper `setSessionCookie`).

### market.ts
| Action | Who | Does |
|---|---|---|
| teacherSignupAction / learnerSignupAction / becomeTeacherAction | public / signed in | Create an account or teacher profile; reads the referral cookie |
| setBillingIntervalAction | teacher | Switch between Monthly and Yearly |
| upsertPostAction / setPostStatusAction | teacher | Create or edit a post, with FAQs and timetable; publish, draft or archive (needs a QR) |
| updateTeacherProfileAction | teacher | Display name, headline, bio, subjects |
| teacherReplyAction / setChatAiAction | teacher | Reply in a chat; turn AI on or off for a chat |
| scheduleSessionsAction / updateSessionAction / cancelSessionAction | teacher | Calendar sessions |
| classRosterAction / enrollStudentAction / removeStudentAction | teacher | Class roster (the dropdown lists all students) |
| createRequestAction / updateRequestAction / setRequestStatusAction | student | Student requirements |
| respondToRequestAction | teacher | Suggest a post in reply to a requirement |
| openChatAction / studentMessageAction / quickQuestionAction / chatMessagesAction | student / participants | Chat |
| joinPostAction | student | Enrol (DUE ₹100) |
| setChargeStatusAction / setSubscriptionStatusAction / recordPayoutAction / setTeacherStatusAction | Super Admin | Ledger and moderation |
| submitSubscriptionProofAction | teacher | Upload a subscription payment screenshot |
| reviewSubscriptionProofAction | Super Admin | Approve or reject a subscription proof |
| setPlatformPayToAction | Super Admin | Platform QR, UPI ID, payee name (PlatformSetting `payments`) |
| setTeacherQrAction | teacher | Set or replace the teacher's QR and UPI ID (can't be cleared) |
| submitFeeProofAction | student | Upload a class-fee screenshot |
| confirmFeePaymentAction | teacher | Confirm or reject a class-fee proof |

### affiliate.ts
`applyAffiliateAction` (public or signed in), `setAffiliateStatusAction` and `recordAffiliatePayoutAction` (Super Admin).

### admin.ts
`setPlatformSettingAction`, `runJobsNowAction`, `sendTestEmailAction` (Super Admin).

## Error handling
- **Services:** they throw `AppError` (`src/server/errors.ts`), which has a code and a user-facing message.
- **Actions:** `run()` turns errors into `{ok:false, error, fieldErrors}`. Unexpected errors are logged and shown as a generic message.
- **Database errors:** unique and exclusion constraint violations become friendly messages (`isUniqueViolation`, `isExclusionViolation`).
- **"Not found" over "forbidden":** a resource the user isn't allowed to see returns "not found", so its existence isn't leaked.
