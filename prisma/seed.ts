/* Realistic seed data. Runs through the real service layer (and therefore RLS) as the runtime role.
 * Wipes existing data first using the owner connection (DIRECT_URL). */
import { PrismaClient } from "@prisma/client";
import { asPlatform, withScope, prisma } from "../src/server/db";
import { hashPassword } from "../src/server/crypto";
import { buildOrgCtx, type Actor, type OrgCtx } from "../src/server/context";
import { bootstrapOrganisation, ensurePermissionCatalogue, upsertPlan } from "../src/server/services/orgs";
import { upsertService, upsertBatch, assignStaffToBatch, upsertFeePlan } from "../src/server/services/catalogue";
import { createStudent, enrolStudent, inviteStudentToPortal } from "../src/server/services/students";
import { recordPayment } from "../src/server/services/fees";
import { cancelSession, createCalendarEvent, rescheduleSession } from "../src/server/services/schedule";
import { markAttendance } from "../src/server/services/attendance";
import { createStaffDemoBooking, setDemoOutcome, demoSlotsTx } from "../src/server/services/demos";
import { addDaysStr, todayStr, dayStr } from "../src/server/tz";

const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });
const PW = "Password1";
const TZ = "Asia/Kolkata";

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]!;

async function wipe() {
  const tables = await owner.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await owner.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

async function user(email: string, name: string, phone?: string, isSuperAdmin = false) {
  return prisma.user.create({ data: { email, name, phone, isSuperAdmin, passwordHash: await hashPassword(isSuperAdmin ? "Admin@123" : PW) } });
}

async function makeOrg(data: { name: string; slug: string; status: "ACTIVE" | "PENDING" | "SUSPENDED"; planCode: string; city: string; description: string; tagline?: string; email: string; phone: string; addressLine1?: string; state?: string }, admin: { email: string; name: string }) {
  return asPlatform(async (tx) => {
    const plan = await tx.plan.findUniqueOrThrow({ where: { code: data.planCode } });
    const { planCode, ...rest } = data;
    void planCode;
    const org = await tx.organisation.create({
      data: { ...rest, timezone: TZ, planId: plan.id, approvedAt: data.status === "ACTIVE" ? new Date() : null, subscriptionStatus: data.status === "ACTIVE" ? "ACTIVE" : "TRIAL", renewsAt: new Date(Date.now() + 20 * 86_400_000), suspendedReason: data.status === "SUSPENDED" ? "Subscription payment overdue" : null },
    });
    const roles = await bootstrapOrganisation(tx, org.id);
    const u = await tx.user.create({ data: { email: admin.email, name: admin.name, passwordHash: await hashPassword(PW) } });
    await tx.organisationMember.create({ data: { organisationId: org.id, userId: u.id, roleId: roles.ORG_ADMIN!, status: "ACTIVE", joinedAt: new Date(), title: "Director", calendarColor: "#4f46e5" } });
    return { org, roles, adminUser: u };
  });
}

async function addStaff(orgId: string, roleId: string, email: string, name: string, title: string, color: string, phone: string) {
  const u = await user(email, name, phone);
  return withScope({ orgId }, (tx) => tx.organisationMember.create({ data: { organisationId: orgId, userId: u.id, roleId, title, calendarColor: color, phone, status: "ACTIVE", joinedAt: new Date() } }));
}

const FIRST = ["Aarav", "Ananya", "Vihaan", "Diya", "Ishaan", "Saanvi", "Kabir", "Myra", "Reyansh", "Aadhya", "Arjun", "Kiara", "Advait", "Ira", "Vivaan", "Anika", "Rudra", "Navya", "Atharv", "Pari", "Krish", "Riya", "Dhruv", "Sara", "Aditya", "Tara", "Yash", "Meher", "Om", "Zoya", "Neil", "Avni", "Shaurya", "Prisha", "Kian", "Mira", "Arnav", "Siya"];
const LAST = ["Sharma", "Patel", "Iyer", "Deshpande", "Kulkarni", "Reddy", "Nair", "Joshi", "Mehta", "Gupta", "Kapoor", "Banerjee", "Rao", "Pillai", "Chopra", "Shah", "Menon", "Bhat"];
const PARENT = ["Rajesh", "Sunita", "Amit", "Neha", "Suresh", "Kavita", "Vikram", "Pooja", "Manoj", "Anjali"];

async function main() {
  console.log("Wiping database…");
  await wipe();
  await asPlatform((tx) => ensurePermissionCatalogue(tx));

  const superAdmin = await user("admin@batchwise.app", "Platform Admin", "+919800000000", true);
  const sa: Actor = { userId: superAdmin.id, name: superAdmin.name, isSuperAdmin: true };
  await upsertPlan(sa, null, { code: "starter", name: "Starter", description: "For new tutors", priceMonthly: 0, maxStudents: 50, maxStaff: 3, maxBatches: 5, features: "Up to 50 students\nEmail & in-app notifications\nPublic demo page", isActive: true });
  await upsertPlan(sa, null, { code: "growth", name: "Growth", description: "Growing institutes", priceMonthly: 1999, maxStudents: 500, maxStaff: 20, maxBatches: 60, features: "Up to 500 students\nSMS & WhatsApp reminders\nFee reports & exports\nCustom roles", isActive: true });
  await upsertPlan(sa, null, { code: "scale", name: "Scale", description: "Multi-branch academies", priceMonthly: 4999, maxStudents: 5000, maxStaff: 150, maxBatches: 600, features: "Unlimited branches\nPriority support\nAdvanced analytics\nAPI access", isActive: true });
  // Plan sort order
  await asPlatform(async (tx) => { await tx.plan.update({ where: { code: "growth" }, data: { sortOrder: 1 } }); await tx.plan.update({ where: { code: "scale" }, data: { sortOrder: 2 } }); });

  console.log("Creating Bright Academy…");
  const { org, roles, adminUser } = await makeOrg(
    { name: "Bright Academy", slug: "bright-academy", status: "ACTIVE", planCode: "growth", city: "Pune", state: "Maharashtra", addressLine1: "2nd Floor, Sai Plaza, FC Road, Shivajinagar", email: "hello@brightacademy.in", phone: "+91 98220 12345", tagline: "Languages, maths & coding — taught by people who care.", description: "Bright Academy is a Pune-based learning centre offering small-batch coaching in languages, mathematics and programming since 2014. Every batch is capped so instructors know each student by name, and parents get regular progress updates." },
    { email: "owner@brightacademy.in", name: "Nisha Kulkarni" },
  );
  const actor: Actor = { userId: adminUser.id, name: adminUser.name, isSuperAdmin: false };
  let ctx: OrgCtx = await buildOrgCtx({ id: org.id }, actor);
  await withScope({ orgId: org.id }, (tx) => tx.organisationSettings.update({ where: { organisationId: org.id }, data: { reminderChannels: ["EMAIL", "WHATSAPP", "IN_APP"], classReminderOffsets: [1440, 120], feeReminderDaysBefore: [5, 1], lateFeeAmount: 20000, lateFeeGraceDays: 5, invoicePrefix: "BA", receiptPrefix: "BAR", studentIdPrefix: "BA" } }));

  const manager = await addStaff(org.id, roles.MANAGER!, "meera@brightacademy.in", "Meera Joshi", "Academic Manager", "#0ea5e9", "+919822011111");
  const claire = await addStaff(org.id, roles.INSTRUCTOR!, "claire@brightacademy.in", "Claire Dubois", "French Instructor", "#e11d48", "+919822022222");
  const arjun = await addStaff(org.id, roles.INSTRUCTOR!, "arjun@brightacademy.in", "Arjun Mehta", "Mathematics Faculty", "#f59e0b", "+919822033333");
  const rohan = await addStaff(org.id, roles.INSTRUCTOR!, "rohan@brightacademy.in", "Rohan Iyer", "Python Instructor", "#10b981", "+919822044444");
  const sophie = await addStaff(org.id, roles.INSTRUCTOR!, "sophie@brightacademy.in", "Sophie Martin", "French & IELTS Trainer", "#8b5cf6", "+919822055555");
  await addStaff(org.id, roles.ACCOUNTANT!, "priya@brightacademy.in", "Priya Shah", "Accounts", "#64748b", "+919822066666");
  await addStaff(org.id, roles.RECEPTIONIST!, "kavya@brightacademy.in", "Kavya Nair", "Front Desk", "#14b8a6", "+919822077777");
  void manager;

  const monthly = await upsertFeePlan(ctx, null, { name: "Monthly (with registration)", type: "MONTHLY", instalmentCount: 4, registrationFee: 500, isActive: true });
  await upsertFeePlan(ctx, null, { name: "Quarterly", type: "QUARTERLY", instalmentCount: 2, registrationFee: 0, isActive: true });
  await upsertFeePlan(ctx, null, { name: "One-time full payment", type: "ONE_TIME", instalmentCount: 1, registrationFee: 0, isActive: true });

  const svc = async (name: string, category: string, description: string, durationValue: number, durationUnit: string, priceFrom: number, image: string) =>
    upsertService(ctx, null, { name, category, description, durationValue, durationUnit, priceFrom, imageUrl: image, demoAvailable: true, status: "ACTIVE", pricingNote: "Instalments available" });
  const french = await svc("French Language", "Languages", "CEFR-aligned French from A1 to B2 with native and DELF-certified trainers. Conversation-first classes, weekly listening labs and DELF exam preparation.", 4, "MONTHS", 12000, "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=800&q=60");
  const maths = await svc("Mathematics Coaching", "Academics", "CBSE & ICSE mathematics for classes 8–10 with concept-first teaching, weekly tests and doubt-clearing sessions.", 10, "MONTHS", 18000, "https://images.unsplash.com/photo-1509228468518-180dd4864904?w=800&q=60");
  const python = await svc("Python Programming", "Technology", "Learn Python from scratch: variables to APIs. Project-based, with live coding and code reviews. Ideal for students and working professionals.", 12, "WEEKS", 9000, "https://images.unsplash.com/photo-1526379095098-d400fd0bf935?w=800&q=60");
  const ielts = await svc("IELTS Preparation", "Test Prep", "Band 7+ focused IELTS Academic & General training with full mock tests, speaking practice and personalised writing feedback.", 8, "WEEKS", 15000, "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=800&q=60");
  await svc("Spoken English", "Languages", "Build fluency and confidence for interviews, presentations and everyday conversation.", 3, "MONTHS", 7500, "https://images.unsplash.com/photo-1543269865-cbf427effbad?w=800&q=60");

  const today = todayStr(TZ);
  const d = (n: number) => addDaysStr(today, n);
  const mkBatch = async (o: { service: string; name: string; start: string; end: string; capacity: number; fee: number; days: number[]; from: string; to: string; instructor: string; mode?: "OFFLINE" | "ONLINE" | "HYBRID"; status?: "ACTIVE" | "UPCOMING"; location?: string; meetingUrl?: string; code: string }) =>
    upsertBatch(ctx, null, {
      serviceId: o.service, name: o.name, code: o.code, startDate: o.start, endDate: o.end, capacity: o.capacity, fee: o.fee, feePlanId: monthly.id,
      deliveryMode: o.mode ?? "OFFLINE", location: o.mode === "ONLINE" ? "" : o.location ?? "Room 2, Bright Academy, FC Road", meetingUrl: o.meetingUrl ?? (o.mode === "ONLINE" ? "https://meet.google.com/abc-defg-hij" : ""),
      demoAvailable: true, demoSeatsPerSession: 2, status: o.status ?? "ACTIVE", primaryInstructorId: o.instructor,
      scheduleDays: o.days, scheduleStart: o.from, scheduleEnd: o.to, description: "",
    });

  console.log("Creating batches & schedules…");
  const frA1M = await mkBatch({ service: french.id, name: "French A1 Morning", code: "FR-A1-M", start: d(-42), end: d(80), capacity: 12, fee: 12000, days: [1, 3, 5], from: "08:00", to: "09:00", instructor: sophie.id });
  const frA1E = await mkBatch({ service: french.id, name: "French A1 Evening", code: "FR-A1-E", start: d(-35), end: d(85), capacity: 15, fee: 12000, days: [1, 3, 5], from: "18:00", to: "19:00", instructor: claire.id, location: "Room 1, Bright Academy, FC Road" });
  const frA2W = await mkBatch({ service: french.id, name: "French A2 Weekend", code: "FR-A2-W", start: d(-28), end: d(92), capacity: 10, fee: 14000, days: [6, 0], from: "10:00", to: "12:00", instructor: claire.id, location: "Room 1, Bright Academy, FC Road" });
  const frB1 = await mkBatch({ service: french.id, name: "French B1 Advanced", code: "FR-B1", start: d(9), end: d(130), capacity: 8, fee: 16000, days: [2, 4], from: "19:15", to: "20:45", instructor: claire.id, status: "UPCOMING", mode: "HYBRID", meetingUrl: "https://meet.google.com/frb-one-adv", location: "Room 1, Bright Academy, FC Road" });
  const math10 = await mkBatch({ service: maths.id, name: "Class 10 Maths (CBSE)", code: "MA-10", start: d(-60), end: d(120), capacity: 20, fee: 18000, days: [1, 2, 3, 4, 5], from: "16:00", to: "17:00", instructor: arjun.id, location: "Room 3, Bright Academy, FC Road" });
  const math9 = await mkBatch({ service: maths.id, name: "Class 9 Maths Foundation", code: "MA-09", start: d(-50), end: d(130), capacity: 20, fee: 16000, days: [2, 4, 6], from: "17:15", to: "18:15", instructor: arjun.id, location: "Room 3, Bright Academy, FC Road" });
  const py = await mkBatch({ service: python.id, name: "Python for Beginners", code: "PY-101", start: d(-21), end: d(63), capacity: 18, fee: 9000, days: [2, 4], from: "19:00", to: "20:30", instructor: rohan.id, mode: "ONLINE", meetingUrl: "https://meet.google.com/pyt-hon-101" });
  const ieltsB = await mkBatch({ service: ielts.id, name: "IELTS Weekend Intensive", code: "IE-W", start: d(-14), end: d(42), capacity: 14, fee: 15000, days: [6], from: "14:00", to: "17:00", instructor: sophie.id, location: "Seminar Hall, Bright Academy" });
  await assignStaffToBatch(ctx, frA1E.id, sophie.id, false);
  ctx = await buildOrgCtx({ id: org.id }, actor);

  console.log("Registering students & enrolments…");
  const batches = [frA1M, frA1E, frA2W, math10, math9, py, ieltsB, frB1];
  const fees: Record<string, number> = { [frA1M.id]: 12000, [frA1E.id]: 12000, [frA2W.id]: 14000, [frB1.id]: 16000, [math10.id]: 18000, [math9.id]: 16000, [py.id]: 9000, [ieltsB.id]: 15000 };
  const counts = [7, 11, 6, 14, 10, 12, 8, 4];
  const students: { id: string; name: string }[] = [];
  let n = 0;
  for (let bi = 0; bi < batches.length; bi++) {
    const b = batches[bi]!;
    for (let k = 0; k < counts[bi]!; k++) {
      const first = FIRST[n % FIRST.length]!, last = LAST[(n * 7) % LAST.length]!;
      const name = `${first} ${last}`;
      const minor = b.id === math10.id || b.id === math9.id || rand() < 0.3;
      const phone = `+9198${String(10000000 + n * 7919).slice(0, 8)}`;
      const s = await createStudent(ctx, {
        fullName: name, phone, email: n === 1 ? "student@example.com" : `${first.toLowerCase()}.${last.toLowerCase()}${n}@example.com`,
        dateOfBirth: minor ? `${2010 + (n % 4)}-0${1 + (n % 9)}-1${n % 9}` : `${1996 + (n % 8)}-0${1 + (n % 9)}-2${n % 8}`,
        addressLine: `${10 + n}, ${pick(["Baner Road", "Kothrud", "Aundh", "Viman Nagar", "Koregaon Park", "Model Colony"])}`, city: "Pune", state: "Maharashtra", postalCode: "4110" + (10 + (n % 60)),
        guardianName: minor ? `${pick(PARENT)} ${last}` : "", guardianRelation: minor ? pick(["Father", "Mother"]) : "", guardianPhone: minor ? `+9197${String(20000000 + n * 104729).slice(0, 8)}` : "", guardianEmail: minor ? `parent.${last.toLowerCase()}${n}@example.com` : "",
      });
      students.push({ id: s.id, name });
      const total = fees[b.id]!;
      const planChoice = rand();
      const planType = planChoice < 0.45 ? "MONTHLY" : planChoice < 0.7 ? "ONE_TIME" : planChoice < 0.85 ? "QUARTERLY" : "CUSTOM";
      const discount = rand() < 0.3 ? 1000 : 0;
      const scholarship = rand() < 0.08 ? 2000 : 0;
      const startStr = dayStr(b.startDate);
      const enrolledOn = startStr < today ? startStr : today;
      const e = await enrolStudent(ctx, {
        studentId: s.id, batchId: b.id, planType, instalmentCount: planType === "MONTHLY" ? 4 : planType === "QUARTERLY" ? 2 : 1,
        totalFee: total, registrationFee: planType === "MONTHLY" ? 500 : 0, discount, scholarship, discountReason: discount ? "Early bird" : scholarship ? "Merit scholarship" : "",
        enrolledOn, firstDueDate: startStr, sendWelcome: false, feePlanId: "",
        custom: planType === "CUSTOM" ? [{ dueDate: startStr, amount: total / 2 }, { dueDate: addDaysStr(startStr, 45), amount: total / 2 }] : undefined,
      });
      // Payments: a realistic mix of fully paid, partially paid and unpaid.
      const r = rand();
      const inv = await withScope({ orgId: org.id }, (tx) => tx.feeInvoice.findMany({ where: { enrolmentId: e.id }, orderBy: { dueDate: "asc" } }));
      const pastDue = inv.filter((x) => dayStr(x.dueDate) <= today);
      const method = pick(["UPI", "UPI", "CASH", "BANK_TRANSFER", "CARD"] as const);
      const paidAt = (dStr: string) => new Date(`${dStr}T10:30:00+05:30`).toISOString();
      if (r < 0.45) {
        for (const x of pastDue) await recordPayment(ctx, { enrolmentId: e.id, amount: x.total / 100, method, reference: method === "CASH" ? "" : `TXN${Math.floor(rand() * 1e9)}`, paidAt: paidAt(dayStr(x.dueDate) < today ? addDaysStr(dayStr(x.dueDate), 1) : today) });
      } else if (r < 0.75 && pastDue.length) {
        await recordPayment(ctx, { enrolmentId: e.id, amount: Math.round(pastDue[0]!.total / 200), method, reference: method === "CASH" ? "" : `TXN${Math.floor(rand() * 1e9)}`, paidAt: paidAt(dayStr(pastDue[0]!.dueDate)), notes: "Part payment" });
      } else if (r < 0.85) {
        const sum = inv.reduce((a, x) => a + x.total, 0);
        await recordPayment(ctx, { enrolmentId: e.id, amount: sum / 100, method: "BANK_TRANSFER", reference: `NEFT${Math.floor(rand() * 1e8)}`, paidAt: paidAt(enrolledOn), notes: "Paid in full upfront" });
      }
      n++;
    }
  }
  // Second enrolment for one student (multi-enrolment)
  await enrolStudent(ctx, { studentId: students[1]!.id, batchId: py.id, planType: "ONE_TIME", instalmentCount: 1, totalFee: 9000, registrationFee: 0, discount: 500, scholarship: 0, enrolledOn: addDaysStr(today, -7), firstDueDate: addDaysStr(today, 3), sendWelcome: false, feePlanId: "" });

  console.log("Attendance history…");
  const past = await withScope({ orgId: org.id }, (tx) => tx.classSession.findMany({ where: { startsAt: { lt: new Date(Date.now() - 3_600_000) }, status: "SCHEDULED" }, include: { batch: { include: { enrolments: true } } } }));
  for (const s of past) {
    const recs = s.batch.enrolments.filter((e) => e.enrolledOn <= s.date).map((e) => ({ studentId: e.studentId, status: (rand() < 0.86 ? "PRESENT" : rand() < 0.5 ? "ABSENT" : "LATE") as "PRESENT" | "ABSENT" | "LATE" }));
    if (recs.length) await markAttendance(ctx, s.id, { records: recs, markCompleted: true });
  }

  console.log("Cancellations, reschedules, holidays…");
  const upcoming = await withScope({ orgId: org.id }, (tx) => tx.classSession.findMany({ where: { batchId: frA1E.id, status: "SCHEDULED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 6 }));
  if (upcoming[2]) await cancelSession(ctx, upcoming[2].id, { reason: "Instructor unavailable", message: "Please revise chapters 4 and 5.", replacementPlanned: true });
  const mathUp = await withScope({ orgId: org.id }, (tx) => tx.classSession.findMany({ where: { batchId: math10.id, status: "SCHEDULED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 5 }));
  if (mathUp[3]) {
    const nd = addDaysStr(dayStr(mathUp[3].date), 0);
    await rescheduleSession(ctx, mathUp[3].id, { date: nd, startTime: "11:00", endTime: "12:00", reason: "Moved earlier for the unit test" }).catch(async () => rescheduleSession(ctx, mathUp[3]!.id, { date: addDaysStr(nd, 1), startTime: "11:00", endTime: "12:00", reason: "Moved for the unit test" }));
  }
  await createCalendarEvent(ctx, { type: "HOLIDAY", title: "Christmas", date: "2026-12-25", allDay: true, cancelClasses: true });
  await createCalendarEvent(ctx, { type: "EVENT", title: "Parent-Teacher Meeting", description: "Quarterly progress review for Maths batches", date: d(6), allDay: false, startTime: "11:00", endTime: "13:00" });
  await createCalendarEvent(ctx, { type: "STAFF_UNAVAILABLE", title: "Rohan — conference", date: d(12), allDay: true, memberId: rohan.id });

  console.log("Demo bookings…");
  const demoPeople = [["Aisha Khan", "+919811100001", "aisha.khan@example.com"], ["Rahul Verma", "+919811100002", "rahul.v@example.com"], ["Sneha Pawar", "+919811100003", "sneha.p@example.com"], ["Farhan Ali", "+919811100004", ""], ["Tanvi Deshmukh", "+919811100005", "tanvi.d@example.com"]] as const;
  const demoBatches = [frA1E, py, math9, ieltsB, frA2W];
  for (let i = 0; i < demoPeople.length; i++) {
    const [name, phone, email] = demoPeople[i]!;
    const slots = await withScope({ orgId: org.id }, (tx) => demoSlotsTx(tx, ctx.org, demoBatches[i]!.id));
    if (!slots.length) continue;
    const b = await createStaffDemoBooking(ctx, { batchId: demoBatches[i]!.id, sessionId: slots[Math.min(i, slots.length - 1)]!.sessionId, studentName: name, phone, email, message: i === 0 ? "Interested in DELF later" : "" });
    if (i === 3) await withScope({ orgId: org.id }, (tx) => tx.demoBooking.update({ where: { id: b.id }, data: { status: "PENDING", confirmedAt: null } }));
  }
  // A past demo that was attended (history)
  const pastSession = await withScope({ orgId: org.id }, (tx) => tx.classSession.findFirst({ where: { batchId: frA1E.id, status: "COMPLETED" }, orderBy: { startsAt: "desc" } }));
  if (pastSession) {
    const lead = await createStudent(ctx, { fullName: "Ritika Saxena", phone: "+919811100009", email: "ritika.s@example.com", status: "DEMO_SCHEDULED" });
    const demo = await withScope({ orgId: org.id }, (tx) => tx.demoBooking.create({ data: { organisationId: org.id, serviceId: french.id, batchId: frA1E.id, sessionId: pastSession.id, assignedStaffId: claire.id, studentId: lead.id, reference: "DM-PAST01", studentName: "Ritika Saxena", phone: "+919811100009", email: "ritika.s@example.com", slotStart: pastSession.startsAt, slotEnd: pastSession.endsAt, status: "CONFIRMED", source: "PUBLIC" } }));
    await setDemoOutcome(ctx, demo.id, "COMPLETED");
  }

  // Student portal account for student@example.com
  const portalStudent = students[1]!;
  const { link } = await inviteStudentToPortal(ctx, portalStudent.id);
  const token = link.split("/invite/")[1]!;
  const { acceptInvitation } = await import("../src/server/services/staff");
  await acceptInvitation(token, { name: portalStudent.name, password: PW });

  console.log("Other organisations…");
  const dance = await makeOrg({ name: "Rhythm Dance Studio", slug: "rhythm-dance", status: "ACTIVE", planCode: "starter", city: "Bengaluru", state: "Karnataka", addressLine1: "100 Feet Road, Indiranagar", email: "studio@rhythmdance.in", phone: "+91 98450 22222", tagline: "Bharatanatyam, contemporary & Bollywood for all ages.", description: "A friendly dance studio with classical and contemporary programmes for kids and adults." }, { email: "owner@rhythmdance.in", name: "Lakshmi Rao" });
  const dctx = await buildOrgCtx({ id: dance.org.id }, { userId: dance.adminUser.id, name: dance.adminUser.name, isSuperAdmin: false });
  const bn = await upsertService(dctx, null, { name: "Bharatanatyam", category: "Dance", description: "Classical Bharatanatyam with a structured grading path.", durationValue: 12, durationUnit: "MONTHS", priceFrom: 2500, demoAvailable: true, status: "ACTIVE", imageUrl: "https://images.unsplash.com/photo-1508807526345-15e9b5f4eaff?w=800&q=60" });
  const bw = await upsertService(dctx, null, { name: "Bollywood Fitness", category: "Dance", description: "High-energy Bollywood choreography for fitness.", durationValue: 8, durationUnit: "WEEKS", priceFrom: 3000, demoAvailable: true, status: "ACTIVE" });
  const db1 = await upsertBatch(dctx, null, { serviceId: bn.id, name: "Bharatanatyam Juniors", startDate: d(-30), endDate: d(300), capacity: 12, fee: 30000, deliveryMode: "OFFLINE", location: "Studio A", demoAvailable: true, demoSeatsPerSession: 2, status: "ACTIVE", scheduleDays: [2, 4], scheduleStart: "17:00", scheduleEnd: "18:00" });
  await upsertBatch(dctx, null, { serviceId: bw.id, name: "Bollywood Evening", startDate: d(3), endDate: d(60), capacity: 20, fee: 6000, deliveryMode: "OFFLINE", location: "Studio B", demoAvailable: true, demoSeatsPerSession: 3, status: "UPCOMING", scheduleDays: [1, 3, 5], scheduleStart: "19:30", scheduleEnd: "20:30" });
  for (let i = 0; i < 6; i++) {
    const s = await createStudent(dctx, { fullName: `${FIRST[(i * 5 + 3) % FIRST.length]} ${LAST[(i * 3 + 1) % LAST.length]}`, phone: `+9199${String(30000000 + i * 1337)}`, guardianName: `${PARENT[i % PARENT.length]} ${LAST[(i * 3 + 1) % LAST.length]}`, guardianPhone: `+9199${String(40000000 + i * 1337)}` });
    const e = await enrolStudent(dctx, { studentId: s.id, batchId: db1.id, planType: "MONTHLY", instalmentCount: 12, totalFee: 30000, registrationFee: 0, discount: 0, scholarship: 0, enrolledOn: d(-30), firstDueDate: d(-30), sendWelcome: false, feePlanId: "" });
    await recordPayment(dctx, { enrolmentId: e.id, amount: 2500, method: "UPI", reference: `UPI${i}${Date.now() % 100000}`, paidAt: new Date(`${d(-29)}T12:00:00+05:30`).toISOString() });
  }

  await makeOrg({ name: "Lingua Hub", slug: "lingua-hub", status: "PENDING", planCode: "starter", city: "Mumbai", state: "Maharashtra", email: "contact@linguahub.in", phone: "+91 98670 33333", description: "Spanish, German and Japanese language classes." }, { email: "owner@linguahub.in", name: "Karan Malhotra" });
  await makeOrg({ name: "CodeSprout Kids", slug: "codesprout", status: "SUSPENDED", planCode: "starter", city: "Hyderabad", state: "Telangana", email: "hi@codesprout.in", phone: "+91 90000 44444", description: "Scratch & robotics for kids." }, { email: "owner@codesprout.in", name: "Vikas Reddy" });

  await asPlatform((tx) => tx.announcement.create({ data: { title: "WhatsApp reminders are live", body: "Organisations on the Growth plan can now send class and fee reminders over WhatsApp. Configure your provider in Settings → Notifications.", audience: "ORG_ADMINS", createdById: superAdmin.id } }));
  await withScope({ orgId: org.id }, (tx) => tx.announcement.create({ data: { organisationId: org.id, title: "Winter break schedule", body: "The academy will be closed on 25 December. Classes resume on 26 December.", audience: "STUDENTS", createdById: adminUser.id } }));

  // Deliver the queued notifications from seeding (log adapter in dev).
  const { processNotificationQueue } = await import("../src/server/notify/dispatcher");
  let total = 0;
  for (let i = 0; i < 20; i++) { const r = await processNotificationQueue(500); total += r.claimed; if (!r.claimed) break; }
  console.log(`Delivered ${total} seeded notifications.`);

  console.log(`
Seed complete. Sign in with (password ${PW} unless noted):
  Super Admin ........ admin@batchwise.app / Admin@123
  Org Admin .......... owner@brightacademy.in
  Manager ............ meera@brightacademy.in
  Instructor ......... claire@brightacademy.in  (French)  · arjun@brightacademy.in (Maths)
  Accountant ......... priya@brightacademy.in
  Receptionist ....... kavya@brightacademy.in
  Student portal ..... student@example.com
  Pending org admin .. owner@linguahub.in
Public pages: /organisation/bright-academy · /demo/bright-academy`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await owner.$disconnect(); await prisma.$disconnect(); });
