-- CreateEnum
CREATE TYPE "TeacherStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ChargeStatus" AS ENUM ('DUE', 'PAID', 'WAIVED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "ChatRole" AS ENUM ('STUDENT', 'AI', 'TEACHER', 'SYSTEM');

-- CreateTable
CREATE TABLE "teacher_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "headline" TEXT,
    "bio" TEXT,
    "subjects" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "TeacherStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teacher_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teacher_subscriptions" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "chatQuota" INTEGER NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'DUE',
    "paidAt" TIMESTAMP(3),
    "markedById" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_posts" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT,
    "summary" TEXT,
    "body" TEXT NOT NULL,
    "schedule" TEXT,
    "mode" TEXT,
    "location" TEXT,
    "price" INTEGER NOT NULL,
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_enrollments" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "price" INTEGER NOT NULL,
    "platformShare" INTEGER NOT NULL,
    "teacherShare" INTEGER NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'DUE',
    "paidAt" TIMESTAMP(3),
    "markedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_chats" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
    "countsTowardQuota" BOOLEAN NOT NULL DEFAULT false,
    "subscriptionId" UUID,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "teacherReadAt" TIMESTAMP(3),
    "studentReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_chats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_chat_messages" (
    "id" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "role" "ChatRole" NOT NULL,
    "body" TEXT NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teacher_payouts" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teacher_profiles_userId_key" ON "teacher_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_profiles_slug_key" ON "teacher_profiles"("slug");

-- CreateIndex
CREATE INDEX "teacher_subscriptions_teacherId_periodEnd_idx" ON "teacher_subscriptions"("teacherId", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_subscriptions_teacherId_periodStart_key" ON "teacher_subscriptions"("teacherId", "periodStart");

-- CreateIndex
CREATE INDEX "market_posts_status_publishedAt_idx" ON "market_posts"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "market_posts_teacherId_idx" ON "market_posts"("teacherId");

-- CreateIndex
CREATE INDEX "post_enrollments_teacherId_status_idx" ON "post_enrollments"("teacherId", "status");

-- CreateIndex
CREATE INDEX "post_enrollments_studentUserId_idx" ON "post_enrollments"("studentUserId");

-- CreateIndex
CREATE UNIQUE INDEX "post_enrollments_postId_studentUserId_key" ON "post_enrollments"("postId", "studentUserId");

-- CreateIndex
CREATE INDEX "post_chats_teacherId_lastMessageAt_idx" ON "post_chats"("teacherId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "post_chats_studentUserId_lastMessageAt_idx" ON "post_chats"("studentUserId", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "post_chats_postId_studentUserId_key" ON "post_chats"("postId", "studentUserId");

-- CreateIndex
CREATE INDEX "post_chat_messages_chatId_createdAt_idx" ON "post_chat_messages"("chatId", "createdAt");

-- CreateIndex
CREATE INDEX "teacher_payouts_teacherId_idx" ON "teacher_payouts"("teacherId");

-- AddForeignKey
ALTER TABLE "teacher_subscriptions" ADD CONSTRAINT "teacher_subscriptions_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_posts" ADD CONSTRAINT "market_posts_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_enrollments" ADD CONSTRAINT "post_enrollments_postId_fkey" FOREIGN KEY ("postId") REFERENCES "market_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_chats" ADD CONSTRAINT "post_chats_postId_fkey" FOREIGN KEY ("postId") REFERENCES "market_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_chats" ADD CONSTRAINT "post_chats_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "teacher_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_chat_messages" ADD CONSTRAINT "post_chat_messages_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "post_chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_payouts" ADD CONSTRAINT "teacher_payouts_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ════════════════════════ Marketplace: integrity ════════════════════════
ALTER TABLE "teacher_subscriptions" ADD CONSTRAINT sub_amount_chk CHECK (amount >= 0 AND "chatQuota" > 0 AND "periodEnd" > "periodStart");
ALTER TABLE "teacher_subscriptions" ADD CONSTRAINT sub_no_overlap
  EXCLUDE USING gist ("teacherId" WITH =, tsrange("periodStart", "periodEnd") WITH &&);
ALTER TABLE "market_posts" ADD CONSTRAINT post_price_chk CHECK (price > 0);
ALTER TABLE "market_posts" ADD CONSTRAINT post_body_len_chk CHECK (char_length(body) <= 20000 AND char_length(title) <= 160);
ALTER TABLE "post_enrollments" ADD CONSTRAINT enrollment_split_chk CHECK (price > 0 AND "platformShare" >= 0 AND "teacherShare" >= 0 AND "platformShare" + "teacherShare" = price);
ALTER TABLE "post_chat_messages" ADD CONSTRAINT chat_msg_len_chk CHECK (char_length(body) BETWEEN 1 AND 8000);
ALTER TABLE "teacher_payouts" ADD CONSTRAINT payout_amount_chk CHECK (amount > 0);

-- ════════════════════════ Marketplace: row level security ════════════════════════
-- Not organisation-scoped: access is by user (app.user_id) or platform scope.
ALTER TABLE "teacher_profiles" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tp_read ON "teacher_profiles" FOR SELECT USING (true);
CREATE POLICY tp_insert ON "teacher_profiles" FOR INSERT WITH CHECK (app_platform() OR "userId" = app_user_id());
CREATE POLICY tp_update ON "teacher_profiles" FOR UPDATE USING (app_platform() OR "userId" = app_user_id()) WITH CHECK (app_platform() OR "userId" = app_user_id());
CREATE POLICY tp_delete ON "teacher_profiles" FOR DELETE USING (app_platform());

ALTER TABLE "market_posts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY mp_read ON "market_posts" FOR SELECT USING (app_platform() OR status = 'PUBLISHED' OR "teacherUserId" = app_user_id());
CREATE POLICY mp_write ON "market_posts" FOR ALL USING (app_platform() OR "teacherUserId" = app_user_id()) WITH CHECK (app_platform() OR "teacherUserId" = app_user_id());

-- Subscriptions & payouts: the teacher may read their own; only the platform writes.
ALTER TABLE "teacher_subscriptions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY ts_read ON "teacher_subscriptions" FOR SELECT USING (app_platform() OR "teacherUserId" = app_user_id());
CREATE POLICY ts_write ON "teacher_subscriptions" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
ALTER TABLE "teacher_payouts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tpo_read ON "teacher_payouts" FOR SELECT USING (app_platform() OR "teacherUserId" = app_user_id());
CREATE POLICY tpo_write ON "teacher_payouts" FOR ALL USING (app_platform()) WITH CHECK (app_platform());

-- Enrolment charges: both parties read; a student may only create their own DUE charge; status changes are platform-only.
ALTER TABLE "post_enrollments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY pe_read ON "post_enrollments" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY pe_insert ON "post_enrollments" FOR INSERT WITH CHECK (app_platform() OR ("studentUserId" = app_user_id() AND status = 'DUE'));
CREATE POLICY pe_update ON "post_enrollments" FOR UPDATE USING (app_platform()) WITH CHECK (app_platform());
CREATE POLICY pe_delete ON "post_enrollments" FOR DELETE USING (app_platform());

-- Chats: both parties read; created/updated by the platform (quota accounting happens there).
ALTER TABLE "post_chats" ENABLE ROW LEVEL SECURITY;
CREATE POLICY pc_read ON "post_chats" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY pc_write ON "post_chats" FOR ALL USING (app_platform()) WITH CHECK (app_platform());

-- Messages: parties read; a student/teacher may only post as themselves into a chat they belong to.
ALTER TABLE "post_chat_messages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY pcm_read ON "post_chat_messages" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY pcm_insert ON "post_chat_messages" FOR INSERT WITH CHECK (
  app_platform() OR (
    EXISTS (SELECT 1 FROM post_chats c WHERE c.id = "chatId" AND c."studentUserId" = post_chat_messages."studentUserId" AND c."teacherUserId" = post_chat_messages."teacherUserId")
    AND ((role = 'STUDENT' AND "studentUserId" = app_user_id()) OR (role = 'TEACHER' AND "teacherUserId" = app_user_id()))
  ));
CREATE POLICY pcm_delete ON "post_chat_messages" FOR DELETE USING (app_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_profiles", "teacher_subscriptions", "market_posts", "post_enrollments", "post_chats", "post_chat_messages", "teacher_payouts" TO batchwise_runtime;
