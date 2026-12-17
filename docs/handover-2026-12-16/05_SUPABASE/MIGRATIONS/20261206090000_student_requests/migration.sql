-- Students post what they're looking for; teachers respond with one of their classes
CREATE TYPE "RequestStatus" AS ENUM ('OPEN', 'CLOSED');

CREATE TABLE "student_requests" (
    "id" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT,
    "details" TEXT NOT NULL,
    "mode" TEXT,
    "location" TEXT,
    "schedule" TEXT,
    "budget" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "student_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "student_requests_status_createdAt_idx" ON "student_requests"("status", "createdAt");
CREATE INDEX "student_requests_studentUserId_createdAt_idx" ON "student_requests"("studentUserId", "createdAt");

CREATE TABLE "request_responses" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "request_responses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "request_responses_requestId_teacherId_key" ON "request_responses"("requestId", "teacherId");
CREATE INDEX "request_responses_teacherId_idx" ON "request_responses"("teacherId");
ALTER TABLE "request_responses" ADD CONSTRAINT "request_responses_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "student_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "request_responses" ADD CONSTRAINT "request_responses_postId_fkey" FOREIGN KEY ("postId") REFERENCES "market_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Requests: the student who posted, and active teachers while open. Responses: the student and the responding teacher.
ALTER TABLE "student_requests" ENABLE ROW LEVEL SECURITY;
CREATE POLICY sr_read ON "student_requests" FOR SELECT USING (
  app_platform() OR "studentUserId" = app_user_id() OR (status = 'OPEN' AND EXISTS (
    SELECT 1 FROM "teacher_profiles" t WHERE t."userId" = app_user_id() AND t.status = 'ACTIVE')));
CREATE POLICY sr_write ON "student_requests" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
ALTER TABLE "request_responses" ENABLE ROW LEVEL SECURITY;
CREATE POLICY rr_read ON "request_responses" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY rr_write ON "request_responses" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_requests", "request_responses" TO batchwise_runtime;
