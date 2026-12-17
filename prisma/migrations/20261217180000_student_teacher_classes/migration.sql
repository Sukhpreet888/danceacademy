-- After the 3 demos the student chooses one teacher (final); weekly ₹100 classes at the student's slot follow.
CREATE TABLE "student_teachers" (
    "id" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "startHour" SMALLINT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_teachers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT student_teacher_slot_chk CHECK ("weekday" BETWEEN 0 AND 6 AND "startHour" BETWEEN 0 AND 23)
);
CREATE UNIQUE INDEX "student_teachers_studentUserId_key" ON "student_teachers"("studentUserId");
CREATE INDEX "student_teachers_teacherId_weekday_startHour_idx" ON "student_teachers"("teacherId", "weekday", "startHour");
ALTER TABLE "student_teachers" ADD CONSTRAINT "student_teachers_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_teachers" ADD CONSTRAINT "student_teachers_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "tutor_classes" (
    "id" UUID NOT NULL,
    "linkId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "classStatus" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "price" INTEGER NOT NULL,
    "platformShare" INTEGER NOT NULL,
    "teacherShare" INTEGER NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'DUE',
    "paidAt" TIMESTAMP(3),
    "paidVia" TEXT,
    "markedById" UUID,
    "proofUrl" TEXT,
    "proofRef" TEXT,
    "proofSubmittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tutor_classes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT tutor_class_status_chk CHECK ("classStatus" IN ('SCHEDULED', 'CANCELLED', 'MISSED'))
);
CREATE UNIQUE INDEX "tutor_classes_linkId_startsAt_key" ON "tutor_classes"("linkId", "startsAt");
CREATE INDEX "tutor_classes_teacherId_status_idx" ON "tutor_classes"("teacherId", "status");
CREATE INDEX "tutor_classes_studentUserId_startsAt_idx" ON "tutor_classes"("studentUserId", "startsAt");
ALTER TABLE "tutor_classes" ADD CONSTRAINT "tutor_classes_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "student_teachers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_teachers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY st_read ON "student_teachers" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY st_write ON "student_teachers" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "student_teachers" TO batchwise_runtime;

ALTER TABLE "tutor_classes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tc_read ON "tutor_classes" FOR SELECT USING (app_platform() OR "studentUserId" = app_user_id() OR "teacherUserId" = app_user_id());
CREATE POLICY tc_write ON "tutor_classes" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "tutor_classes" TO batchwise_runtime;
