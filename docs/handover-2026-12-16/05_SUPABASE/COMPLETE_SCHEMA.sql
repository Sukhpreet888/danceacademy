-- Nexora Tutors (repo: batchwise) — Complete schema DDL (types, tables, keys, indexes, functions, RLS)
-- Generated 2026-12-16 READ-ONLY from a schema-only dump of the local dev database, which is built from
-- prisma/migrations and was verified to match production (Supabase project lqhyqkhlwlsxoazousif,
-- schema `batchwise`): same 22 tables, 242 columns, 34 policies, functions app_user_id/app_platform.
-- `public.` was rewritten to `batchwise.` to match production. Contains NO data and NO secrets.
-- DO NOT run this against the existing production database — it is already in this state.
-- Use only to recreate the schema in a NEW, EMPTY database (see MIGRATION_RUNBOOK in DATABASE_SCHEMA.md).

CREATE SCHEMA IF NOT EXISTS batchwise;
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA batchwise;
SET search_path TO batchwise, public;

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;

--
-- Name: AffiliateStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."AffiliateStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'SUSPENDED'
);

--
-- Name: BillingInterval; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."BillingInterval" AS ENUM (
    'MONTHLY',
    'YEARLY'
);

--
-- Name: ChargeStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."ChargeStatus" AS ENUM (
    'DUE',
    'PAID',
    'WAIVED',
    'REFUNDED'
);

--
-- Name: ChatRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."ChatRole" AS ENUM (
    'STUDENT',
    'AI',
    'TEACHER',
    'SYSTEM'
);

--
-- Name: ClassSessionStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."ClassSessionStatus" AS ENUM (
    'SCHEDULED',
    'CANCELLED'
);

--
-- Name: NotificationCategory; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."NotificationCategory" AS ENUM (
    'ESSENTIAL',
    'REMINDER',
    'MARKETING'
);

--
-- Name: NotificationChannel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."NotificationChannel" AS ENUM (
    'EMAIL',
    'SMS',
    'WHATSAPP',
    'IN_APP'
);

--
-- Name: NotificationStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."NotificationStatus" AS ENUM (
    'QUEUED',
    'SENDING',
    'SENT',
    'FAILED',
    'SKIPPED'
);

--
-- Name: PostStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."PostStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'ARCHIVED'
);

--
-- Name: RecipientType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."RecipientType" AS ENUM (
    'STUDENT',
    'GUARDIAN',
    'STAFF',
    'USER',
    'LEAD'
);

--
-- Name: RequestStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."RequestStatus" AS ENUM (
    'OPEN',
    'CLOSED'
);

--
-- Name: TeacherStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."TeacherStatus" AS ENUM (
    'ACTIVE',
    'SUSPENDED'
);

--
-- Name: UserStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE batchwise."UserStatus" AS ENUM (
    'ACTIVE',
    'DISABLED'
);

--
-- Name: app_platform(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION batchwise.app_platform() RETURNS boolean
    LANGUAGE sql STABLE
    AS $$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;

--
-- Name: app_user_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION batchwise.app_user_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

--
-- Name: affiliate_commissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.affiliate_commissions (
    id uuid NOT NULL,
    "affiliateId" uuid NOT NULL,
    "affiliateUserId" uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "subscriptionId" uuid NOT NULL,
    "baseAmount" integer NOT NULL,
    "rateBps" integer NOT NULL,
    amount integer NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT affiliate_commission_amount_chk CHECK (((amount >= 0) AND ("baseAmount" >= 0) AND (("rateBps" >= 0) AND ("rateBps" <= 10000))))
);

--
-- Name: affiliate_payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.affiliate_payouts (
    id uuid NOT NULL,
    "affiliateId" uuid NOT NULL,
    "affiliateUserId" uuid NOT NULL,
    amount integer NOT NULL,
    method text,
    reference text,
    note text,
    "paidAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "recordedById" uuid,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT affiliate_payout_amount_chk CHECK ((amount > 0))
);

--
-- Name: affiliates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.affiliates (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    code text NOT NULL,
    status batchwise."AffiliateStatus" DEFAULT 'PENDING'::batchwise."AffiliateStatus" NOT NULL,
    pitch text,
    website text,
    "payoutDetails" text,
    "reviewNote" text,
    "reviewedById" uuid,
    "approvedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.audit_logs (
    id uuid NOT NULL,
    "actorUserId" uuid,
    "actorName" text,
    action text NOT NULL,
    "entityType" text NOT NULL,
    "entityId" text,
    summary text,
    before jsonb,
    after jsonb,
    meta jsonb,
    ip text,
    "userAgent" text,
    "supportMode" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.auth_sessions (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "tokenHash" text NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    ip text,
    "userAgent" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "lastSeenAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "revokedAt" timestamp(3) without time zone
);

--
-- Name: class_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.class_sessions (
    id uuid NOT NULL,
    "postId" uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "startsAt" timestamp(3) without time zone NOT NULL,
    "durationMin" integer NOT NULL,
    "roomCode" text NOT NULL,
    "meetingUrl" text,
    notes text,
    status batchwise."ClassSessionStatus" DEFAULT 'SCHEDULED'::batchwise."ClassSessionStatus" NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    CONSTRAINT class_session_duration_chk CHECK ((("durationMin" >= 15) AND ("durationMin" <= 480)))
);

--
-- Name: job_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.job_runs (
    id uuid NOT NULL,
    job text NOT NULL,
    "startedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "finishedAt" timestamp(3) without time zone,
    ok boolean,
    detail jsonb
);

--
-- Name: market_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.market_posts (
    id uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    title text NOT NULL,
    subject text,
    summary text,
    body text NOT NULL,
    schedule text,
    mode text,
    location text,
    price integer NOT NULL,
    status batchwise."PostStatus" DEFAULT 'DRAFT'::batchwise."PostStatus" NOT NULL,
    "publishedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    faqs jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT post_body_len_chk CHECK (((char_length(body) <= 20000) AND (char_length(title) <= 160))),
    CONSTRAINT post_price_chk CHECK ((price > 0))
);

--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.notifications (
    id uuid NOT NULL,
    channel batchwise."NotificationChannel" NOT NULL,
    category batchwise."NotificationCategory" DEFAULT 'ESSENTIAL'::batchwise."NotificationCategory" NOT NULL,
    status batchwise."NotificationStatus" DEFAULT 'QUEUED'::batchwise."NotificationStatus" NOT NULL,
    "templateKey" text NOT NULL,
    "recipientType" batchwise."RecipientType" NOT NULL,
    "recipientUserId" uuid,
    "recipientName" text,
    "toAddress" text,
    subject text,
    body text NOT NULL,
    data jsonb,
    "dedupeKey" text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "maxAttempts" integer DEFAULT 5 NOT NULL,
    "nextAttemptAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "lastError" text,
    provider text,
    "providerMessageId" text,
    "sentAt" timestamp(3) without time zone,
    "readAt" timestamp(3) without time zone,
    "relatedType" text,
    "relatedId" uuid,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.password_reset_tokens (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "tokenHash" text NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "usedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: platform_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.platform_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: post_chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.post_chat_messages (
    id uuid NOT NULL,
    "chatId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "studentUserId" uuid NOT NULL,
    role batchwise."ChatRole" NOT NULL,
    body text NOT NULL,
    "inputTokens" integer,
    "outputTokens" integer,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chat_msg_len_chk CHECK (((char_length(body) >= 1) AND (char_length(body) <= 8000)))
);

--
-- Name: post_chats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.post_chats (
    id uuid NOT NULL,
    "postId" uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "studentUserId" uuid NOT NULL,
    "aiEnabled" boolean DEFAULT true NOT NULL,
    "countsTowardQuota" boolean DEFAULT false NOT NULL,
    "subscriptionId" uuid,
    "lastMessageAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "teacherReadAt" timestamp(3) without time zone,
    "studentReadAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

--
-- Name: post_enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.post_enrollments (
    id uuid NOT NULL,
    "postId" uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "studentUserId" uuid NOT NULL,
    price integer NOT NULL,
    "platformShare" integer NOT NULL,
    "teacherShare" integer NOT NULL,
    status batchwise."ChargeStatus" DEFAULT 'DUE'::batchwise."ChargeStatus" NOT NULL,
    "paidAt" timestamp(3) without time zone,
    "markedById" uuid,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "paidVia" text,
    "proofUrl" text,
    "proofRef" text,
    "proofSubmittedAt" timestamp(3) without time zone,
    CONSTRAINT enrollment_split_chk CHECK (((price > 0) AND ("platformShare" >= 0) AND ("teacherShare" >= 0) AND (("platformShare" + "teacherShare") = price)))
);

--
-- Name: rate_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.rate_limits (
    key text NOT NULL,
    "windowStart" timestamp(3) without time zone NOT NULL,
    count integer NOT NULL
);

--
-- Name: request_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.request_responses (
    id uuid NOT NULL,
    "requestId" uuid NOT NULL,
    "studentUserId" uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "postId" uuid NOT NULL,
    message text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: stored_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.stored_files (
    key text NOT NULL,
    "contentType" text NOT NULL,
    size integer NOT NULL,
    data bytea NOT NULL,
    "uploadedById" uuid,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT stored_files_size_chk CHECK (((size > 0) AND (size <= 2097152)))
);

--
-- Name: student_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.student_requests (
    id uuid NOT NULL,
    "studentUserId" uuid NOT NULL,
    title text NOT NULL,
    subject text,
    details text NOT NULL,
    mode text,
    location text,
    schedule text,
    budget text,
    status batchwise."RequestStatus" DEFAULT 'OPEN'::batchwise."RequestStatus" NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: teacher_payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.teacher_payouts (
    id uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    amount integer NOT NULL,
    method text,
    reference text,
    note text,
    "paidAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "recordedById" uuid,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT payout_amount_chk CHECK ((amount > 0))
);

--
-- Name: teacher_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.teacher_profiles (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "displayName" text NOT NULL,
    slug text NOT NULL,
    headline text,
    bio text,
    subjects text[] DEFAULT ARRAY[]::text[],
    status batchwise."TeacherStatus" DEFAULT 'ACTIVE'::batchwise."TeacherStatus" NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "affiliateId" uuid,
    "billingInterval" batchwise."BillingInterval" DEFAULT 'MONTHLY'::batchwise."BillingInterval" NOT NULL,
    "referredAt" timestamp(3) without time zone,
    "paymentQrUrl" text,
    "paymentUpi" text
);

--
-- Name: teacher_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.teacher_subscriptions (
    id uuid NOT NULL,
    "teacherId" uuid NOT NULL,
    "teacherUserId" uuid NOT NULL,
    "periodStart" timestamp(3) without time zone NOT NULL,
    "periodEnd" timestamp(3) without time zone NOT NULL,
    amount integer NOT NULL,
    "chatQuota" integer NOT NULL,
    status batchwise."ChargeStatus" DEFAULT 'DUE'::batchwise."ChargeStatus" NOT NULL,
    "paidAt" timestamp(3) without time zone,
    "markedById" uuid,
    note text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "interval" batchwise."BillingInterval" DEFAULT 'MONTHLY'::batchwise."BillingInterval" NOT NULL,
    "proofUrl" text,
    "proofRef" text,
    "proofSubmittedAt" timestamp(3) without time zone,
    "reviewNote" text,
    CONSTRAINT sub_amount_chk CHECK (((amount >= 0) AND ("chatQuota" > 0) AND ("periodEnd" > "periodStart")))
);

--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE batchwise.users (
    id uuid NOT NULL,
    email batchwise.citext NOT NULL,
    phone text,
    name text NOT NULL,
    "passwordHash" text,
    "isSuperAdmin" boolean DEFAULT false NOT NULL,
    "avatarUrl" text,
    status batchwise."UserStatus" DEFAULT 'ACTIVE'::batchwise."UserStatus" NOT NULL,
    "lastLoginAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

--
-- Name: affiliate_commissions affiliate_commissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliate_commissions
    ADD CONSTRAINT affiliate_commissions_pkey PRIMARY KEY (id);

--
-- Name: affiliate_payouts affiliate_payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliate_payouts
    ADD CONSTRAINT affiliate_payouts_pkey PRIMARY KEY (id);

--
-- Name: affiliates affiliates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliates
    ADD CONSTRAINT affiliates_pkey PRIMARY KEY (id);

--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);

--
-- Name: class_sessions class_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.class_sessions
    ADD CONSTRAINT class_sessions_pkey PRIMARY KEY (id);

--
-- Name: job_runs job_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.job_runs
    ADD CONSTRAINT job_runs_pkey PRIMARY KEY (id);

--
-- Name: market_posts market_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.market_posts
    ADD CONSTRAINT market_posts_pkey PRIMARY KEY (id);

--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);

--
-- Name: platform_settings platform_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.platform_settings
    ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (key);

--
-- Name: post_chat_messages post_chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_chat_messages
    ADD CONSTRAINT post_chat_messages_pkey PRIMARY KEY (id);

--
-- Name: post_chats post_chats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_chats
    ADD CONSTRAINT post_chats_pkey PRIMARY KEY (id);

--
-- Name: post_enrollments post_enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_enrollments
    ADD CONSTRAINT post_enrollments_pkey PRIMARY KEY (id);

--
-- Name: rate_limits rate_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.rate_limits
    ADD CONSTRAINT rate_limits_pkey PRIMARY KEY (key);

--
-- Name: request_responses request_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.request_responses
    ADD CONSTRAINT request_responses_pkey PRIMARY KEY (id);

--
-- Name: stored_files stored_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.stored_files
    ADD CONSTRAINT stored_files_pkey PRIMARY KEY (key);

--
-- Name: student_requests student_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.student_requests
    ADD CONSTRAINT student_requests_pkey PRIMARY KEY (id);

--
-- Name: teacher_subscriptions sub_no_overlap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_subscriptions
    ADD CONSTRAINT sub_no_overlap EXCLUDE USING gist ("teacherId" WITH =, tsrange("periodStart", "periodEnd") WITH &&);

--
-- Name: teacher_payouts teacher_payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_payouts
    ADD CONSTRAINT teacher_payouts_pkey PRIMARY KEY (id);

--
-- Name: teacher_profiles teacher_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_profiles
    ADD CONSTRAINT teacher_profiles_pkey PRIMARY KEY (id);

--
-- Name: teacher_subscriptions teacher_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_subscriptions
    ADD CONSTRAINT teacher_subscriptions_pkey PRIMARY KEY (id);

--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

--
-- Name: affiliate_commissions_affiliateId_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "affiliate_commissions_affiliateId_createdAt_idx" ON batchwise.affiliate_commissions USING btree ("affiliateId", "createdAt");

--
-- Name: affiliate_commissions_subscriptionId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "affiliate_commissions_subscriptionId_key" ON batchwise.affiliate_commissions USING btree ("subscriptionId");

--
-- Name: affiliate_payouts_affiliateId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "affiliate_payouts_affiliateId_idx" ON batchwise.affiliate_payouts USING btree ("affiliateId");

--
-- Name: affiliates_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX affiliates_code_key ON batchwise.affiliates USING btree (code);

--
-- Name: affiliates_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX affiliates_status_idx ON batchwise.affiliates USING btree (status);

--
-- Name: affiliates_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "affiliates_userId_key" ON batchwise.affiliates USING btree ("userId");

--
-- Name: audit_logs_entityType_entityId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "audit_logs_entityType_entityId_idx" ON batchwise.audit_logs USING btree ("entityType", "entityId");

--
-- Name: auth_sessions_tokenHash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "auth_sessions_tokenHash_key" ON batchwise.auth_sessions USING btree ("tokenHash");

--
-- Name: auth_sessions_userId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "auth_sessions_userId_idx" ON batchwise.auth_sessions USING btree ("userId");

--
-- Name: class_sessions_postId_startsAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "class_sessions_postId_startsAt_idx" ON batchwise.class_sessions USING btree ("postId", "startsAt");

--
-- Name: class_sessions_roomCode_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "class_sessions_roomCode_key" ON batchwise.class_sessions USING btree ("roomCode");

--
-- Name: class_sessions_teacherId_startsAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "class_sessions_teacherId_startsAt_idx" ON batchwise.class_sessions USING btree ("teacherId", "startsAt");

--
-- Name: job_runs_job_startedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "job_runs_job_startedAt_idx" ON batchwise.job_runs USING btree (job, "startedAt");

--
-- Name: market_posts_status_publishedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_posts_status_publishedAt_idx" ON batchwise.market_posts USING btree (status, "publishedAt");

--
-- Name: market_posts_teacherId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_posts_teacherId_idx" ON batchwise.market_posts USING btree ("teacherId");

--
-- Name: notifications_dedupeKey_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON batchwise.notifications USING btree ("dedupeKey");

--
-- Name: notifications_recipientUserId_channel_readAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "notifications_recipientUserId_channel_readAt_idx" ON batchwise.notifications USING btree ("recipientUserId", channel, "readAt");

--
-- Name: notifications_status_nextAttemptAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "notifications_status_nextAttemptAt_idx" ON batchwise.notifications USING btree (status, "nextAttemptAt");

--
-- Name: password_reset_tokens_tokenHash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON batchwise.password_reset_tokens USING btree ("tokenHash");

--
-- Name: post_chat_messages_chatId_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "post_chat_messages_chatId_createdAt_idx" ON batchwise.post_chat_messages USING btree ("chatId", "createdAt");

--
-- Name: post_chats_postId_studentUserId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "post_chats_postId_studentUserId_key" ON batchwise.post_chats USING btree ("postId", "studentUserId");

--
-- Name: post_chats_studentUserId_lastMessageAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "post_chats_studentUserId_lastMessageAt_idx" ON batchwise.post_chats USING btree ("studentUserId", "lastMessageAt");

--
-- Name: post_chats_teacherId_lastMessageAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "post_chats_teacherId_lastMessageAt_idx" ON batchwise.post_chats USING btree ("teacherId", "lastMessageAt");

--
-- Name: post_enrollments_postId_studentUserId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "post_enrollments_postId_studentUserId_key" ON batchwise.post_enrollments USING btree ("postId", "studentUserId");

--
-- Name: post_enrollments_studentUserId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "post_enrollments_studentUserId_idx" ON batchwise.post_enrollments USING btree ("studentUserId");

--
-- Name: post_enrollments_teacherId_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "post_enrollments_teacherId_status_idx" ON batchwise.post_enrollments USING btree ("teacherId", status);

--
-- Name: request_responses_requestId_teacherId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "request_responses_requestId_teacherId_key" ON batchwise.request_responses USING btree ("requestId", "teacherId");

--
-- Name: request_responses_teacherId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "request_responses_teacherId_idx" ON batchwise.request_responses USING btree ("teacherId");

--
-- Name: student_requests_status_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "student_requests_status_createdAt_idx" ON batchwise.student_requests USING btree (status, "createdAt");

--
-- Name: student_requests_studentUserId_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "student_requests_studentUserId_createdAt_idx" ON batchwise.student_requests USING btree ("studentUserId", "createdAt");

--
-- Name: teacher_payouts_teacherId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "teacher_payouts_teacherId_idx" ON batchwise.teacher_payouts USING btree ("teacherId");

--
-- Name: teacher_profiles_slug_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX teacher_profiles_slug_key ON batchwise.teacher_profiles USING btree (slug);

--
-- Name: teacher_profiles_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "teacher_profiles_userId_key" ON batchwise.teacher_profiles USING btree ("userId");

--
-- Name: teacher_subscriptions_proofSubmittedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "teacher_subscriptions_proofSubmittedAt_idx" ON batchwise.teacher_subscriptions USING btree ("proofSubmittedAt") WHERE (("proofSubmittedAt" IS NOT NULL) AND (status = 'DUE'::batchwise."ChargeStatus"));

--
-- Name: teacher_subscriptions_teacherId_periodEnd_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "teacher_subscriptions_teacherId_periodEnd_idx" ON batchwise.teacher_subscriptions USING btree ("teacherId", "periodEnd");

--
-- Name: teacher_subscriptions_teacherId_periodStart_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "teacher_subscriptions_teacherId_periodStart_key" ON batchwise.teacher_subscriptions USING btree ("teacherId", "periodStart");

--
-- Name: users_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_email_key ON batchwise.users USING btree (email);

--
-- Name: affiliate_commissions affiliate_commissions_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliate_commissions
    ADD CONSTRAINT "affiliate_commissions_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES batchwise.affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: affiliate_commissions affiliate_commissions_subscriptionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliate_commissions
    ADD CONSTRAINT "affiliate_commissions_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES batchwise.teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: affiliate_payouts affiliate_payouts_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliate_payouts
    ADD CONSTRAINT "affiliate_payouts_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES batchwise.affiliates(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: affiliates affiliates_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.affiliates
    ADD CONSTRAINT "affiliates_userId_fkey" FOREIGN KEY ("userId") REFERENCES batchwise.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: auth_sessions auth_sessions_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.auth_sessions
    ADD CONSTRAINT "auth_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES batchwise.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: class_sessions class_sessions_postId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.class_sessions
    ADD CONSTRAINT "class_sessions_postId_fkey" FOREIGN KEY ("postId") REFERENCES batchwise.market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: market_posts market_posts_teacherId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.market_posts
    ADD CONSTRAINT "market_posts_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES batchwise.teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: password_reset_tokens password_reset_tokens_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.password_reset_tokens
    ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES batchwise.users(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: post_chat_messages post_chat_messages_chatId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_chat_messages
    ADD CONSTRAINT "post_chat_messages_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES batchwise.post_chats(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: post_chats post_chats_postId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_chats
    ADD CONSTRAINT "post_chats_postId_fkey" FOREIGN KEY ("postId") REFERENCES batchwise.market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: post_chats post_chats_subscriptionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_chats
    ADD CONSTRAINT "post_chats_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES batchwise.teacher_subscriptions(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: post_enrollments post_enrollments_postId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.post_enrollments
    ADD CONSTRAINT "post_enrollments_postId_fkey" FOREIGN KEY ("postId") REFERENCES batchwise.market_posts(id) ON UPDATE CASCADE ON DELETE RESTRICT;

--
-- Name: request_responses request_responses_postId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.request_responses
    ADD CONSTRAINT "request_responses_postId_fkey" FOREIGN KEY ("postId") REFERENCES batchwise.market_posts(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: request_responses request_responses_requestId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.request_responses
    ADD CONSTRAINT "request_responses_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES batchwise.student_requests(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: teacher_payouts teacher_payouts_teacherId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_payouts
    ADD CONSTRAINT "teacher_payouts_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES batchwise.teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: teacher_profiles teacher_profiles_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_profiles
    ADD CONSTRAINT "teacher_profiles_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES batchwise.affiliates(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: teacher_subscriptions teacher_subscriptions_teacherId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY batchwise.teacher_subscriptions
    ADD CONSTRAINT "teacher_subscriptions_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES batchwise.teacher_profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: affiliates af_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY af_read ON batchwise.affiliates FOR SELECT USING ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: affiliates af_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY af_write ON batchwise.affiliates USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: affiliate_commissions afc_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afc_read ON batchwise.affiliate_commissions FOR SELECT USING ((batchwise.app_platform() OR ("affiliateUserId" = batchwise.app_user_id())));

--
-- Name: affiliate_commissions afc_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afc_write ON batchwise.affiliate_commissions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: affiliate_commissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliate_commissions ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliate_payouts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliate_payouts ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliates ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliate_payouts afp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afp_read ON batchwise.affiliate_payouts FOR SELECT USING ((batchwise.app_platform() OR ("affiliateUserId" = batchwise.app_user_id())));

--
-- Name: affiliate_payouts afp_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afp_write ON batchwise.affiliate_payouts USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: audit_logs audit_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_insert ON batchwise.audit_logs FOR INSERT WITH CHECK (true);

--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs audit_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_read ON batchwise.audit_logs FOR SELECT USING (batchwise.app_platform());

--
-- Name: class_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.class_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: class_sessions cs_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_read ON batchwise.class_sessions FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id()) OR (EXISTS ( SELECT 1
   FROM batchwise.post_enrollments e
  WHERE ((e."postId" = class_sessions."postId") AND (e."studentUserId" = batchwise.app_user_id()) AND (e.status <> 'REFUNDED'::batchwise."ChargeStatus"))))));

--
-- Name: class_sessions cs_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_write ON batchwise.class_sessions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: notifications inbox; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inbox ON batchwise.notifications USING ((batchwise.app_platform() OR (("recipientUserId" IS NOT NULL) AND ("recipientUserId" = batchwise.app_user_id())))) WITH CHECK ((batchwise.app_platform() OR (("recipientUserId" IS NOT NULL) AND ("recipientUserId" = batchwise.app_user_id()))));

--
-- Name: market_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.market_posts ENABLE ROW LEVEL SECURITY;

--
-- Name: market_posts mp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mp_read ON batchwise.market_posts FOR SELECT USING ((batchwise.app_platform() OR (status = 'PUBLISHED'::batchwise."PostStatus") OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: market_posts mp_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mp_write ON batchwise.market_posts USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id()))) WITH CHECK ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: post_chats pc_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pc_read ON batchwise.post_chats FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_chats pc_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pc_write ON batchwise.post_chats USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: post_chat_messages pcm_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_delete ON batchwise.post_chat_messages FOR DELETE USING (batchwise.app_platform());

--
-- Name: post_chat_messages pcm_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_insert ON batchwise.post_chat_messages FOR INSERT WITH CHECK ((batchwise.app_platform() OR ((EXISTS ( SELECT 1
   FROM batchwise.post_chats c
  WHERE ((c.id = post_chat_messages."chatId") AND (c."studentUserId" = post_chat_messages."studentUserId") AND (c."teacherUserId" = post_chat_messages."teacherUserId")))) AND (((role = 'STUDENT'::batchwise."ChatRole") AND ("studentUserId" = batchwise.app_user_id())) OR ((role = 'TEACHER'::batchwise."ChatRole") AND ("teacherUserId" = batchwise.app_user_id()))))));

--
-- Name: post_chat_messages pcm_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_read ON batchwise.post_chat_messages FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_enrollments pe_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_delete ON batchwise.post_enrollments FOR DELETE USING (batchwise.app_platform());

--
-- Name: post_enrollments pe_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_insert ON batchwise.post_enrollments FOR INSERT WITH CHECK ((batchwise.app_platform() OR (("studentUserId" = batchwise.app_user_id()) AND (status = 'DUE'::batchwise."ChargeStatus"))));

--
-- Name: post_enrollments pe_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_read ON batchwise.post_enrollments FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_enrollments pe_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_update ON batchwise.post_enrollments FOR UPDATE USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: post_chat_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_chat_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: post_chats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_chats ENABLE ROW LEVEL SECURITY;

--
-- Name: post_enrollments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_enrollments ENABLE ROW LEVEL SECURITY;

--
-- Name: request_responses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.request_responses ENABLE ROW LEVEL SECURITY;

--
-- Name: request_responses rr_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rr_read ON batchwise.request_responses FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: request_responses rr_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rr_write ON batchwise.request_responses USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: student_requests sr_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sr_read ON batchwise.student_requests FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ((status = 'OPEN'::batchwise."RequestStatus") AND (EXISTS ( SELECT 1
   FROM batchwise.teacher_profiles t
  WHERE ((t."userId" = batchwise.app_user_id()) AND (t.status = 'ACTIVE'::batchwise."TeacherStatus")))))));

--
-- Name: student_requests sr_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sr_write ON batchwise.student_requests USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: student_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.student_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_payouts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_payouts ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_profiles tp_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_delete ON batchwise.teacher_profiles FOR DELETE USING (batchwise.app_platform());

--
-- Name: teacher_profiles tp_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_insert ON batchwise.teacher_profiles FOR INSERT WITH CHECK ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: teacher_profiles tp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_read ON batchwise.teacher_profiles FOR SELECT USING (true);

--
-- Name: teacher_profiles tp_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_update ON batchwise.teacher_profiles FOR UPDATE USING ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id()))) WITH CHECK ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: teacher_payouts tpo_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tpo_read ON batchwise.teacher_payouts FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: teacher_payouts tpo_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tpo_write ON batchwise.teacher_payouts USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: teacher_subscriptions ts_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ts_read ON batchwise.teacher_subscriptions FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: teacher_subscriptions ts_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ts_write ON batchwise.teacher_subscriptions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- PostgreSQL database dump complete
--;

-- ---------------------------------------------------------------------------
-- Roles & grants (observed in production; passwords are NOT included — set your own)
-- Production roles: batchwise_runtime (NOLOGIN, grant target) and batchwise_app (LOGIN, NOBYPASSRLS,
-- member of batchwise_runtime). The app connects as batchwise_app so RLS is always enforced.
-- CREATE ROLE batchwise_runtime NOLOGIN;
-- CREATE ROLE batchwise_app LOGIN PASSWORD '<choose-a-strong-password>' NOSUPERUSER NOBYPASSRLS;
-- GRANT batchwise_runtime TO batchwise_app;
GRANT USAGE ON SCHEMA batchwise TO batchwise_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA batchwise TO batchwise_runtime;
