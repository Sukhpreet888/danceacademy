-- Student's one subject + board + weekly time slot, and demo classes booked with teachers.
CREATE TABLE "student_preferences" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "startHour" SMALLINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_preferences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT student_pref_slot_chk CHECK ("weekday" BETWEEN 0 AND 6 AND "startHour" BETWEEN 0 AND 23)
);
CREATE UNIQUE INDEX "student_preferences_userId_key" ON "student_preferences"("userId");
ALTER TABLE "student_preferences" ADD CONSTRAINT "student_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "demo_bookings" (
    "id" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "roomCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "cancelledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "demo_bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT demo_status_chk CHECK ("status" IN ('BOOKED', 'CANCELLED'))
);
CREATE UNIQUE INDEX "demo_bookings_roomCode_key" ON "demo_bookings"("roomCode");
CREATE INDEX "demo_bookings_studentUserId_idx" ON "demo_bookings"("studentUserId");
CREATE INDEX "demo_bookings_teacherId_startsAt_idx" ON "demo_bookings"("teacherId", "startsAt");
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_preferences" ENABLE ROW LEVEL SECURITY;
CREATE POLICY spref_read ON "student_preferences" FOR SELECT USING (app_platform() OR "userId" = app_user_id());
CREATE POLICY spref_write ON "student_preferences" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_preferences" TO batchwise_runtime;

ALTER TABLE "demo_bookings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY demo_read ON "demo_bookings" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY demo_write ON "demo_bookings" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "demo_bookings" TO batchwise_runtime;
