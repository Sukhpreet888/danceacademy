-- Remove the organisation (academy) system entirely; the product is the teacher marketplace.
-- Adds monthly/yearly teacher plans and the affiliate programme.

-- Policies that reference columns/functions being removed
DROP POLICY IF EXISTS tenant_isolation ON "notifications";
DROP POLICY IF EXISTS audit_read ON "audit_logs";
DROP POLICY IF EXISTS audit_insert ON "audit_logs";

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "AffiliateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');

-- DropForeignKey
ALTER TABLE "attendance" DROP CONSTRAINT "attendance_enrolmentId_fkey";

-- DropForeignKey
ALTER TABLE "attendance" DROP CONSTRAINT "attendance_sessionId_fkey";

-- DropForeignKey
ALTER TABLE "attendance" DROP CONSTRAINT "attendance_studentId_fkey";

-- DropForeignKey
ALTER TABLE "batch_staff" DROP CONSTRAINT "batch_staff_batchId_fkey";

-- DropForeignKey
ALTER TABLE "batch_staff" DROP CONSTRAINT "batch_staff_memberId_fkey";

-- DropForeignKey
ALTER TABLE "batches" DROP CONSTRAINT "batches_feePlanId_fkey";

-- DropForeignKey
ALTER TABLE "batches" DROP CONSTRAINT "batches_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "batches" DROP CONSTRAINT "batches_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "calendar_events" DROP CONSTRAINT "calendar_events_memberId_fkey";

-- DropForeignKey
ALTER TABLE "calendar_events" DROP CONSTRAINT "calendar_events_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "class_schedules" DROP CONSTRAINT "class_schedules_batchId_fkey";

-- DropForeignKey
ALTER TABLE "class_schedules" DROP CONSTRAINT "class_schedules_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "class_sessions" DROP CONSTRAINT "class_sessions_batchId_fkey";

-- DropForeignKey
ALTER TABLE "class_sessions" DROP CONSTRAINT "class_sessions_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "class_sessions" DROP CONSTRAINT "class_sessions_rescheduledFromId_fkey";

-- DropForeignKey
ALTER TABLE "class_sessions" DROP CONSTRAINT "class_sessions_scheduleId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_assignedStaffId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_batchId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_sessionId_fkey";

-- DropForeignKey
ALTER TABLE "demo_bookings" DROP CONSTRAINT "demo_bookings_studentId_fkey";

-- DropForeignKey
ALTER TABLE "enrolments" DROP CONSTRAINT "enrolments_batchId_fkey";

-- DropForeignKey
ALTER TABLE "enrolments" DROP CONSTRAINT "enrolments_feePlanId_fkey";

-- DropForeignKey
ALTER TABLE "enrolments" DROP CONSTRAINT "enrolments_studentId_fkey";

-- DropForeignKey
ALTER TABLE "fee_invoices" DROP CONSTRAINT "fee_invoices_enrolmentId_fkey";

-- DropForeignKey
ALTER TABLE "fee_invoices" DROP CONSTRAINT "fee_invoices_studentId_fkey";

-- DropForeignKey
ALTER TABLE "fee_plans" DROP CONSTRAINT "fee_plans_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_roleId_fkey";

-- DropForeignKey
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_studentId_fkey";

-- DropForeignKey
ALTER TABLE "invoice_items" DROP CONSTRAINT "invoice_items_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_studentId_fkey";

-- DropForeignKey
ALTER TABLE "organisation_members" DROP CONSTRAINT "organisation_members_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "organisation_members" DROP CONSTRAINT "organisation_members_roleId_fkey";

-- DropForeignKey
ALTER TABLE "organisation_members" DROP CONSTRAINT "organisation_members_userId_fkey";

-- DropForeignKey
ALTER TABLE "organisation_settings" DROP CONSTRAINT "organisation_settings_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "organisations" DROP CONSTRAINT "organisations_planId_fkey";

-- DropForeignKey
ALTER TABLE "payment_allocations" DROP CONSTRAINT "payment_allocations_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "payment_allocations" DROP CONSTRAINT "payment_allocations_paymentId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_enrolmentId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_refundOfId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_studentId_fkey";

-- DropForeignKey
ALTER TABLE "role_permissions" DROP CONSTRAINT "role_permissions_permissionKey_fkey";

-- DropForeignKey
ALTER TABLE "role_permissions" DROP CONSTRAINT "role_permissions_roleId_fkey";

-- DropForeignKey
ALTER TABLE "roles" DROP CONSTRAINT "roles_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "student_guardians" DROP CONSTRAINT "student_guardians_studentId_fkey";

-- DropForeignKey
ALTER TABLE "students" DROP CONSTRAINT "students_organisationId_fkey";

-- DropForeignKey
ALTER TABLE "students" DROP CONSTRAINT "students_userId_fkey";

-- DropIndex
DROP INDEX "audit_logs_organisationId_createdAt_idx";

-- DropIndex
DROP INDEX "notifications_organisationId_createdAt_idx";

-- DropIndex
DROP INDEX "notifications_studentId_channel_idx";

-- AlterTable
ALTER TABLE "audit_logs" DROP COLUMN "organisationId";

-- AlterTable
ALTER TABLE "auth_sessions" DROP COLUMN "supportMode",
DROP COLUMN "supportOrgId";

-- AlterTable
ALTER TABLE "notifications" DROP COLUMN "organisationId",
DROP COLUMN "recipientMemberId",
DROP COLUMN "studentId";

-- AlterTable
ALTER TABLE "teacher_profiles" ADD COLUMN     "affiliateId" UUID,
ADD COLUMN     "billingInterval" "BillingInterval" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "referredAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "teacher_subscriptions" ADD COLUMN     "interval" "BillingInterval" NOT NULL DEFAULT 'MONTHLY';

-- DropTable
DROP TABLE "announcements";

-- DropTable
DROP TABLE "attendance";

-- DropTable
DROP TABLE "batch_staff";

-- DropTable
DROP TABLE "batches";

-- DropTable
DROP TABLE "calendar_events";

-- DropTable
DROP TABLE "class_schedules";

-- DropTable
DROP TABLE "class_sessions";

-- DropTable
DROP TABLE "demo_bookings";

-- DropTable
DROP TABLE "enrolments";

-- DropTable
DROP TABLE "fee_invoices";

-- DropTable
DROP TABLE "fee_plans";

-- DropTable
DROP TABLE "invitations";

-- DropTable
DROP TABLE "invoice_items";

-- DropTable
DROP TABLE "notification_preferences";

-- DropTable
DROP TABLE "notification_templates";

-- DropTable
DROP TABLE "organisation_members";

-- DropTable
DROP TABLE "organisation_settings";

-- DropTable
DROP TABLE "organisations";

-- DropTable
DROP TABLE "payment_allocations";

-- DropTable
DROP TABLE "payments";

-- DropTable
DROP TABLE "permissions";

-- DropTable
DROP TABLE "plans";

-- DropTable
DROP TABLE "role_permissions";

-- DropTable
DROP TABLE "roles";

-- DropTable
DROP TABLE "services";

-- DropTable
DROP TABLE "student_guardians";

-- DropTable
DROP TABLE "students";

-- DropEnum
DROP TYPE "AnnouncementAudience";

-- DropEnum
DROP TYPE "AttendanceStatus";

-- DropEnum
DROP TYPE "BatchStatus";

-- DropEnum
DROP TYPE "CalendarEventType";

-- DropEnum
DROP TYPE "DeliveryMode";

-- DropEnum
DROP TYPE "DemoStatus";

-- DropEnum
DROP TYPE "EnrolmentStatus";

-- DropEnum
DROP TYPE "FeePlanType";

-- DropEnum
DROP TYPE "InvitationKind";

-- DropEnum
DROP TYPE "InvoiceItemKind";

-- DropEnum
DROP TYPE "InvoiceStatus";

-- DropEnum
DROP TYPE "MemberStatus";

-- DropEnum
DROP TYPE "OrgStatus";

-- DropEnum
DROP TYPE "PaymentMethod";

-- DropEnum
DROP TYPE "PaymentStatus";

-- DropEnum
DROP TYPE "PaymentType";

-- DropEnum
DROP TYPE "ServiceStatus";

-- DropEnum
DROP TYPE "SessionStatus";

-- DropEnum
DROP TYPE "StudentStatus";

-- DropEnum
DROP TYPE "SubscriptionStatus";

-- CreateTable
CREATE TABLE "affiliates" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" "AffiliateStatus" NOT NULL DEFAULT 'PENDING',
    "pitch" TEXT,
    "website" TEXT,
    "payoutDetails" TEXT,
    "reviewNote" TEXT,
    "reviewedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "affiliates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affiliate_commissions" (
    "id" UUID NOT NULL,
    "affiliateId" UUID NOT NULL,
    "affiliateUserId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "baseAmount" INTEGER NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "affiliate_commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affiliate_payouts" (
    "id" UUID NOT NULL,
    "affiliateId" UUID NOT NULL,
    "affiliateUserId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "affiliate_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "affiliates_userId_key" ON "affiliates"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "affiliates_code_key" ON "affiliates"("code");

-- CreateIndex
CREATE INDEX "affiliates_status_idx" ON "affiliates"("status");

-- CreateIndex
CREATE UNIQUE INDEX "affiliate_commissions_subscriptionId_key" ON "affiliate_commissions"("subscriptionId");

-- CreateIndex
CREATE INDEX "affiliate_commissions_affiliateId_createdAt_idx" ON "affiliate_commissions"("affiliateId", "createdAt");

-- CreateIndex
CREATE INDEX "affiliate_payouts_affiliateId_idx" ON "affiliate_payouts"("affiliateId");

-- AddForeignKey
ALTER TABLE "teacher_profiles" ADD CONSTRAINT "teacher_profiles_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "affiliates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliates" ADD CONSTRAINT "affiliates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliate_commissions" ADD CONSTRAINT "affiliate_commissions_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "affiliates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliate_commissions" ADD CONSTRAINT "affiliate_commissions_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "teacher_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affiliate_payouts" ADD CONSTRAINT "affiliate_payouts_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "affiliates"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Notifications: personal inbox only
CREATE POLICY inbox ON "notifications"
  USING (app_platform() OR ("recipientUserId" IS NOT NULL AND "recipientUserId" = app_user_id()))
  WITH CHECK (app_platform() OR ("recipientUserId" IS NOT NULL AND "recipientUserId" = app_user_id()));

-- Audit logs: append-only, readable by the platform only
CREATE POLICY audit_read ON "audit_logs" FOR SELECT USING (app_platform());
CREATE POLICY audit_insert ON "audit_logs" FOR INSERT WITH CHECK (true);

DROP FUNCTION IF EXISTS app_org_id();
DROP FUNCTION IF EXISTS app_student_id();

-- Affiliates: users read their own records; every write goes through the platform (service layer).
ALTER TABLE "affiliates" ENABLE ROW LEVEL SECURITY;
CREATE POLICY af_read ON "affiliates" FOR SELECT USING (app_platform() OR "userId" = app_user_id());
CREATE POLICY af_write ON "affiliates" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
ALTER TABLE "affiliate_commissions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY afc_read ON "affiliate_commissions" FOR SELECT USING (app_platform() OR "affiliateUserId" = app_user_id());
CREATE POLICY afc_write ON "affiliate_commissions" FOR ALL USING (app_platform()) WITH CHECK (app_platform());
ALTER TABLE "affiliate_payouts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY afp_read ON "affiliate_payouts" FOR SELECT USING (app_platform() OR "affiliateUserId" = app_user_id());
CREATE POLICY afp_write ON "affiliate_payouts" FOR ALL USING (app_platform()) WITH CHECK (app_platform());

ALTER TABLE "affiliate_commissions" ADD CONSTRAINT affiliate_commission_amount_chk CHECK (amount >= 0 AND "baseAmount" >= 0 AND "rateBps" BETWEEN 0 AND 10000);
ALTER TABLE "affiliate_payouts" ADD CONSTRAINT affiliate_payout_amount_chk CHECK (amount > 0);

GRANT SELECT, INSERT, UPDATE, DELETE ON "affiliates", "affiliate_commissions", "affiliate_payouts" TO batchwise_runtime;
