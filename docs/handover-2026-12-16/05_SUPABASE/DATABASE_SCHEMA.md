# Database schema — schema `batchwise`

**Production:** Supabase project `lqhyqkhlwlsxoazousif` ("Sukhpreet888's Project", ap-northeast-2, Postgres 17.6), schema **`batchwise`**.
API URL: `https://lqhyqkhlwlsxoazousif.supabase.co` (not used by the app — it connects directly to Postgres). DB host `db.lqhyqkhlwlsxoazousif.supabase.co`; app uses the pooler `aws-1-ap-northeast-2.pooler.supabase.com` (6543 transaction / 5432 session).

**How this was produced:** read-only queries against production (table list, columns, policies, functions, roles, row counts) on 2026-12-16, plus a schema-only dump of the local DB built from the same 12 Prisma migrations. Both agree: 22 tables, 242 columns, 60 indexes, 34 policies, 2 functions, 13 enums, **0 triggers, 0 views, 0 stored procedures, 0 edge functions**.

Source of truth for the model: `01_SOURCE_CODE/prisma/schema.prisma`. Full DDL: `COMPLETE_SCHEMA.sql`. Policies: `RLS_POLICIES.sql`. Functions: `DATABASE_FUNCTIONS.sql`. There is no `DATABASE_TRIGGERS.sql` because the schema has no triggers.

## Extensions
`citext` (installed in schema `batchwise` — used for `users.email`). Locally `btree_gist` is also created by `scripts/db-setup.sql`.

## Roles
| Role | Login | BYPASSRLS | Use |
|---|---|---|---|
| `batchwise_app` | yes | no | Runtime login for the web app (DATABASE_URL / DIRECT_URL user `batchwise_app.lqhyqkhlwlsxoazousif`). Member of `batchwise_runtime`. |
| `batchwise_runtime` | no | no | Holds `SELECT, INSERT, UPDATE, DELETE` on all `batchwise` tables. |
| `postgres` (Supabase owner) | — | — | Owns the schema; used by Supabase MCP `apply_migration`. |

## Row counts (production, 2026-12-16 — counts only, no data exported)
users 14 · teacher_profiles 1 · market_posts 1 · post_enrollments 1 · teacher_subscriptions 1 · class_sessions 1 · stored_files 1 · affiliates 0 · student_requests 0 · platform_settings 0 · notifications ≈1.2k · audit_logs ≈440.

## Enums
| Enum | Values |
|---|---|
| `AffiliateStatus` | PENDING, APPROVED, REJECTED, SUSPENDED |
| `BillingInterval` | MONTHLY, YEARLY |
| `ChargeStatus` | DUE, PAID, WAIVED, REFUNDED |
| `ChatRole` | STUDENT, AI, TEACHER, SYSTEM |
| `ClassSessionStatus` | SCHEDULED, CANCELLED |
| `NotificationCategory` | ESSENTIAL, REMINDER, MARKETING |
| `NotificationChannel` | EMAIL, SMS, WHATSAPP, IN_APP |
| `NotificationStatus` | QUEUED, SENDING, SENT, FAILED, SKIPPED |
| `PostStatus` | DRAFT, PUBLISHED, ARCHIVED |
| `RecipientType` | STUDENT, GUARDIAN, STAFF, USER, LEAD |
| `RequestStatus` | OPEN, CLOSED |
| `TeacherStatus` | ACTIVE, SUSPENDED |
| `UserStatus` | ACTIVE, DISABLED |

## Tables

### `affiliate_commissions`
20% commission per PAID subscription of a referred teacher (unique per subscription).
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `affiliateId` | uuid | no |  |
| `affiliateUserId` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `subscriptionId` | uuid | no |  |
| `baseAmount` | integer | no |  |
| `rateBps` | integer | no |  |
| `amount` | integer | no |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `affiliate_commission_amount_chk` (CHECK): `CHECK (((amount >= 0) AND ("baseAmount" >= 0) AND (("rateBps" >= 0) AND ("rateBps" <= 10000))))`
- `affiliate_commissions_affiliateId_fkey` (FK): `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `affiliate_commissions_subscriptionId_fkey` (FK): `FOREIGN KEY ("subscriptionId") REFERENCES teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `affiliate_commissions_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE INDEX "affiliate_commissions_affiliateId_createdAt_idx" ON batchwise.affiliate_commissions USING btree ("affiliateId", "createdAt")`
- `CREATE UNIQUE INDEX affiliate_commissions_pkey ON batchwise.affiliate_commissions USING btree (id)`
- `CREATE UNIQUE INDEX "affiliate_commissions_subscriptionId_key" ON batchwise.affiliate_commissions USING btree ("subscriptionId")`

### `affiliate_payouts`
Payouts recorded by Super Admin to affiliates.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `affiliateId` | uuid | no |  |
| `affiliateUserId` | uuid | no |  |
| `amount` | integer | no |  |
| `method` | text | yes |  |
| `reference` | text | yes |  |
| `note` | text | yes |  |
| `paidAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `recordedById` | uuid | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `affiliate_payout_amount_chk` (CHECK): `CHECK ((amount > 0))`
- `affiliate_payouts_affiliateId_fkey` (FK): `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `affiliate_payouts_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE INDEX "affiliate_payouts_affiliateId_idx" ON batchwise.affiliate_payouts USING btree ("affiliateId")`
- `CREATE UNIQUE INDEX affiliate_payouts_pkey ON batchwise.affiliate_payouts USING btree (id)`

### `affiliates`
Affiliate applications/accounts with referral `code`.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `userId` | uuid | no |  |
| `code` | text | no |  |
| `status` | AffiliateStatus | no | `'PENDING'::"AffiliateStatus"` |
| `pitch` | text | yes |  |
| `website` | text | yes |  |
| `payoutDetails` | text | yes |  |
| `reviewNote` | text | yes |  |
| `reviewedById` | uuid | yes |  |
| `approvedAt` | timestamp without time zone | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `affiliates_userId_fkey` (FK): `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `affiliates_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX affiliates_code_key ON batchwise.affiliates USING btree (code)`
- `CREATE UNIQUE INDEX affiliates_pkey ON batchwise.affiliates USING btree (id)`
- `CREATE INDEX affiliates_status_idx ON batchwise.affiliates USING btree (status)`
- `CREATE UNIQUE INDEX "affiliates_userId_key" ON batchwise.affiliates USING btree ("userId")`

### `audit_logs`
Append-only audit trail of admin and sensitive actions.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `actorUserId` | uuid | yes |  |
| `actorName` | text | yes |  |
| `action` | text | no |  |
| `entityType` | text | no |  |
| `entityId` | text | yes |  |
| `summary` | text | yes |  |
| `before` | jsonb | yes |  |
| `after` | jsonb | yes |  |
| `meta` | jsonb | yes |  |
| `ip` | text | yes |  |
| `userAgent` | text | yes |  |
| `supportMode` | boolean | no | `false` |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `audit_logs_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE INDEX "audit_logs_entityType_entityId_idx" ON batchwise.audit_logs USING btree ("entityType", "entityId")`
- `CREATE UNIQUE INDEX audit_logs_pkey ON batchwise.audit_logs USING btree (id)`

### `auth_sessions`
Login sessions; only the SHA-256 hash of the `bw_session` cookie token is stored.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `userId` | uuid | no |  |
| `tokenHash` | text | no |  |
| `expiresAt` | timestamp without time zone | no |  |
| `ip` | text | yes |  |
| `userAgent` | text | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `lastSeenAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `revokedAt` | timestamp without time zone | yes |  |

Constraints:
- `auth_sessions_userId_fkey` (FK): `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `auth_sessions_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX auth_sessions_pkey ON batchwise.auth_sessions USING btree (id)`
- `CREATE UNIQUE INDEX "auth_sessions_tokenHash_key" ON batchwise.auth_sessions USING btree ("tokenHash")`
- `CREATE INDEX "auth_sessions_userId_idx" ON batchwise.auth_sessions USING btree ("userId")`

### `class_sessions`
Calendar sessions per post; Jitsi `roomCode` or custom `meetingUrl`.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `postId` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `startsAt` | timestamp without time zone | no |  |
| `durationMin` | integer | no |  |
| `roomCode` | text | no |  |
| `meetingUrl` | text | yes |  |
| `notes` | text | yes |  |
| `status` | ClassSessionStatus | no | `'SCHEDULED'::"ClassSessionStatus"` |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `class_session_duration_chk` (CHECK): `CHECK ((("durationMin" >= 15) AND ("durationMin" <= 480)))`
- `class_sessions_postId_fkey` (FK): `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `class_sessions_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX class_sessions_pkey ON batchwise.class_sessions USING btree (id)`
- `CREATE INDEX "class_sessions_postId_startsAt_idx" ON batchwise.class_sessions USING btree ("postId", "startsAt")`
- `CREATE UNIQUE INDEX "class_sessions_roomCode_key" ON batchwise.class_sessions USING btree ("roomCode")`
- `CREATE INDEX "class_sessions_teacherId_startsAt_idx" ON batchwise.class_sessions USING btree ("teacherId", "startsAt")`

### `job_runs`
History of scheduler ticks.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `job` | text | no |  |
| `startedAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `finishedAt` | timestamp without time zone | yes |  |
| `ok` | boolean | yes |  |
| `detail` | jsonb | yes |  |

Constraints:
- `job_runs_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE INDEX "job_runs_job_startedAt_idx" ON batchwise.job_runs USING btree (job, "startedAt")`
- `CREATE UNIQUE INDEX job_runs_pkey ON batchwise.job_runs USING btree (id)`

### `market_posts`
Class posts on the marketplace (with FAQs jsonb).
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `title` | text | no |  |
| `subject` | text | yes |  |
| `summary` | text | yes |  |
| `body` | text | no |  |
| `schedule` | text | yes |  |
| `mode` | text | yes |  |
| `location` | text | yes |  |
| `price` | integer | no |  |
| `status` | PostStatus | no | `'DRAFT'::"PostStatus"` |
| `publishedAt` | timestamp without time zone | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |
| `faqs` | jsonb | no | `'[]'::jsonb` |

Constraints:
- `post_body_len_chk` (CHECK): `CHECK (((char_length(body) <= 20000) AND (char_length(title) <= 160)))`
- `post_price_chk` (CHECK): `CHECK ((price > 0))`
- `market_posts_teacherId_fkey` (FK): `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `market_posts_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX market_posts_pkey ON batchwise.market_posts USING btree (id)`
- `CREATE INDEX "market_posts_status_publishedAt_idx" ON batchwise.market_posts USING btree (status, "publishedAt")`
- `CREATE INDEX "market_posts_teacherId_idx" ON batchwise.market_posts USING btree ("teacherId")`

### `notifications`
In-app + queued email/SMS/WhatsApp notifications.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `channel` | NotificationChannel | no |  |
| `category` | NotificationCategory | no | `'ESSENTIAL'::"NotificationCategory"` |
| `status` | NotificationStatus | no | `'QUEUED'::"NotificationStatus"` |
| `templateKey` | text | no |  |
| `recipientType` | RecipientType | no |  |
| `recipientUserId` | uuid | yes |  |
| `recipientName` | text | yes |  |
| `toAddress` | text | yes |  |
| `subject` | text | yes |  |
| `body` | text | no |  |
| `data` | jsonb | yes |  |
| `dedupeKey` | text | no |  |
| `attempts` | integer | no | `0` |
| `maxAttempts` | integer | no | `5` |
| `nextAttemptAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `lastError` | text | yes |  |
| `provider` | text | yes |  |
| `providerMessageId` | text | yes |  |
| `sentAt` | timestamp without time zone | yes |  |
| `readAt` | timestamp without time zone | yes |  |
| `relatedType` | text | yes |  |
| `relatedId` | uuid | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `notifications_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON batchwise.notifications USING btree ("dedupeKey")`
- `CREATE UNIQUE INDEX notifications_pkey ON batchwise.notifications USING btree (id)`
- `CREATE INDEX "notifications_recipientUserId_channel_readAt_idx" ON batchwise.notifications USING btree ("recipientUserId", channel, "readAt")`
- `CREATE INDEX "notifications_status_nextAttemptAt_idx" ON batchwise.notifications USING btree (status, "nextAttemptAt")`

### `password_reset_tokens`
Hashed, expiring password-reset tokens.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `userId` | uuid | no |  |
| `tokenHash` | text | no |  |
| `expiresAt` | timestamp without time zone | no |  |
| `usedAt` | timestamp without time zone | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `password_reset_tokens_userId_fkey` (FK): `FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `password_reset_tokens_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX password_reset_tokens_pkey ON batchwise.password_reset_tokens USING btree (id)`
- `CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON batchwise.password_reset_tokens USING btree ("tokenHash")`

### `platform_settings`
Key/value JSON settings. Key `payments` = platform QR/UPI/payee (empty in prod → code defaults).
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `key` | text | no |  |
| `value` | jsonb | no |  |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `platform_settings_pkey` (PK): `PRIMARY KEY (key)`

Indexes:
- `CREATE UNIQUE INDEX platform_settings_pkey ON batchwise.platform_settings USING btree (key)`

### `post_chat_messages`
Chat messages (STUDENT / AI / TEACHER / SYSTEM) with token counts for AI.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `chatId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `studentUserId` | uuid | no |  |
| `role` | ChatRole | no |  |
| `body` | text | no |  |
| `inputTokens` | integer | yes |  |
| `outputTokens` | integer | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `chat_msg_len_chk` (CHECK): `CHECK (((char_length(body) >= 1) AND (char_length(body) <= 8000)))`
- `post_chat_messages_chatId_fkey` (FK): `FOREIGN KEY ("chatId") REFERENCES post_chats(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `post_chat_messages_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE INDEX "post_chat_messages_chatId_createdAt_idx" ON batchwise.post_chat_messages USING btree ("chatId", "createdAt")`
- `CREATE UNIQUE INDEX post_chat_messages_pkey ON batchwise.post_chat_messages USING btree (id)`

### `post_chats`
One chat per (post, student).
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `postId` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `studentUserId` | uuid | no |  |
| `aiEnabled` | boolean | no | `true` |
| `countsTowardQuota` | boolean | no | `false` |
| `subscriptionId` | uuid | yes |  |
| `lastMessageAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `teacherReadAt` | timestamp without time zone | yes |  |
| `studentReadAt` | timestamp without time zone | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `post_chats_postId_fkey` (FK): `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `post_chats_subscriptionId_fkey` (FK): `FOREIGN KEY ("subscriptionId") REFERENCES teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE SET NULL`
- `post_chats_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX post_chats_pkey ON batchwise.post_chats USING btree (id)`
- `CREATE UNIQUE INDEX "post_chats_postId_studentUserId_key" ON batchwise.post_chats USING btree ("postId", "studentUserId")`
- `CREATE INDEX "post_chats_studentUserId_lastMessageAt_idx" ON batchwise.post_chats USING btree ("studentUserId", "lastMessageAt")`
- `CREATE INDEX "post_chats_teacherId_lastMessageAt_idx" ON batchwise.post_chats USING btree ("teacherId", "lastMessageAt")`

### `post_enrollments`
Student joined a post: ₹100 fee, 30/70 split, status, payment proof, paidVia (TEACHER/PLATFORM).
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `postId` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `studentUserId` | uuid | no |  |
| `price` | integer | no |  |
| `platformShare` | integer | no |  |
| `teacherShare` | integer | no |  |
| `status` | ChargeStatus | no | `'DUE'::"ChargeStatus"` |
| `paidAt` | timestamp without time zone | yes |  |
| `markedById` | uuid | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `paidVia` | text | yes |  |
| `proofUrl` | text | yes |  |
| `proofRef` | text | yes |  |
| `proofSubmittedAt` | timestamp without time zone | yes |  |

Constraints:
- `enrollment_split_chk` (CHECK): `CHECK (((price > 0) AND ("platformShare" >= 0) AND ("teacherShare" >= 0) AND (("platformShare" + "teacherShare") = price)))`
- `post_enrollments_postId_fkey` (FK): `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE RESTRICT`
- `post_enrollments_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX post_enrollments_pkey ON batchwise.post_enrollments USING btree (id)`
- `CREATE UNIQUE INDEX "post_enrollments_postId_studentUserId_key" ON batchwise.post_enrollments USING btree ("postId", "studentUserId")`
- `CREATE INDEX "post_enrollments_studentUserId_idx" ON batchwise.post_enrollments USING btree ("studentUserId")`
- `CREATE INDEX "post_enrollments_teacherId_status_idx" ON batchwise.post_enrollments USING btree ("teacherId", status)`

### `rate_limits`
Fixed-window counters for login/signup/upload rate limiting.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `key` | text | no |  |
| `windowStart` | timestamp without time zone | no |  |
| `count` | integer | no |  |

Constraints:
- `rate_limits_pkey` (PK): `PRIMARY KEY (key)`

Indexes:
- `CREATE UNIQUE INDEX rate_limits_pkey ON batchwise.rate_limits USING btree (key)`

### `request_responses`
A teacher's reply to a requirement, pointing at one of their posts.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `requestId` | uuid | no |  |
| `studentUserId` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `postId` | uuid | no |  |
| `message` | text | no |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `request_responses_postId_fkey` (FK): `FOREIGN KEY ("postId") REFERENCES market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `request_responses_requestId_fkey` (FK): `FOREIGN KEY ("requestId") REFERENCES student_requests(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `request_responses_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX request_responses_pkey ON batchwise.request_responses USING btree (id)`
- `CREATE UNIQUE INDEX "request_responses_requestId_teacherId_key" ON batchwise.request_responses USING btree ("requestId", "teacherId")`
- `CREATE INDEX "request_responses_teacherId_idx" ON batchwise.request_responses USING btree ("teacherId")`

### `stored_files`
Uploaded images and payment proofs as bytea (STORAGE_PROVIDER=database). `uploadedById` set for private proofs.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `key` | text | no |  |
| `contentType` | text | no |  |
| `size` | integer | no |  |
| `data` | bytea | no |  |
| `uploadedById` | uuid | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `stored_files_size_chk` (CHECK): `CHECK (((size > 0) AND (size <= 2097152)))`
- `stored_files_pkey` (PK): `PRIMARY KEY (key)`

Indexes:
- `CREATE UNIQUE INDEX stored_files_pkey ON batchwise.stored_files USING btree (key)`

### `student_requests`
"Posts by students": a student's teacher requirement.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `studentUserId` | uuid | no |  |
| `title` | text | no |  |
| `subject` | text | yes |  |
| `details` | text | no |  |
| `mode` | text | yes |  |
| `location` | text | yes |  |
| `schedule` | text | yes |  |
| `budget` | text | yes |  |
| `status` | RequestStatus | no | `'OPEN'::"RequestStatus"` |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `student_requests_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX student_requests_pkey ON batchwise.student_requests USING btree (id)`
- `CREATE INDEX "student_requests_status_createdAt_idx" ON batchwise.student_requests USING btree (status, "createdAt")`
- `CREATE INDEX "student_requests_studentUserId_createdAt_idx" ON batchwise.student_requests USING btree ("studentUserId", "createdAt")`

### `teacher_payouts`
Payouts recorded by Super Admin to teachers.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `amount` | integer | no |  |
| `method` | text | yes |  |
| `reference` | text | yes |  |
| `note` | text | yes |  |
| `paidAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `recordedById` | uuid | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |

Constraints:
- `payout_amount_chk` (CHECK): `CHECK ((amount > 0))`
- `teacher_payouts_teacherId_fkey` (FK): `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `teacher_payouts_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX teacher_payouts_pkey ON batchwise.teacher_payouts USING btree (id)`
- `CREATE INDEX "teacher_payouts_teacherId_idx" ON batchwise.teacher_payouts USING btree ("teacherId")`

### `teacher_profiles`
Teacher role: public profile, status, plan, affiliate attribution, mandatory payment QR/UPI.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `userId` | uuid | no |  |
| `displayName` | text | no |  |
| `slug` | text | no |  |
| `headline` | text | yes |  |
| `bio` | text | yes |  |
| `subjects` | _text | yes | `ARRAY[]::text[]` |
| `status` | TeacherStatus | no | `'ACTIVE'::"TeacherStatus"` |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |
| `affiliateId` | uuid | yes |  |
| `billingInterval` | BillingInterval | no | `'MONTHLY'::"BillingInterval"` |
| `referredAt` | timestamp without time zone | yes |  |
| `paymentQrUrl` | text | yes |  |
| `paymentUpi` | text | yes |  |

Constraints:
- `teacher_profiles_affiliateId_fkey` (FK): `FOREIGN KEY ("affiliateId") REFERENCES affiliates(id) ON UPDATE CASCADE ON DELETE SET NULL`
- `teacher_profiles_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX teacher_profiles_pkey ON batchwise.teacher_profiles USING btree (id)`
- `CREATE UNIQUE INDEX teacher_profiles_slug_key ON batchwise.teacher_profiles USING btree (slug)`
- `CREATE UNIQUE INDEX "teacher_profiles_userId_key" ON batchwise.teacher_profiles USING btree ("userId")`

### `teacher_subscriptions`
One row per teacher billing period (₹200/month or ₹2,000/year) with payment proof + review.
RLS: **enabled**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `teacherId` | uuid | no |  |
| `teacherUserId` | uuid | no |  |
| `periodStart` | timestamp without time zone | no |  |
| `periodEnd` | timestamp without time zone | no |  |
| `amount` | integer | no |  |
| `chatQuota` | integer | no |  |
| `status` | ChargeStatus | no | `'DUE'::"ChargeStatus"` |
| `paidAt` | timestamp without time zone | yes |  |
| `markedById` | uuid | yes |  |
| `note` | text | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `interval` | BillingInterval | no | `'MONTHLY'::"BillingInterval"` |
| `proofUrl` | text | yes |  |
| `proofRef` | text | yes |  |
| `proofSubmittedAt` | timestamp without time zone | yes |  |
| `reviewNote` | text | yes |  |

Constraints:
- `sub_amount_chk` (CHECK): `CHECK (((amount >= 0) AND ("chatQuota" > 0) AND ("periodEnd" > "periodStart")))`
- `teacher_subscriptions_teacherId_fkey` (FK): `FOREIGN KEY ("teacherId") REFERENCES teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE`
- `teacher_subscriptions_pkey` (PK): `PRIMARY KEY (id)`
- `sub_no_overlap` (EXCLUDE): `EXCLUDE USING gist ("teacherId" WITH =, tsrange("periodStart", "periodEnd") WITH &&)`

Indexes:
- `CREATE INDEX sub_no_overlap ON batchwise.teacher_subscriptions USING gist ("teacherId", tsrange("periodStart", "periodEnd"))`
- `CREATE UNIQUE INDEX teacher_subscriptions_pkey ON batchwise.teacher_subscriptions USING btree (id)`
- `CREATE INDEX "teacher_subscriptions_proofSubmittedAt_idx" ON batchwise.teacher_subscriptions USING btree ("proofSubmittedAt") WHERE (("proofSubmittedAt" IS NOT NULL) AND (status = 'DUE'::"ChargeStatus"))`
- `CREATE INDEX "teacher_subscriptions_teacherId_periodEnd_idx" ON batchwise.teacher_subscriptions USING btree ("teacherId", "periodEnd")`
- `CREATE UNIQUE INDEX "teacher_subscriptions_teacherId_periodStart_key" ON batchwise.teacher_subscriptions USING btree ("teacherId", "periodStart")`

### `users`
Every account (student, teacher, affiliate, admin). Custom auth; `isSuperAdmin` flag.
RLS: **disabled (server-only table)**

| Column | Type | Null | Default |
|---|---|---|---|
| `id` | uuid | no |  |
| `email` | citext | no |  |
| `phone` | text | yes |  |
| `name` | text | no |  |
| `passwordHash` | text | yes |  |
| `isSuperAdmin` | boolean | no | `false` |
| `avatarUrl` | text | yes |  |
| `status` | UserStatus | no | `'ACTIVE'::"UserStatus"` |
| `lastLoginAt` | timestamp without time zone | yes |  |
| `createdAt` | timestamp without time zone | no | `CURRENT_TIMESTAMP` |
| `updatedAt` | timestamp without time zone | no |  |

Constraints:
- `users_pkey` (PK): `PRIMARY KEY (id)`

Indexes:
- `CREATE UNIQUE INDEX users_email_key ON batchwise.users USING btree (email)`
- `CREATE UNIQUE INDEX users_pkey ON batchwise.users USING btree (id)`

## Recreating the schema in a NEW database (runbook — never on production)
1. New Postgres (or new Supabase project). Create roles: see bottom of `COMPLETE_SCHEMA.sql` (choose your own passwords).
2. Either run the 12 files in `MIGRATIONS/` in order with `prisma migrate deploy` (they target the connection's `schema=` search path; set `?schema=batchwise` in DIRECT_URL), **or** run `COMPLETE_SCHEMA.sql` once.
3. Point `DATABASE_URL` (pooler 6543, `?schema=batchwise&pgbouncer=true&connection_limit=1`) and `DIRECT_URL` (5432, `?schema=batchwise`) at it, user `batchwise_app`.
4. Create the Super Admin: run `npm run db:seed` **only on an empty new DB** (it wipes data and inserts demo accounts), then change the admin password; or insert a user with a bcrypt hash and `"isSuperAdmin"=true`.
5. Seed requirements: none are mandatory. `platform_settings` may stay empty (code defaults to the platform QR in `public/pay/`).

## Changing the production schema (for the next Claude)
- Write a new Prisma migration locally (`npx prisma migrate dev --name x` against the local DB) and test.
- Apply the same SQL to production with Supabase MCP `apply_migration`, prefixed `SET LOCAL search_path TO batchwise, public;`, **without** any `_prisma_migrations` insert.
- New tables: `ALTER TABLE … ENABLE ROW LEVEL SECURITY`, read policy, platform-only write policy, `GRANT SELECT, INSERT, UPDATE, DELETE ON … TO batchwise_runtime`.
- Prefer additive changes; ask the user before anything destructive.
