-- Teacher profile: boards taught, batch size, and weekly 1-hour availability slots (Indian time).
ALTER TABLE "teacher_profiles" ADD COLUMN "boards" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "teacher_profiles" ADD COLUMN "batchSize" INTEGER;
ALTER TABLE "teacher_profiles" ADD CONSTRAINT teacher_batch_size_chk CHECK ("batchSize" IS NULL OR ("batchSize" BETWEEN 1 AND 100));

CREATE TABLE "teacher_slots" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "teacherUserId" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "startHour" SMALLINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "teacher_slots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT teacher_slot_range_chk CHECK ("weekday" BETWEEN 0 AND 6 AND "startHour" BETWEEN 0 AND 23)
);
CREATE UNIQUE INDEX "teacher_slots_teacherId_weekday_startHour_key" ON "teacher_slots"("teacherId", "weekday", "startHour");
CREATE INDEX "teacher_slots_weekday_startHour_idx" ON "teacher_slots"("weekday", "startHour");
ALTER TABLE "teacher_slots" ADD CONSTRAINT "teacher_slots_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teacher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Availability is public (like teacher profiles); only server code (platform scope) writes it.
ALTER TABLE "teacher_slots" ENABLE ROW LEVEL SECURITY;
CREATE POLICY ts_read ON "teacher_slots" FOR SELECT USING (true);
CREATE POLICY ts_write ON "teacher_slots" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_slots" TO batchwise_runtime;
