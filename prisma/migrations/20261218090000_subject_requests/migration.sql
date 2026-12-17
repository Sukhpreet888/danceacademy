-- Each student_preferences row is now one subject request: a student can have several (one per subject),
-- each with its own ₹99 demo payment (UPI screenshot, approved by the Super Admin), 3 demos and chosen teacher.
DROP INDEX "student_preferences_userId_key";
CREATE UNIQUE INDEX "student_preferences_userId_subject_key" ON "student_preferences"("userId", "subject");
ALTER TABLE "student_preferences"
  ADD COLUMN "feeAmount" INTEGER NOT NULL DEFAULT 9900,
  ADD COLUMN "feeStatus" "ChargeStatus" NOT NULL DEFAULT 'DUE',
  ADD COLUMN "feeProofUrl" TEXT,
  ADD COLUMN "feeProofRef" TEXT,
  ADD COLUMN "feeProofSubmittedAt" TIMESTAMP(3),
  ADD COLUMN "feePaidAt" TIMESTAMP(3),
  ADD COLUMN "feeReviewNote" TEXT,
  ADD COLUMN "feeReviewedById" UUID;
-- Requests made before the ₹99 fee that already have demos booked keep them free.
UPDATE "student_preferences" p SET "feeStatus" = 'WAIVED'
  WHERE EXISTS (SELECT 1 FROM "demo_bookings" d WHERE d."studentUserId" = p."userId" AND d."subject" = p."subject");

-- One chosen teacher per student per subject (was one per student).
DROP INDEX "student_teachers_studentUserId_key";
CREATE UNIQUE INDEX "student_teachers_studentUserId_subject_key" ON "student_teachers"("studentUserId", "subject");
