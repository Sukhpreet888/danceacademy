-- QR payments: teachers' own QR for class fees; payment screenshots for subscriptions and class fees.
ALTER TABLE "teacher_profiles" ADD COLUMN "paymentQrUrl" TEXT, ADD COLUMN "paymentUpi" TEXT;
ALTER TABLE "teacher_subscriptions" ADD COLUMN "proofUrl" TEXT, ADD COLUMN "proofRef" TEXT, ADD COLUMN "proofSubmittedAt" TIMESTAMP(3), ADD COLUMN "reviewNote" TEXT;
ALTER TABLE "post_enrollments" ADD COLUMN "paidVia" TEXT, ADD COLUMN "proofUrl" TEXT, ADD COLUMN "proofRef" TEXT, ADD COLUMN "proofSubmittedAt" TIMESTAMP(3);
CREATE INDEX "teacher_subscriptions_proofSubmittedAt_idx" ON "teacher_subscriptions"("proofSubmittedAt") WHERE "proofSubmittedAt" IS NOT NULL AND "status" = 'DUE';
