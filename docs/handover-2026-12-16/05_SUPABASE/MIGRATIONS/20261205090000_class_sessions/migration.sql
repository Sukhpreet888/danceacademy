-- Live class sessions with a video room, shown in teacher and student calendars
CREATE TYPE "ClassSessionStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

CREATE TABLE "class_sessions" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "roomCode" TEXT NOT NULL,
    "meetingUrl" TEXT,
    "notes" TEXT,
    "status" "ClassSessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "class_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "class_sessions_roomCode_key" ON "class_sessions"("roomCode");
CREATE INDEX "class_sessions_postId_startsAt_idx" ON "class_sessions"("postId", "startsAt");
CREATE INDEX "class_sessions_teacherId_startsAt_idx" ON "class_sessions"("teacherId", "startsAt");
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_postId_fkey" FOREIGN KEY ("postId") REFERENCES "market_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "class_sessions" ADD CONSTRAINT class_session_duration_chk CHECK ("durationMin" BETWEEN 15 AND 480);

-- The teacher and students who joined the class (not refunded) can read; every write goes through the service layer.
ALTER TABLE "class_sessions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY cs_read ON "class_sessions" FOR SELECT USING (
  app_platform() OR "teacherUserId" = app_user_id() OR EXISTS (
    SELECT 1 FROM "post_enrollments" e
    WHERE e."postId" = "class_sessions"."postId" AND e."studentUserId" = app_user_id() AND e.status <> 'REFUNDED'));
CREATE POLICY cs_write ON "class_sessions" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "class_sessions" TO batchwise_runtime;
