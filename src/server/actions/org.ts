"use server";
import { run } from "../web/action";
import { actionOrgCtx } from "../web/session";
import * as cat from "../services/catalogue";
import * as sch from "../services/schedule";
import * as stu from "../services/students";
import * as fees from "../services/fees";
import * as staff from "../services/staff";
import * as demos from "../services/demos";
import { markAttendance } from "../services/attendance";
import { upsertTemplate, resetTemplate, announcementSchema } from "../services/orgs";
import { assertPerm, assertWrite } from "../context";
import { audit } from "../audit";
import { notify, batchAudience } from "../notify/enqueue";
import type { StudentStatus } from "@prisma/client";

type In = Record<string, unknown>;

// Services & batches
export async function upsertServiceAction(slug: string, id: string | null, input: In) {
  return run(async () => { const ctx = await actionOrgCtx(slug); const s = await cat.upsertService(ctx, id, input); return { id: s.id }; }, id ? "Service updated" : "Service created");
}
export async function archiveServiceAction(slug: string, id: string) {
  return run(async () => cat.archiveService(await actionOrgCtx(slug), id), "Service archived");
}
export async function upsertBatchAction(slug: string, id: string | null, input: In) {
  return run(async () => { const ctx = await actionOrgCtx(slug); const b = await cat.upsertBatch(ctx, id, input); return { id: b.id }; }, id ? "Batch updated" : "Batch created");
}
export async function setBatchStatusAction(slug: string, id: string, status: "UPCOMING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "ARCHIVED") {
  return run(async () => cat.setBatchStatus(await actionOrgCtx(slug), id, status), "Batch status updated");
}
export async function assignStaffAction(slug: string, batchId: string, input: { memberId: string; isPrimary?: boolean }) {
  return run(async () => cat.assignStaffToBatch(await actionOrgCtx(slug), batchId, input.memberId, !!input.isPrimary), "Staff assigned");
}
export async function removeStaffAction(slug: string, batchId: string, memberId: string) {
  return run(async () => cat.removeStaffFromBatch(await actionOrgCtx(slug), batchId, memberId), "Staff removed from batch");
}
export async function addScheduleAction(slug: string, batchId: string, input: In) {
  return run(async () => { const r = await sch.addSchedule(await actionOrgCtx(slug), batchId, input); return { created: r.created }; }, "Recurring schedule added");
}
export async function updateScheduleAction(slug: string, scheduleId: string, input: In) {
  return run(async () => { await sch.updateSchedule(await actionOrgCtx(slug), scheduleId, input); }, "Schedule updated — future classes regenerated");
}
export async function deactivateScheduleAction(slug: string, scheduleId: string) {
  return run(async () => sch.deactivateSchedule(await actionOrgCtx(slug), scheduleId), "Recurring schedule stopped");
}
export async function upsertFeePlanAction(slug: string, id: string | null, input: In) {
  return run(async () => { await cat.upsertFeePlan(await actionOrgCtx(slug), id, input); }, "Fee plan saved");
}

// Sessions & calendar
export async function cancelSessionAction(slug: string, sessionId: string, input: In) {
  return run(async () => { const r = await sch.cancelSession(await actionOrgCtx(slug), sessionId, input); return { notified: r.notified, students: r.students }; }, "Class cancelled — students notified");
}
export async function rescheduleSessionAction(slug: string, sessionId: string, input: In) {
  return run(async () => { const r = await sch.rescheduleSession(await actionOrgCtx(slug), sessionId, input); return { id: r.session.id }; }, "Class rescheduled — students notified");
}
export async function completeSessionAction(slug: string, sessionId: string) {
  return run(async () => sch.completeSession(await actionOrgCtx(slug), sessionId), "Marked as completed");
}
export async function createEventAction(slug: string, input: In) {
  return run(async () => { const r = await sch.createCalendarEvent(await actionOrgCtx(slug), input); return { affected: r.affectedClasses, cancelled: r.cancelled }; }, "Added to calendar");
}
export async function deleteEventAction(slug: string, id: string) {
  return run(async () => sch.deleteCalendarEvent(await actionOrgCtx(slug), id), "Removed");
}
export async function markAttendanceAction(slug: string, sessionId: string, input: In) {
  return run(async () => markAttendance(await actionOrgCtx(slug), sessionId, input), "Attendance saved");
}

// Students & enrolments
export async function createStudentAction(slug: string, input: In) {
  return run(async () => { const s = await stu.createStudent(await actionOrgCtx(slug), input); return { id: s.id }; }, "Student registered");
}
export async function updateStudentAction(slug: string, id: string, input: In) {
  return run(async () => { await stu.updateStudent(await actionOrgCtx(slug), id, input); }, "Student updated");
}
export async function setStudentStatusAction(slug: string, id: string, status: StudentStatus) {
  return run(async () => stu.setStudentStatus(await actionOrgCtx(slug), id, status), "Status updated");
}
export async function deleteStudentAction(slug: string, id: string) {
  return run(async () => stu.deleteStudent(await actionOrgCtx(slug), id), "Student archived");
}
export async function enrolStudentAction(slug: string, input: In) {
  return run(async () => {
    const r = await stu.enrolStudent(await actionOrgCtx(slug), input);
    // Credentials are returned once so staff can hand them over; the password is never stored in plain text.
    return { id: r.enrolment.id, credentials: r.credentials };
  }, "Student enrolled — invoices generated");
}
export async function setEnrolmentStatusAction(slug: string, id: string, status: "ACTIVE" | "ON_HOLD" | "COMPLETED" | "DROPPED" | "CANCELLED") {
  return run(async () => stu.setEnrolmentStatus(await actionOrgCtx(slug), id, status), "Enrolment updated");
}
export async function createStudentLoginAction(slug: string, studentId: string, input: Record<string, unknown>) {
  return run(async () => stu.createStudentLogin(await actionOrgCtx(slug), studentId, input), "Portal login created");
}
export async function setStudentPasswordAction(slug: string, studentId: string, input: Record<string, unknown>) {
  return run(async () => stu.setStudentPassword(await actionOrgCtx(slug), studentId, input), "Password updated");
}
export async function updateStudentLoginAction(slug: string, studentId: string, input: Record<string, unknown>) {
  return run(async () => stu.updateStudentLogin(await actionOrgCtx(slug), studentId, input), "Login details saved");
}
export async function viewStudentPasswordAction(slug: string, studentId: string) {
  return run(async () => stu.viewStudentPassword(await actionOrgCtx(slug), studentId));
}
/** Edit student details and, in the same save, their portal login. */
export async function updateStudentWithLoginAction(slug: string, studentId: string, input: Record<string, unknown>) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    stu.studentLoginSchema.parse(input);
    // Login first: it's the part most likely to be refused (email in use, shared login).
    const r = input.loginEmail || input.newPassword ? await stu.updateStudentLogin(ctx, studentId, input) : { creds: null };
    await stu.updateStudent(ctx, studentId, input);
    return { creds: r.creds };
  }, "Student updated");
}
export async function inviteStudentPortalAction(slug: string, studentId: string) {
  return run(async () => stu.inviteStudentToPortal(await actionOrgCtx(slug), studentId), "Portal invitation sent");
}

// Fees
export async function recordPaymentAction(slug: string, input: In) {
  return run(async () => { const r = await fees.recordPayment(await actionOrgCtx(slug), input); return { paymentId: r.payment.id, receipt: r.payment.receiptNumber, outstanding: r.summary.outstanding }; }, "Payment recorded");
}
export async function refundPaymentAction(slug: string, paymentId: string, input: In) {
  return run(async () => { await fees.refundPayment(await actionOrgCtx(slug), paymentId, input); }, "Refund recorded");
}
export async function voidPaymentAction(slug: string, paymentId: string, input: { reason: string }) {
  return run(async () => fees.voidPayment(await actionOrgCtx(slug), paymentId, input.reason), "Payment voided");
}
export async function addAdjustmentAction(slug: string, input: In) {
  return run(async () => fees.addInvoiceAdjustment(await actionOrgCtx(slug), input), "Invoice adjusted");
}

// Staff & roles
export async function inviteStaffAction(slug: string, input: In) {
  return run(async () => { const r = await staff.inviteStaff(await actionOrgCtx(slug), input); return { link: r.link }; }, "Invitation sent");
}
export async function revokeInviteAction(slug: string, id: string) {
  return run(async () => staff.revokeInvitation(await actionOrgCtx(slug), id), "Invitation revoked");
}
export async function updateMemberAction(slug: string, memberId: string, input: In) {
  return run(async () => staff.updateMember(await actionOrgCtx(slug), memberId, input), "Staff member updated");
}
export async function setMemberActiveAction(slug: string, memberId: string, active: boolean) {
  return run(async () => staff.setMemberActive(await actionOrgCtx(slug), memberId, active), active ? "Reactivated" : "Deactivated");
}
export async function upsertRoleAction(slug: string, id: string | null, input: In) {
  return run(async () => { await staff.upsertRole(await actionOrgCtx(slug), id, input); }, "Role saved");
}

// Demos
export async function confirmDemoAction(slug: string, id: string) {
  return run(async () => demos.confirmDemo(await actionOrgCtx(slug), id), "Demo confirmed — student notified");
}
export async function rescheduleDemoAction(slug: string, id: string, input: In) {
  return run(async () => demos.rescheduleDemo(await actionOrgCtx(slug), id, input), "Demo rescheduled");
}
export async function demoOutcomeAction(slug: string, id: string, outcome: "COMPLETED" | "NO_SHOW" | "CANCELLED", input?: { reason?: string }) {
  return run(async () => demos.setDemoOutcome(await actionOrgCtx(slug), id, outcome, input?.reason), "Demo updated");
}
export async function convertDemoAction(slug: string, id: string, input: In) {
  return run(async () => { const r = await demos.convertDemo(await actionOrgCtx(slug), id, input); return { studentId: r.studentId }; }, "Converted to enrolment");
}
export async function staffBookDemoAction(slug: string, input: In) {
  return run(async () => { await demos.createStaffDemoBooking(await actionOrgCtx(slug), input); }, "Demo booked");
}
export async function demoSlotsAction(slug: string, batchId: string) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    return ctx.db((tx) => demos.demoSlotsTx(tx, ctx.org, batchId));
  });
}

// Settings & communication
export async function updateOrgProfileAction(slug: string, input: In) {
  return run(async () => { await cat.updateOrgProfile(await actionOrgCtx(slug), input); }, "Profile saved");
}
export async function updateOrgSettingsAction(slug: string, input: In) {
  return run(async () => { await cat.updateOrgSettings(await actionOrgCtx(slug), input); }, "Settings saved");
}
export async function upsertOrgTemplateAction(slug: string, input: In) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    assertPerm(ctx, "notifications.templates");
    assertWrite(ctx);
    await ctx.db((tx) => upsertTemplate(tx, ctx.actor, ctx.org.id, input));
  }, "Template saved");
}
export async function resetOrgTemplateAction(slug: string, key: string, channel: string) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    assertPerm(ctx, "notifications.templates");
    assertWrite(ctx);
    await ctx.db((tx) => resetTemplate(tx, ctx.actor, ctx.org.id, key, channel));
  }, "Template reset to default");
}

/** Broadcast an announcement to students of a batch, a service or the whole organisation. */
export async function sendAnnouncementAction(slug: string, input: In) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    assertPerm(ctx, "notifications.send");
    assertWrite(ctx);
    const i = announcementSchema.pick({ title: true, body: true }).parse(input);
    const target = String(input.target ?? "all");
    const essential = !!input.essential;
    return ctx.db(async (tx) => {
      const batchIds = target.startsWith("batch:") ? [target.slice(6)]
        : target.startsWith("service:") ? (await tx.batch.findMany({ where: { serviceId: target.slice(8), status: { in: ["ACTIVE", "UPCOMING"] } }, select: { id: true } })).map((b) => b.id)
        : (await tx.batch.findMany({ where: { status: { in: ["ACTIVE", "UPCOMING"] }, deletedAt: null }, select: { id: true } })).map((b) => b.id);
      const s = await tx.organisationSettings.findUnique({ where: { organisationId: ctx.org.id } });
      const recipients = (await Promise.all(batchIds.map((b) => batchAudience(tx, b, { guardians: s?.notifyGuardians ?? true })))).flat();
      const a = await tx.announcement.create({ data: { organisationId: ctx.org.id, title: i.title, body: i.body, audience: "STUDENTS", createdById: ctx.actor.userId } });
      const n = await notify(tx, { orgId: ctx.org.id, templateKey: "announcement", category: essential ? "ESSENTIAL" : "MARKETING", dedupeKey: `announcement:${a.id}`, vars: { title: i.title, body: i.body, org: ctx.org.name }, recipients, related: { type: "announcement", id: a.id } });
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "announcement.send", entityType: "announcement", entityId: a.id, summary: `Sent "${i.title}" to ${new Set(recipients.map((r) => r.studentId)).size} students (${n} messages)` });
      return { messages: n };
    });
  }, "Announcement queued");
}

export async function retryNotificationAction(slug: string, id: string) {
  return run(async () => {
    const ctx = await actionOrgCtx(slug);
    assertPerm(ctx, "notifications.send");
    assertWrite(ctx);
    await ctx.db((tx) => tx.notification.updateMany({ where: { id, status: "FAILED" }, data: { status: "QUEUED", nextAttemptAt: new Date(), attempts: 0 } }));
  }, "Queued for retry");
}
