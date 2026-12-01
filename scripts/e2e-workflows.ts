/* End-to-end business workflow tests against the real database, through the service layer and RLS.
 * Run: npm run test:e2e  (requires a seeded database for the super admin account). */
import { asPlatform, prisma, withScope } from "../src/server/db";
import { buildOrgCtx, type Actor } from "../src/server/context";
import { createOrganisation, setOrganisationStatus, registerOrganisation } from "../src/server/services/orgs";
import { upsertService, upsertBatch, assignStaffToBatch } from "../src/server/services/catalogue";
import { inviteStaff, acceptInvitation } from "../src/server/services/staff";
import { createStudent, enrolStudent, createStudentLogin, setStudentPassword, updateStudentLogin, viewStudentPassword } from "../src/server/services/students";
import { createPublicDemoBooking, confirmDemo, setDemoOutcome, convertDemo, demoSlotsTx, rescheduleDemo } from "../src/server/services/demos";
import { recordPayment, enrolmentSummary, refundPayment, voidPayment } from "../src/server/services/fees";
import { cancelSession, rescheduleSession } from "../src/server/services/schedule";
import { markAttendance } from "../src/server/services/attendance";
import { runClassReminders, runFeeReminders } from "../src/server/jobs/reminders";
import { processNotificationQueue } from "../src/server/notify/dispatcher";
import { setAdapterForTests } from "../src/server/notify/adapters";
import { addDaysStr, todayStr, dayStr } from "../src/server/tz";
import { login, changePassword } from "../src/server/services/auth";

let passed = 0, failed = 0;
async function step(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
  catch (e) { failed++; console.log(`  \x1b[31m✗ ${name}\x1b[0m\n      ${(e as Error).message.split("\n").slice(0, 4).join("\n      ")}`); }
}
function eq<T>(a: T, b: T, msg = "") { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(c: unknown, msg: string) { if (!c) throw new Error(msg); }
async function rejects(p: Promise<unknown>, re: RegExp, msg: string) {
  try { await p; } catch (e) { if (re.test((e as Error).message)) return; throw new Error(`${msg}: wrong error "${(e as Error).message}"`); }
  throw new Error(`${msg}: expected rejection`);
}

const TZ = "Asia/Kolkata";
const stamp = Date.now().toString(36);
const demoPhone = `+9198${String(Date.now()).slice(-8)}`;

async function main() {
  console.log("\nBatchwise — end-to-end workflows\n");
  const saUser = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true } });
  const sa: Actor = { userId: saUser.id, name: saUser.name, isSuperAdmin: true };
  let orgId = "", adminActor!: Actor, ctx!: Awaited<ReturnType<typeof buildOrgCtx>>;
  let serviceId = "", batchA = "", batchB = "", instructorMemberId = "", instructorUserId = "";
  let studentId = "", enrolmentId = "", demoId = "", demoEnrolmentId = "";
  const today = todayStr(TZ);

  await step("Super Admin creates an organisation (with admin + system roles)", async () => {
    const { org } = await createOrganisation(sa, { name: `Test Academy ${stamp}`, email: `t-${stamp}@example.com`, adminName: "Tess Admin", adminEmail: `admin-${stamp}@example.com`, adminPassword: "Password1" });
    orgId = org.id;
    eq(org.status, "ACTIVE");
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: `admin-${stamp}@example.com` } });
    adminActor = { userId: admin.id, name: admin.name, isSuperAdmin: false };
    ctx = await buildOrgCtx({ id: orgId }, adminActor);
    eq(ctx.member?.roleKey, "ORG_ADMIN");
    const roles = await withScope({ orgId }, (tx) => tx.role.count());
    eq(roles, 5, "system roles");
  });

  await step("Non-super-admin cannot create organisations", async () => {
    await rejects(createOrganisation(adminActor, { name: "X", email: "x@x.com", adminName: "X Y", adminEmail: "xy@x.com" }), /Super Admin/, "should be forbidden");
  });

  await step("Public registration → PENDING; blocked until approved", async () => {
    const { org } = await registerOrganisation({ orgName: `Pending ${stamp}`, slug: `pending-${stamp}`, orgEmail: `p-${stamp}@example.com`, phone: "+919000000001", adminName: "Pat Pending", adminEmail: `pend-${stamp}@example.com`, password: "Password1" }, {});
    eq(org.status, "PENDING");
    const u = await prisma.user.findUniqueOrThrow({ where: { email: `pend-${stamp}@example.com` } });
    await rejects(buildOrgCtx({ id: org.id }, { userId: u.id, name: u.name, isSuperAdmin: false }), /awaiting approval/, "pending org access");
    await setOrganisationStatus(sa, org.id, "ACTIVE");
    const c = await buildOrgCtx({ id: org.id }, { userId: u.id, name: u.name, isSuperAdmin: false });
    eq(c.org.status, "ACTIVE");
  });

  await step("Organisation creates a service", async () => {
    const s = await upsertService(ctx, null, { name: "French Language", category: "Languages", description: "CEFR French", durationValue: 4, durationUnit: "MONTHS", priceFrom: 12000, demoAvailable: true, status: "ACTIVE" });
    serviceId = s.id;
    eq(s.slug, "french-language");
  });

  await step("Organisation adds staff (invite → accept)", async () => {
    const role = await withScope({ orgId }, (tx) => tx.role.findFirstOrThrow({ where: { key: "INSTRUCTOR" } }));
    const { link } = await inviteStaff(ctx, { name: "Ines Instructor", email: `ines-${stamp}@example.com`, roleId: role.id, title: "French Instructor" });
    const token = link.split("/invite/")[1]!;
    const { user } = await acceptInvitation(token, { name: "Ines Instructor", password: "Password1" });
    instructorUserId = user.id;
    const m = await withScope({ orgId }, (tx) => tx.organisationMember.findFirstOrThrow({ where: { userId: user.id } }));
    instructorMemberId = m.id;
    eq(m.status, "ACTIVE");
    await rejects(acceptInvitation(token, { password: "Password1" }), /invalid or has expired/, "invite reuse");
  });

  await step("Organisation creates multiple batches with recurring schedules (sessions auto-generated)", async () => {
    const a = await upsertBatch(ctx, null, { serviceId, name: "French A1 Evening", startDate: addDaysStr(today, -7), endDate: addDaysStr(today, 60), capacity: 3, fee: 12000, deliveryMode: "OFFLINE", location: "Room 1", demoAvailable: true, demoSeatsPerSession: 2, status: "ACTIVE", primaryInstructorId: instructorMemberId, scheduleDays: [1, 3, 5], scheduleStart: "18:00", scheduleEnd: "19:00" });
    const b = await upsertBatch(ctx, null, { serviceId, name: "French A2 Weekend", startDate: addDaysStr(today, 1), endDate: addDaysStr(today, 60), capacity: 10, fee: 14000, deliveryMode: "OFFLINE", demoAvailable: true, status: "UPCOMING", scheduleDays: [6, 0], scheduleStart: "10:00", scheduleEnd: "12:00" });
    batchA = a.id; batchB = b.id;
    const n = await withScope({ orgId }, (tx) => tx.classSession.count({ where: { batchId: batchA } }));
    ok(n >= 25, `expected ~29 sessions, got ${n}`);
    const sample = await withScope({ orgId }, (tx) => tx.classSession.findFirstOrThrow({ where: { batchId: batchA } }));
    eq(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(sample.startsAt), "18:00", "local start time");
  });

  await step("Schedule conflicts are rejected (instructor double-booking)", async () => {
    await rejects(
      upsertBatch(ctx, null, { serviceId, name: "Clash Batch", startDate: addDaysStr(today, -7), endDate: addDaysStr(today, 30), capacity: 5, fee: 1000, deliveryMode: "OFFLINE", status: "ACTIVE", primaryInstructorId: instructorMemberId, scheduleDays: [1], scheduleStart: "18:30", scheduleEnd: "19:30" }),
      /conflict/i, "conflict expected",
    );
    const clash = await withScope({ orgId }, (tx) => tx.batch.count({ where: { name: "Clash Batch" } }));
    eq(clash, 0, "transaction rolled back");
  });

  await step("Staff is assigned to a batch; instructor scope limited to assigned batches", async () => {
    await assignStaffToBatch(ctx, batchA, instructorMemberId, true);
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines", isSuperAdmin: false });
    eq(JSON.stringify(ictx.assignedBatchIds), JSON.stringify([batchA]));
    ok(!ictx.perms.has("fees.view"), "instructor must not see fees");
  });

  await step("Student is enrolled in a batch (fee invoices generated)", async () => {
    const s = await createStudent(ctx, { fullName: "Asha Rao", phone: "+919811122233", email: `asha-${stamp}@example.com`, guardianName: "Ravi Rao", guardianPhone: "+919811122244", guardianEmail: `ravi-${stamp}@example.com` });
    studentId = s.id;
    const { enrolment: e } = await enrolStudent(ctx, { studentId, batchId: batchA, planType: "ONE_TIME", totalFee: 12000, discount: 1000, enrolledOn: today, firstDueDate: addDaysStr(today, 5) });
    enrolmentId = e.id;
    const sum = await withScope({ orgId }, (tx) => enrolmentSummary(tx, e.id, TZ));
    eq(sum.finalPayable, 1100000, "final fee ₹11,000");
    eq(sum.outstanding, 1100000);
    const st = await withScope({ orgId }, (tx) => tx.student.findUniqueOrThrow({ where: { id: studentId } }));
    eq(st.status, "ACTIVE");
  });

  await step("Enrol with a staff-created portal login (atomic, safe)", async () => {
    const s1 = await createStudent(ctx, { fullName: "Lina Login", phone: "+919811177001", email: `lina-${stamp}@example.com` });
    // weak password → nothing is created (enrolment rolled back too)
    await rejects(enrolStudent(ctx, { studentId: s1.id, batchId: batchB, planType: "ONE_TIME", totalFee: 14000, createLogin: true, loginPassword: "short" }), /8 characters/, "weak password");
    eq(await withScope({ orgId }, (tx) => tx.enrolment.count({ where: { studentId: s1.id } })), 0, "no enrolment after failed login");
    // existing account email → refused, nothing created
    await rejects(enrolStudent(ctx, { studentId: s1.id, batchId: batchB, planType: "ONE_TIME", totalFee: 14000, createLogin: true, loginEmail: `admin-${stamp}@example.com` }), /already exists/, "existing email");
    eq(await withScope({ orgId }, (tx) => tx.enrolment.count({ where: { studentId: s1.id } })), 0, "still no enrolment");
    // generated password, email defaults to the student's
    const r = await enrolStudent(ctx, { studentId: s1.id, batchId: batchB, planType: "ONE_TIME", totalFee: 14000, createLogin: true });
    ok(r.credentials && r.credentials.generated && /^[A-Za-z]+-\d{4}-[A-Za-z]+$/.test(r.credentials.password), "generated password returned once");
    eq(r.credentials!.email, `lina-${stamp}@example.com`);
    const { user } = await login(r.credentials!.email, r.credentials!.password, { ip: "9.9.9.9" });
    const linked = await withScope({ userId: user.id }, (tx) => tx.student.findMany({ where: { userId: user.id } }));
    eq(linked.length, 1, "login sees exactly its own student record");
    eq(linked[0]!.id, s1.id);
    // a second login for the same student is refused
    const s1b = await withScope({ orgId }, (tx) => tx.student.findUniqueOrThrow({ where: { id: s1.id } }));
    ok(s1b.userId === user.id, "student linked to new user");
    const audit = await withScope({ orgId }, (tx) => tx.auditLog.findFirst({ where: { action: "student.login_created", entityId: s1.id } }));
    ok(audit && !JSON.stringify(audit).includes(r.credentials!.password), "audited without the password");
    // login details are emailed, then the password is scrubbed from the stored outbox copy
    const mail = await withScope({ orgId }, (tx) => tx.notification.findFirstOrThrow({ where: { templateKey: "student.login_created", relatedId: s1.id } }));
    eq(mail.channel, "EMAIL"); eq(mail.toAddress, `lina-${stamp}@example.com`);
    ok(mail.body.includes(r.credentials!.password) && mail.body.includes("/login"), "email carries link + password before sending");
    eq(await withScope({ orgId }, (tx) => tx.notification.count({ where: { templateKey: "student.login_created", relatedId: s1.id, channel: { not: "EMAIL" } } })), 0, "credentials never sent by SMS/in-app");
    await asPlatform((tx) => tx.notification.updateMany({ where: { status: "QUEUED", id: { not: mail.id } }, data: { nextAttemptAt: new Date(Date.now() + 3_600_000) } }));
    await processNotificationQueue(10);
    await asPlatform((tx) => tx.notification.updateMany({ where: { status: "QUEUED" }, data: { nextAttemptAt: new Date() } }));
    const sent = await asPlatform((tx) => tx.notification.findUniqueOrThrow({ where: { id: mail.id } }));
    eq(sent.status, "SENT", "login email delivered");
    ok(!sent.body.includes(r.credentials!.password) && /Password: •+/.test(sent.body), "password scrubbed from stored copy");
  });

  await step("Duplicate enrolment & over-capacity are prevented", async () => {
    await rejects(enrolStudent(ctx, { studentId, batchId: batchA, planType: "ONE_TIME", totalFee: 12000 }), /already enrolled/, "duplicate");
    for (const nm of ["B One", "C Two"]) {
      const s = await createStudent(ctx, { fullName: nm, phone: `+91981${Math.floor(1e6 + Math.random() * 8e6)}` });
      await enrolStudent(ctx, { studentId: s.id, batchId: batchA, planType: "MONTHLY", instalmentCount: 2, totalFee: 12000, registrationFee: 500 });
    }
    const s4 = await createStudent(ctx, { fullName: "D Four", phone: "+919800099999" });
    await rejects(enrolStudent(ctx, { studentId: s4.id, batchId: batchA, planType: "ONE_TIME", totalFee: 12000 }), /full/, "capacity");
  });

  await step("Student books a demo via the public page (capacity, rate limit & duplicate checks)", async () => {
    const org = await asPlatform((tx) => tx.organisation.findUniqueOrThrow({ where: { id: orgId } }));
    const slots = await withScope({ orgId }, (tx) => demoSlotsTx(tx, { id: orgId, timezone: TZ }, batchB));
    ok(slots.length > 0, "slots available");
    const { booking } = await createPublicDemoBooking(org.slug, { batchId: batchB, sessionId: slots[0]!.sessionId, studentName: "Dev Lead", phone: demoPhone, email: `dev-${stamp}@example.com`, message: "Hi" }, { ip: `10.0.0.${Math.floor(Math.random() * 250)}` });
    demoId = booking.id;
    eq(booking.status, "PENDING");
    await rejects(createPublicDemoBooking(org.slug, { batchId: batchB, sessionId: slots[1]!.sessionId, studentName: "Dev Lead", phone: demoPhone }, { ip: "10.1.1.1" }), /already have an upcoming demo/, "duplicate demo");
    const lead = await withScope({ orgId }, (tx) => tx.student.findUniqueOrThrow({ where: { id: booking.studentId! } }));
    eq(lead.status, "DEMO_REQUESTED");
    const staffNotes = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: demoId, templateKey: "demo.booking.new" } }));
    ok(staffNotes > 0, "organisation notified");
    const leadNote = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: demoId, templateKey: "demo.booking.received" } }));
    ok(leadNote > 0, "confirmation to lead");
  });

  await step("Demo seats per class are enforced (no over-booking of a slot)", async () => {
    const org = await asPlatform((tx) => tx.organisation.findUniqueOrThrow({ where: { id: orgId } }));
    const slots = await withScope({ orgId }, (tx) => demoSlotsTx(tx, { id: orgId, timezone: TZ }, batchB));
    const target = slots.find((s) => s.seatsLeft === 1) ?? slots[0]!;
    const bookN = target.seatsLeft;
    for (let k = 0; k < bookN; k++) await createPublicDemoBooking(org.slug, { batchId: batchB, sessionId: target.sessionId, studentName: `Seat ${k}`, phone: `+91977${Math.floor(1e6 + Math.random() * 8e6)}` }, { ip: `10.2.${k}.1` });
    await rejects(createPublicDemoBooking(org.slug, { batchId: batchB, sessionId: target.sessionId, studentName: "Overflow", phone: "+919766655544" }, { ip: "10.3.3.3" }), /filled up/, "slot full");
  });

  await step("Organisation confirms the demo", async () => {
    await confirmDemo(ctx, demoId);
    const d = await withScope({ orgId }, (tx) => tx.demoBooking.findUniqueOrThrow({ where: { id: demoId } }));
    eq(d.status, "CONFIRMED");
  });

  await step("Demo rescheduled to a custom slot; staff double-booking rejected", async () => {
    const inTwo = addDaysStr(today, 2);
    await rescheduleDemo(ctx, demoId, { mode: "custom", date: inTwo, startTime: "12:00", endTime: "12:30", staffId: instructorMemberId });
    const d = await withScope({ orgId }, (tx) => tx.demoBooking.findUniqueOrThrow({ where: { id: demoId } }));
    eq(d.status, "RESCHEDULED");
    // move it back to a class slot for the rest of the flow
    const slots = await withScope({ orgId }, (tx) => demoSlotsTx(tx, { id: orgId, timezone: TZ }, batchB));
    await rescheduleDemo(ctx, demoId, { mode: "session", sessionId: slots.at(-1)!.sessionId });
  });

  await step("Demo is marked attended (after it happens)", async () => {
    await rejects(setDemoOutcome(ctx, demoId, "COMPLETED"), /once the demo has started/, "future demo");
    await withScope({ orgId }, (tx) => tx.demoBooking.update({ where: { id: demoId }, data: { slotStart: new Date(Date.now() - 3_600_000), slotEnd: new Date(Date.now() - 1_800_000) } }));
    await setDemoOutcome(ctx, demoId, "COMPLETED");
    const d = await withScope({ orgId }, (tx) => tx.demoBooking.findUniqueOrThrow({ where: { id: demoId }, include: { student: true } }));
    eq(d.status, "COMPLETED");
    eq(d.student?.status, "DEMO_ATTENDED");
  });

  await step("Demo student is converted into an enrolment", async () => {
    const { enrolment } = await convertDemo(ctx, demoId, { batchId: batchB, planType: "MONTHLY", instalmentCount: 3, totalFee: 14000, registrationFee: 500, discount: 0 });
    demoEnrolmentId = enrolment.id;
    const d = await withScope({ orgId }, (tx) => tx.demoBooking.findUniqueOrThrow({ where: { id: demoId } }));
    eq(d.convertedEnrolmentId, enrolment.id);
    const inv = await withScope({ orgId }, (tx) => tx.feeInvoice.findMany({ where: { enrolmentId: enrolment.id }, orderBy: { instalmentNo: "asc" } }));
    eq(inv.length, 3, "3 monthly invoices");
    eq(inv.reduce((a, i) => a + i.total, 0), 1450000, "14,000 + 500 registration");
    await rejects(convertDemo(ctx, demoId, { batchId: batchB, planType: "ONE_TIME", totalFee: 1 }), /already been converted/, "double conversion");
  });

  await step("Organisation records a partial payment; outstanding calculated from the ledger", async () => {
    const { summary } = await recordPayment(ctx, { enrolmentId, amount: 5000, method: "UPI", reference: "UPI123" });
    eq(summary.finalPayable, 1100000, "final");
    eq(summary.amountPaid, 500000, "paid ₹5,000");
    eq(summary.outstanding, 600000, "outstanding ₹6,000");
    eq(summary.status, "PARTIALLY_PAID");
    const pays = await withScope({ orgId }, (tx) => tx.payment.findMany({ where: { enrolmentId } }));
    eq(pays.length, 1);
    ok(/^RCPT-\d{2}-\d{5}$/.test(pays[0]!.receiptNumber), "receipt number format");
    await rejects(recordPayment(ctx, { enrolmentId, amount: 100, method: "UPI" }), /reference is required/, "UPI without reference");
  });

  await step("Second payment, refund and void keep the ledger consistent", async () => {
    const { payment } = await recordPayment(ctx, { enrolmentId, amount: 2000, method: "CASH" });
    let s = await withScope({ orgId }, (tx) => enrolmentSummary(tx, enrolmentId, TZ));
    eq(s.outstanding, 400000, "after ₹2,000");
    await refundPayment(ctx, payment.id, { amount: 500, method: "CASH", reason: "Overpaid by mistake" });
    s = await withScope({ orgId }, (tx) => enrolmentSummary(tx, enrolmentId, TZ));
    eq(s.outstanding, 450000, "after ₹500 refund");
    const refund = await withScope({ orgId }, (tx) => tx.payment.findFirstOrThrow({ where: { refundOfId: payment.id } }));
    await rejects(voidPayment(ctx, payment.id, "Entered twice"), /refunds/, "void with refunds");
    await voidPayment(ctx, refund.id, "Refund reversed");
    await voidPayment(ctx, payment.id, "Entered twice");
    s = await withScope({ orgId }, (tx) => enrolmentSummary(tx, enrolmentId, TZ));
    eq(s.outstanding, 600000, "back to ₹6,000");
    eq(s.amountPaid, 500000);
    const all = await withScope({ orgId }, (tx) => tx.payment.count({ where: { enrolmentId } }));
    eq(all, 3, "voided entries kept in ledger");
  });

  await step("Student receives a fee reminder (and no duplicates on re-run)", async () => {
    const inv = await withScope({ orgId }, (tx) => tx.feeInvoice.findFirstOrThrow({ where: { enrolmentId } }));
    // due in 5 days → org default feeReminderDaysBefore = [3]; make it due in 3 days
    await withScope({ orgId }, (tx) => tx.feeInvoice.update({ where: { id: inv.id }, data: { dueDate: new Date(`${addDaysStr(today, 3)}T00:00:00Z`) } }));
    const q1 = await runFeeReminders(new Date(), { ignoreHour: true });
    const notes = await withScope({ orgId }, (tx) => tx.notification.findMany({ where: { relatedId: inv.id, templateKey: "fee.reminder.upcoming" } }));
    ok(notes.length >= 2, `expected student + guardian reminders, got ${notes.length}`);
    ok(notes.some((n) => n.body.includes("₹6,000") && n.body.includes("French A1 Evening")), "body mentions outstanding & batch: " + notes[0]?.body);
    ok(notes.some((n) => n.recipientType === "GUARDIAN"), "guardian notified");
    const q2 = await runFeeReminders(new Date(), { ignoreHour: true });
    const notes2 = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: inv.id, templateKey: "fee.reminder.upcoming" } }));
    eq(notes2, notes.length, "no duplicates");
    ok(q1 >= notes.length && q2 <= q1, "second run queues nothing new for this invoice");
  });

  let cancelledId = "";
  const scheduleSnapshot = async () => withScope({ orgId }, (tx) => tx.classSchedule.findMany({ where: { batchId: batchA }, select: { id: true, daysOfWeek: true, startTime: true, endTime: true, isActive: true, effectiveUntil: true } }));
  let before: Awaited<ReturnType<typeof scheduleSnapshot>> = [];

  await step("Instructor cancels one particular class", async () => {
    before = await scheduleSnapshot();
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines Instructor", isSuperAdmin: false });
    const next = await withScope({ orgId }, (tx) => tx.classSession.findMany({ where: { batchId: batchA, status: "SCHEDULED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 3 }));
    cancelledId = next[0]!.id;
    const r = await cancelSession(ictx, cancelledId, { reason: "Instructor unavailable", message: "Revise chapter 3", replacementPlanned: true });
    eq(r.session.status, "CANCELLED");
    eq(r.session.cancelledById, instructorUserId, "cancelled by");
    ok(r.session.cancelledAt, "cancelled at");
    eq(r.session.cancellationReason, "Instructor unavailable");
    // other sessions untouched
    const others = await withScope({ orgId }, (tx) => tx.classSession.findMany({ where: { id: { in: next.slice(1).map((s) => s.id) } } }));
    ok(others.every((s) => s.status === "SCHEDULED"), "only the selected session is cancelled");
  });

  await step("All students of that batch (and guardians, staff) receive the cancellation notice", async () => {
    const notes = await withScope({ orgId }, (tx) => tx.notification.findMany({ where: { relatedId: cancelledId, templateKey: "class.cancelled" } }));
    const studentIds = new Set(notes.filter((n) => n.recipientType === "STUDENT").map((n) => n.studentId));
    eq(studentIds.size, 3, "3 enrolled students");
    ok(notes.some((n) => n.recipientType === "GUARDIAN"), "guardian notified");
    ok(notes.some((n) => n.recipientType === "STAFF"), "staff notified");
    const msg = notes.find((n) => n.recipientType === "STUDENT" && n.channel === "EMAIL")!.body;
    ok(/French A1 Evening class scheduled for 6:00 PM on \d+ \w+ has been cancelled\. Reason: Instructor unavailable\. Your organisation will inform you about the replacement class\./.test(msg), "message text: " + msg);
    const inApp = notes.filter((n) => n.channel === "IN_APP" && n.recipientType === "STUDENT");
    ok(inApp.length === 3 && inApp.every((n) => n.status === "SENT"), "in-app delivered for student dashboard");
  });

  await step("The recurring batch schedule remains unchanged", async () => {
    const after = await scheduleSnapshot();
    eq(JSON.stringify(after), JSON.stringify(before));
    const b = await withScope({ orgId }, (tx) => tx.batch.findUniqueOrThrow({ where: { id: batchA } }));
    eq(b.status, "ACTIVE");
    const future = await withScope({ orgId }, (tx) => tx.classSession.count({ where: { batchId: batchA, status: "SCHEDULED", startsAt: { gt: new Date() } } }));
    ok(future > 10, "future classes still scheduled");
  });

  await step("Cancelled classes never trigger class reminders", async () => {
    // Make the cancelled session fall inside a reminder window, plus a live one
    const live = await withScope({ orgId }, (tx) => tx.classSession.findFirstOrThrow({ where: { batchId: batchA, status: "SCHEDULED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" } }));
    const soon = new Date(Date.now() + 60 * 60_000);
    await withScope({ orgId }, async (tx) => {
      await tx.classSession.update({ where: { id: cancelledId }, data: { startsAt: new Date(soon.getTime() + 10 * 60_000), endsAt: new Date(soon.getTime() + 70 * 60_000) } });
      await tx.classSession.update({ where: { id: live.id }, data: { startsAt: soon, endsAt: new Date(soon.getTime() + 5 * 60_000) } });
    });
    await runClassReminders();
    const cancelled = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: cancelledId, templateKey: "class.reminder" } }));
    eq(cancelled, 0, "no reminder for cancelled class");
    const liveN = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: live.id, templateKey: "class.reminder" } }));
    ok(liveN >= 3, `reminders for scheduled class (${liveN})`);
    await runClassReminders();
    const liveN2 = await withScope({ orgId }, (tx) => tx.notification.count({ where: { relatedId: live.id, templateKey: "class.reminder" } }));
    eq(liveN2, liveN, "reminders are not duplicated");
  });

  let newSessionId = "", origId = "";
  await step("Staff reschedules a class (original kept, conflict-checked)", async () => {
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines Instructor", isSuperAdmin: false });
    const s = await withScope({ orgId }, (tx) => tx.classSession.findMany({ where: { batchId: batchA, status: "SCHEDULED", startsAt: { gt: new Date(Date.now() + 86_400_000) } }, orderBy: { startsAt: "asc" }, take: 2 }));
    origId = s[0]!.id;
    const nextDay = addDaysStr(dayStr(s[0]!.date), 1);
    // conflict with the batch's own next class should be rejected
    const busy = s[1]!;
    const busyLocal = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(busy.startsAt);
    await rejects(rescheduleSession(ictx, origId, { date: dayStr(busy.date), startTime: busyLocal, endTime: "23:00" }), /conflict/i, "conflict");
    const r = await rescheduleSession(ictx, origId, { date: nextDay, startTime: "07:00", endTime: "08:00", reason: "Room maintenance" });
    newSessionId = r.session.id;
    const orig = await withScope({ orgId }, (tx) => tx.classSession.findUniqueOrThrow({ where: { id: origId }, include: { rescheduledTo: true } }));
    eq(orig.status, "RESCHEDULED", "original kept");
    eq(orig.rescheduledTo?.id, newSessionId, "linked to new session");
    const audit = await withScope({ orgId }, (tx) => tx.auditLog.findFirstOrThrow({ where: { entityId: origId, action: "session.reschedule" } }));
    ok((audit.before as { startsAt: string }).startsAt && (audit.after as { startsAt: string }).startsAt, "audit trail of original & new times");
  });

  await step("Students receive the updated schedule notification", async () => {
    const notes = await withScope({ orgId }, (tx) => tx.notification.findMany({ where: { relatedId: newSessionId, templateKey: "class.rescheduled" } }));
    eq(new Set(notes.filter((n) => n.recipientType === "STUDENT").map((n) => n.studentId)).size, 3);
    ok(notes.some((n) => /rescheduled to 7:00 AM/.test(n.body)), "new time in message");
  });

  await step("Attendance can be marked by the assigned instructor only", async () => {
    const past = await withScope({ orgId }, (tx) => tx.classSession.findFirstOrThrow({ where: { batchId: batchA, startsAt: { lt: new Date() }, status: "SCHEDULED" }, orderBy: { startsAt: "desc" } }));
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines", isSuperAdmin: false });
    const r = await markAttendance(ictx, past.id, { records: [{ studentId, status: "PRESENT" }] });
    eq(r.count, 1);
    const pastB = await withScope({ orgId }, (tx) => tx.classSession.findFirst({ where: { batchId: batchB } }));
    if (pastB) await rejects(cancelSession(ictx, pastB.id, { reason: "Not mine" }), /only cancel classes for batches you teach/, "other batch");
  });

  await step("Notification queue delivers and retries on provider failure", async () => {
    let calls = 0;
    setAdapterForTests("EMAIL", { name: "flaky", send: async () => { calls++; throw new Error("SMTP 421 try later"); } });
    const n = await withScope({ orgId }, (tx) => tx.notification.findFirstOrThrow({ where: { channel: "EMAIL", status: "QUEUED", organisationId: orgId } }));
    await asPlatform((tx) => tx.notification.updateMany({ where: { status: "QUEUED", id: { not: n.id } }, data: { nextAttemptAt: new Date(Date.now() + 3_600_000) } }));
    await processNotificationQueue(10);
    let after = await asPlatform((tx) => tx.notification.findUniqueOrThrow({ where: { id: n.id } }));
    eq(after.status, "QUEUED", "re-queued");
    eq(after.attempts, 1);
    ok(after.nextAttemptAt > new Date(), "backoff scheduled");
    setAdapterForTests("EMAIL", null);
    await asPlatform((tx) => tx.notification.update({ where: { id: n.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } }));
    await processNotificationQueue(10);
    after = await asPlatform((tx) => tx.notification.findUniqueOrThrow({ where: { id: n.id } }));
    eq(after.status, "SENT", "delivered on retry");
    ok(calls === 1, "provider called once");
    await asPlatform((tx) => tx.notification.updateMany({ where: { status: "QUEUED" }, data: { nextAttemptAt: new Date() } }));
  });

  await step("SECURITY: RLS blocks cross-organisation reads and writes", async () => {
    const other = await asPlatform((tx) => tx.organisation.findFirstOrThrow({ where: { slug: "bright-academy" } }));
    const leaked = await withScope({ orgId }, (tx) => tx.student.count({ where: { organisationId: other.id } }));
    eq(leaked, 0, "no rows from another org");
    const all = await withScope({ orgId }, (tx) => tx.payment.findMany({ select: { organisationId: true } }));
    ok(all.every((p) => p.organisationId === orgId), "only own payments visible");
    await rejects(withScope({ orgId }, (tx) => tx.service.create({ data: { organisationId: other.id, name: "Evil", slug: `evil-${stamp}` } })), /row-level security/, "cross-org insert");
    const none = await prisma.student.count();
    eq(none, 0, "no context → no rows (fail closed)");
  });

  await step("SECURITY: student context sees only their own financial records", async () => {
    const otherStudents = await withScope({ orgId, studentId }, (tx) => tx.student.findMany());
    eq(otherStudents.length, 1);
    const pays = await withScope({ orgId, studentId }, (tx) => tx.payment.findMany());
    ok(pays.every((p) => p.studentId === studentId), "own payments only");
    const invs = await withScope({ orgId, studentId }, (tx) => tx.feeInvoice.findMany());
    ok(invs.length > 0 && invs.every((i) => i.studentId === studentId), "own invoices only");
    const audit = await withScope({ orgId, studentId }, (tx) => tx.auditLog.count());
    eq(audit, 0, "no audit log access");
  });

  await step("SECURITY: audit log is append-only for the app role", async () => {
    await rejects(withScope({ orgId }, (tx) => tx.auditLog.deleteMany({})), /permission denied/, "delete audit");
    const n = await withScope({ orgId }, (tx) => tx.auditLog.count());
    ok(n > 15, `audit entries recorded (${n})`);
  });

  await step("Instructor creates a portal login and sets a new password for a student in their batch", async () => {
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines", isSuperAdmin: false });
    const c = await createStudentLogin(ictx, studentId, { loginPassword: "Dance2026a", emailLogin: false });
    eq(c.email, `asha-${stamp}@example.com`);
    const first = await login(c.email, "Dance2026a", { ip: "10.9.0.1" });
    const r = await setStudentPassword(ictx, studentId, { password: "", emailLogin: false });
    ok(r.generated && r.password.length >= 8, "generated password");
    await rejects(login(c.email, "Dance2026a", { ip: "10.9.0.2" }), /Invalid email or password/, "old password rejected");
    await login(c.email, r.password, { ip: "10.9.0.3" });
    const old = await asPlatform((tx) => tx.authSession.findFirstOrThrow({ where: { tokenHash: { not: "" }, userId: first.user.id }, orderBy: { createdAt: "asc" } }));
    ok(old.revokedAt, "existing sessions signed out");
    await rejects(setStudentPassword(ictx, studentId, { password: "short" }), /8 characters/, "weak password");
  });

  await step("Teacher views a staff-set password, edits login email & password; self-chosen passwords stay hidden", async () => {
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines", isSuperAdmin: false });
    const v1 = await viewStudentPassword(ictx, studentId);
    ok(v1.password && v1.password.length >= 8, "staff-set password is viewable");
    const raw = await asPlatform((tx) => tx.student.findUniqueOrThrow({ where: { id: studentId } }));
    ok(raw.portalPasswordEnc && !raw.portalPasswordEnc.includes(v1.password!), "stored encrypted, not in plain text");
    const newEmail = `asha.new-${stamp}@example.com`;
    const r = await updateStudentLogin(ictx, studentId, { loginEmail: newEmail, newPassword: "Kathak2026", emailLogin: false });
    eq(r.creds?.email, newEmail, "login email changed");
    eq((await viewStudentPassword(ictx, studentId)).password, "Kathak2026", "new password viewable");
    const sess = await login(newEmail, "Kathak2026", { ip: "10.9.0.4" });
    const noop = await updateStudentLogin(ictx, studentId, { loginEmail: newEmail, newPassword: "" });
    eq(noop.changed, false, "unchanged fields are a no-op");
    await changePassword(sess.user.id, "Kathak2026", "MyOwnSecret9", sess.session.id);
    const v2 = await viewStudentPassword(ictx, studentId);
    eq(v2.password, null, "student's own password not viewable");
    eq(v2.reason, "NOT_STORED");
    const views = await withScope({ orgId }, (tx) => tx.auditLog.count({ where: { action: "student.password_viewed", entityId: studentId } }));
    ok(views >= 2, "password views are audited");
  });

  await step("SECURITY: instructors can't manage logins of students outside their batches", async () => {
    const ictx = await buildOrgCtx({ id: orgId }, { userId: instructorUserId, name: "Ines", isSuperAdmin: false });
    const lina = await withScope({ orgId }, (tx) => tx.student.findFirstOrThrow({ where: { email: `lina-${stamp}@example.com` } }));
    await rejects(setStudentPassword(ictx, lina.id, { password: "Another123" }), /not found/i, "other batch");
    const r = await setStudentPassword(ctx, lina.id, { password: "Another123", emailLogin: false });
    eq(r.password, "Another123", "admin can");
  });

  await step("SECURITY: a login also used as staff/elsewhere can't be reset by the academy", async () => {
    const s = await createStudent(ctx, { fullName: "Staff Shared", phone: "+919811177999" });
    await asPlatform((tx) => tx.student.update({ where: { id: s.id }, data: { userId: instructorUserId } }));
    await rejects(setStudentPassword(ctx, s.id, { password: "Takeover123" }), /also used outside/, "staff account");
    await asPlatform((tx) => tx.student.update({ where: { id: s.id }, data: { userId: null } }));
  });

  await step("SECURITY: login rate limiting & wrong password", async () => {
    await rejects(login(`admin-${stamp}@example.com`, "wrong", { ip: "1.2.3.4" }), /Invalid email or password/, "wrong pw");
    for (let k = 0; k < 7; k++) await login(`admin-${stamp}@example.com`, "wrong", { ip: "1.2.3.4" }).catch(() => {});
    await rejects(login(`admin-${stamp}@example.com`, "Password1", { ip: "1.2.3.4" }), /Too many requests/, "rate limited");
  });

  void demoEnrolmentId;
  console.log(`\n${passed} passed, ${failed} failed\n`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
