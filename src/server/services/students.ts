import { z } from "zod";
import type { NotificationCategory, NotificationChannel, StudentStatus } from "@prisma/client";
import { audit } from "../audit";
import { assertPerm, assertPlanLimit, assertWrite, studentScope, type OrgCtx } from "../context";
import { asPlatform, isUniqueViolation, type Tx } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { dateOnly, dayStr, todayStr } from "../tz";
import { createInvoices, nextNumber, planInvoices, reallocate } from "./fees";
import { notify, orgNotifyGuardians, studentAudience } from "../notify/enqueue";
import { createToken, hashPassword, openStudentPassword, sealStudentPassword, viewablePasswordsEnabled } from "../crypto";
import { passwordSchema } from "./auth";
import { randomInt } from "node:crypto";
import { fmtDays, fmtHHmm, fmtDay, toPaise } from "@/lib/utils";

const phone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number");
const optStr = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export const guardianSchema = z.object({
  name: z.string().trim().min(2).max(100),
  relation: optStr(40),
  phone: phone.optional().or(z.literal("")),
  email: z.string().trim().email().optional().or(z.literal("")),
  receivesNotifications: z.boolean().default(true),
});

export const studentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: phone.optional().or(z.literal("")),
  email: z.string().trim().email().optional().or(z.literal("")),
  photoUrl: optStr(500),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  addressLine: optStr(200),
  city: optStr(80),
  state: optStr(80),
  postalCode: optStr(12),
  status: z.enum(["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED", "ENROLLED", "ACTIVE", "ON_HOLD", "COMPLETED", "DROPPED"]).optional(),
  notes: optStr(2000),
  guardianName: optStr(100),
  guardianRelation: optStr(40),
  guardianPhone: phone.optional().or(z.literal("")),
  guardianEmail: z.string().trim().email().optional().or(z.literal("")),
}).refine((v) => v.phone || v.email || v.guardianPhone, { path: ["phone"], message: "Provide a phone, email, or guardian phone" });

function studentData(i: z.infer<typeof studentSchema>) {
  return {
    fullName: i.fullName, phone: i.phone || null, email: i.email || null, photoUrl: i.photoUrl || null,
    dateOfBirth: i.dateOfBirth ? dateOnly(i.dateOfBirth) : null, addressLine: i.addressLine || null, city: i.city || null,
    state: i.state || null, postalCode: i.postalCode || null, notes: i.notes || null,
  };
}

export async function createStudentTx(tx: Tx, ctx: OrgCtx, i: z.infer<typeof studentSchema>, status: StudentStatus = "ENROLLED") {
  if (!["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED"].includes(status)) await assertPlanLimit(tx, ctx, "students");
  const studentCode = await nextNumber(tx, ctx.org.id, "student");
  const s = await tx.student.create({
    data: { ...studentData(i), organisationId: ctx.org.id, studentCode, status: i.status ?? status },
  });
  if (i.guardianName) {
    await tx.studentGuardian.create({
      data: { organisationId: ctx.org.id, studentId: s.id, name: i.guardianName, relation: i.guardianRelation || null, phone: i.guardianPhone || null, email: i.guardianEmail || null, isPrimary: true },
    });
  }
  return s;
}

export async function createStudent(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  const i = studentSchema.parse(raw);
  return ctx.db(async (tx) => {
    if (i.phone) {
      const dup = await tx.student.findFirst({ where: { phone: i.phone, fullName: { equals: i.fullName, mode: "insensitive" }, deletedAt: null } });
      if (dup) throw conflict(`${dup.fullName} (${dup.studentCode}) already exists with this phone number.`);
    }
    const s = await createStudentTx(tx, ctx, i, i.status ?? "ENROLLED");
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.create", entityType: "student", entityId: s.id, summary: `Registered student ${s.fullName} (${s.studentCode})` });
    return s;
  });
}

export async function updateStudent(ctx: OrgCtx, id: string, raw: unknown) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  const i = studentSchema.parse(raw);
  return ctx.db(async (tx) => {
    const before = await tx.student.findFirst({ where: { id, deletedAt: null }, include: { guardians: true } });
    if (!before) throw notFound("Student");
    const s = await tx.student.update({ where: { id }, data: { ...studentData(i), ...(i.status ? { status: i.status } : {}) } });
    if (i.guardianName) {
      const g = before.guardians.find((g) => g.isPrimary) ?? before.guardians[0];
      const gd = { name: i.guardianName, relation: i.guardianRelation || null, phone: i.guardianPhone || null, email: i.guardianEmail || null };
      if (g) await tx.studentGuardian.update({ where: { id: g.id }, data: gd });
      else await tx.studentGuardian.create({ data: { ...gd, organisationId: ctx.org.id, studentId: id, isPrimary: true } });
    }
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.update", entityType: "student", entityId: id, summary: `Updated student ${s.fullName}`, before: { status: before.status, phone: before.phone, email: before.email }, after: { status: s.status, phone: s.phone, email: s.email } });
    return s;
  });
}

export async function setStudentStatus(ctx: OrgCtx, id: string, status: StudentStatus) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await tx.student.findFirst({ where: { id, deletedAt: null } });
    if (!s) throw notFound("Student");
    await tx.student.update({ where: { id }, data: { status } });
    if (status === "DROPPED" || status === "COMPLETED" || status === "ON_HOLD") {
      const es = status === "DROPPED" ? "DROPPED" : status === "COMPLETED" ? "COMPLETED" : "ON_HOLD";
      await tx.enrolment.updateMany({ where: { studentId: id, status: status === "ON_HOLD" ? "ACTIVE" : { in: ["ACTIVE", "ON_HOLD"] } }, data: { status: es, ...(es === "DROPPED" ? { droppedAt: new Date() } : es === "COMPLETED" ? { completedAt: new Date() } : {}) } });
    }
    if (status === "ACTIVE") await tx.enrolment.updateMany({ where: { studentId: id, status: "ON_HOLD" }, data: { status: "ACTIVE" } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.status", entityType: "student", entityId: id, summary: `${s.fullName}: ${s.status} → ${status}`, before: { status: s.status }, after: { status } });
  });
}

export async function deleteStudent(ctx: OrgCtx, id: string) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await tx.student.findFirst({ where: { id, deletedAt: null }, include: { payments: { take: 1 } } });
    if (!s) throw notFound("Student");
    // Soft delete — financial history is retained for reporting/audit.
    await tx.student.update({ where: { id }, data: { deletedAt: new Date(), status: "DROPPED", userId: null } });
    await tx.enrolment.updateMany({ where: { studentId: id, status: { in: ["ACTIVE", "ON_HOLD"] } }, data: { status: "DROPPED", droppedAt: new Date() } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.delete", entityType: "student", entityId: id, summary: `Archived student ${s.fullName} (${s.studentCode})` });
  });
}

// ───────────── Enrolments ─────────────
export const enrolSchema = z.object({
  studentId: z.string().uuid(),
  batchId: z.string().uuid("Choose a batch"),
  feePlanId: z.string().uuid().optional().or(z.literal("")),
  planType: z.enum(["ONE_TIME", "MONTHLY", "QUARTERLY", "CUSTOM"]),
  instalmentCount: z.coerce.number().int().min(1).max(60).default(1),
  totalFee: z.coerce.number().min(0).max(10_000_000),
  registrationFee: z.coerce.number().min(0).max(1_000_000).default(0),
  discount: z.coerce.number().min(0).max(10_000_000).default(0),
  scholarship: z.coerce.number().min(0).max(10_000_000).default(0),
  discountReason: optStr(200),
  enrolledOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  firstDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  custom: z.array(z.object({ dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: z.coerce.number().positive() })).optional(),
  notes: optStr(500),
  sendWelcome: z.boolean().default(true),
});

export async function enrolStudentTx(tx: Tx, ctx: OrgCtx, i: z.infer<typeof enrolSchema>, sourceDemoId?: string) {
  // Lock the batch row so capacity can't be exceeded by concurrent enrolments.
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM batches WHERE id = ${i.batchId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
  if (!locked.length) throw notFound("Batch");
  const batch = await tx.batch.findUniqueOrThrow({
    where: { id: i.batchId },
    include: { service: true, schedules: { where: { isActive: true } }, _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } },
  });
  if (!["UPCOMING", "ACTIVE"].includes(batch.status)) throw conflict(`${batch.name} is ${batch.status.toLowerCase()} and not accepting enrolments.`);
  if (batch._count.enrolments >= batch.capacity) throw conflict(`${batch.name} is full (${batch.capacity}/${batch.capacity}).`);
  const student = await tx.student.findFirst({ where: { id: i.studentId, deletedAt: null } });
  if (!student) throw notFound("Student");

  const today = todayStr(ctx.org.timezone);
  const enrolledOn = i.enrolledOn || today;
  const firstDue = i.firstDueDate || [enrolledOn, dayStr(batch.startDate)].sort().at(-1)!;
  const amounts = { totalFee: toPaise(i.totalFee), registrationFee: toPaise(i.registrationFee), discount: toPaise(i.discount), scholarship: toPaise(i.scholarship) };
  const planned = planInvoices({
    planType: i.planType, ...amounts, instalmentCount: i.instalmentCount, firstDueDate: firstDue, label: batch.name,
    custom: i.custom?.map((c) => ({ dueDate: c.dueDate, amount: toPaise(c.amount) })),
  });

  let enrolment;
  try {
    enrolment = await tx.enrolment.create({
      data: {
        organisationId: ctx.org.id, studentId: student.id, batchId: batch.id, feePlanId: i.feePlanId || null, planType: i.planType,
        enrolledOn: dateOnly(enrolledOn), ...amounts, discountReason: i.discountReason || null, notes: i.notes || null,
        createdById: ctx.actor.userId, sourceDemoId: sourceDemoId ?? null,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict(`${student.fullName} is already enrolled in ${batch.name}.`);
    throw e;
  }
  await createInvoices(tx, ctx, enrolment, planned);
  const newStatus: StudentStatus = batch.status === "ACTIVE" ? "ACTIVE" : "ENROLLED";
  if (!["ACTIVE"].includes(student.status) || newStatus === "ACTIVE") {
    await tx.student.update({ where: { id: student.id }, data: { status: newStatus, enrolledAt: student.enrolledAt ?? dateOnly(enrolledOn) } });
  }
  if (i.sendWelcome) {
    const sch = batch.schedules[0];
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "enrolment.welcome", dedupeKey: `welcome:${enrolment.id}`,
      vars: { batch: batch.name, service: batch.service.name, schedule: sch ? `${fmtDays(sch.daysOfWeek)} ${fmtHHmm(sch.startTime)}–${fmtHHmm(sch.endTime)}` : "to be announced", startDate: fmtDay(batch.startDate), org: ctx.org.name },
      recipients: await studentAudience(tx, student.id, { guardians: await orgNotifyGuardians(tx, ctx.org.id) }),
      related: { type: "enrolment", id: enrolment.id },
    });
  }
  await audit(tx, ctx.actor, {
    orgId: ctx.org.id, action: "enrolment.create", entityType: "enrolment", entityId: enrolment.id,
    summary: `Enrolled ${student.fullName} in ${batch.name} (${planned.length} invoice${planned.length > 1 ? "s" : ""})`,
    after: { ...amounts, planType: i.planType, sourceDemoId },
  });
  return enrolment;
}

export async function enrolStudent(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  const i = enrolSchema.parse(raw);
  const login = portalLoginSchema.parse(raw);
  if (login.createLogin && login.loginPassword) {
    const pw = passwordSchema.safeParse(login.loginPassword);
    if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { loginPassword: pw.error.issues[0]!.message });
  }
  // Enrolment and (optional) portal login are created atomically: both succeed or neither does.
  return ctx.db(async (tx) => {
    const enrolment = await enrolStudentTx(tx, ctx, i);
    const credentials = login.createLogin ? await createStudentLoginTx(tx, ctx, i.studentId, login.loginEmail, login.loginPassword, { email: login.emailLogin }) : null;
    return { enrolment, credentials };
  }, { timeout: 30_000 });
}

// ───────────── Staff-created portal login ─────────────
export const portalLoginSchema = z.object({
  createLogin: z.boolean().default(false),
  loginEmail: z.string().trim().toLowerCase().email("Enter a valid email for the login").optional().or(z.literal("")),
  loginPassword: z.string().max(100).optional().or(z.literal("")),
  emailLogin: z.boolean().default(true),
});

/** Readable but strong: e.g. "Kite-7342-Moss" (letters + digits, no ambiguous characters). */
export function generateStudentPassword() {
  const words = ["Kite", "Moss", "Lark", "Fern", "Dune", "Cove", "Reed", "Glow", "Pine", "Wren", "Opal", "Sage", "Tide", "Vale", "Bloom", "Echo"];
  const w = () => words[randomInt(words.length)]!;
  return `${w()}-${randomInt(1000, 10000)}-${w()}`;
}

/**
 * Create a portal login for a student with a password chosen (or generated) by staff.
 * Refuses if the student already has a login or the email belongs to an existing account
 * (linking someone else's account would expose this student's records to them).
 */
export async function createStudentLoginTx(tx: Tx, ctx: OrgCtx, studentId: string, emailIn?: string, passwordIn?: string, opts: { email?: boolean } = {}) {
  assertPerm(ctx, "students.manage", "students.logins");
  assertWrite(ctx);
  const s = await tx.student.findFirst({ where: { id: studentId, deletedAt: null, ...studentScope(ctx) } });
  if (!s) throw notFound("Student");
  if (s.userId) throw conflict(`${s.fullName} already has a portal login.`);
  const email = (emailIn || s.email || "").trim().toLowerCase();
  if (!email) throw badRequest("Enter an email address for the student's login", { loginEmail: "Required" });
  if (await tx.user.findUnique({ where: { email } })) {
    throw badRequest("An account with this email already exists. Use a different email, or send a portal invitation from the student's page instead.", { loginEmail: "Already in use" });
  }
  const password = passwordIn || generateStudentPassword();
  const pw = passwordSchema.safeParse(password);
  if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { loginPassword: pw.error.issues[0]!.message });
  const user = await tx.user.create({ data: { email, name: s.fullName, phone: s.phone, passwordHash: await hashPassword(password) } });
  await tx.student.update({ where: { id: s.id }, data: { userId: user.id, portalPasswordEnc: sealStudentPassword(password, s.id), ...(s.email ? {} : { email }) } });
  await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.login_created", entityType: "student", entityId: s.id, summary: `Created portal login for ${s.fullName} (${email})` });
  let emailed = false;
  if (opts.email !== false) {
    // Email only (never SMS/in-app). The dispatcher redacts the password from the stored copy once delivered.
    emailed = (await notify(tx, {
      orgId: ctx.org.id, templateKey: "student.login_created", channels: ["EMAIL"], dedupeKey: `student-login:${user.id}`,
      vars: { org: ctx.org.name, link: `${process.env.APP_URL ?? ""}/login`, email, password },
      recipients: [{ type: "STUDENT", key: s.id, name: s.fullName, email, studentId: s.id }],
      related: { type: "student", id: s.id }, data: { redactPassword: true },
    })) > 0;
  }
  const { emailDeliveryConfigured } = await import("../notify/adapters");
  const { isBlockedEmail } = await import("../notify/dispatcher");
  const emailDelivery: "sent" | "not_configured" | "off" | "blocked" =
    opts.email === false ? "off" : isBlockedEmail(email) ? "blocked" : emailed && emailDeliveryConfigured() ? "sent" : "not_configured";
  return { email, password, name: s.fullName, generated: !passwordIn, emailDelivery };
}

/** Create a portal login for an existing student (outside the enrol window). */
export async function createStudentLogin(ctx: OrgCtx, studentId: string, raw: unknown) {
  const i = z.object({ loginEmail: z.string().trim().toLowerCase().email("Enter a valid email").optional().or(z.literal("")), loginPassword: z.string().max(100).optional().or(z.literal("")), emailLogin: z.boolean().default(true) }).parse(raw);
  return ctx.db((tx) => createStudentLoginTx(tx, ctx, studentId, i.loginEmail || undefined, i.loginPassword || undefined, { email: i.emailLogin }));
}

export const studentPasswordSchema = z.object({
  password: z.string().max(100).optional().or(z.literal("")),
  emailLogin: z.boolean().default(true),
});

type LoginCreds = { email: string; password: string; name: string; generated: boolean; emailDelivery: "sent" | "not_configured" | "off" | "blocked" };

async function loadScopedStudent(ctx: OrgCtx, studentId: string) {
  assertPerm(ctx, "students.manage", "students.logins");
  assertWrite(ctx);
  const s = await ctx.db((tx) => tx.student.findFirst({ where: { id: studentId, deletedAt: null, ...studentScope(ctx) } }));
  if (!s) throw notFound("Student");
  return s;
}

/**
 * Refuse when the login is also used outside this academy's student records (staff member, teacher,
 * Super Admin, or a student of another academy): changing it would hand this academy someone else's account.
 */
async function assertAcademyOwnedLogin(tx: Tx, userId: string, orgId: string) {
  const user = await tx.user.findUnique({ where: { id: userId }, include: { _count: { select: { memberships: true } } } });
  if (!user) throw notFound("Login");
  const [teacher, otherOrgStudents] = await Promise.all([
    tx.teacherProfile.findUnique({ where: { userId }, select: { id: true } }),
    tx.student.count({ where: { userId, organisationId: { not: orgId } } }),
  ]);
  if (user.isSuperAdmin || user._count.memberships > 0 || teacher || otherOrgStudents > 0) {
    throw forbidden("This login is also used outside this academy's student records (as staff, a teacher or a student elsewhere), so only its owner can change it. They can use “Forgot password” on the sign-in page.");
  }
  return user;
}

/** Apply a login email and/or password change for an academy-owned student login. */
async function applyLoginChange(ctx: OrgCtx, s: { id: string; fullName: string; userId: string; email: string | null }, change: { email?: string; password?: string; emailLogin: boolean }) {
  if (change.password) {
    const pw = passwordSchema.safeParse(change.password);
    if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { password: pw.error.issues[0]!.message, newPassword: pw.error.issues[0]!.message });
  }
  const userId = s.userId;
  const result = await asPlatform(async (tx) => {
    const user = await assertAcademyOwnedLogin(tx, userId, ctx.org.id);
    let email = user.email;
    if (change.email && change.email !== user.email.toLowerCase()) {
      const taken = await tx.user.findUnique({ where: { email: change.email }, select: { id: true } });
      if (taken) throw badRequest("Another account already uses this email.", { loginEmail: "Already in use" });
      await tx.user.update({ where: { id: userId }, data: { email: change.email } });
      email = change.email;
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.login_email", entityType: "student", entityId: s.id, summary: `Changed ${s.fullName}'s portal login email`, before: { email: user.email }, after: { email } });
    }
    let emailed = false;
    if (change.password) {
      await tx.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(change.password) } });
      await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      const linked = await tx.student.findMany({ where: { userId, organisationId: ctx.org.id }, select: { id: true } });
      for (const l of linked) await tx.student.update({ where: { id: l.id }, data: { portalPasswordEnc: sealStudentPassword(change.password, l.id) } });
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.password_set", entityType: "student", entityId: s.id, summary: `Set a new portal password for ${s.fullName}` });
      if (change.emailLogin) {
        emailed = (await notify(tx, {
          orgId: ctx.org.id, templateKey: "student.password_changed", channels: ["EMAIL"], dedupeKey: `student-pw:${userId}:${Date.now()}`,
          vars: { org: ctx.org.name, link: `${process.env.APP_URL ?? ""}/login`, email, password: change.password },
          recipients: [{ type: "STUDENT", key: s.id, name: s.fullName, email, studentId: s.id }],
          related: { type: "student", id: s.id }, data: { redactPassword: true },
        })) > 0;
      }
    }
    return { email, emailed };
  });
  const { emailDeliveryConfigured } = await import("../notify/adapters");
  const { isBlockedEmail } = await import("../notify/dispatcher");
  const emailDelivery: LoginCreds["emailDelivery"] =
    !change.emailLogin ? "off" : isBlockedEmail(result.email) ? "blocked" : result.emailed && emailDeliveryConfigured() ? "sent" : "not_configured";
  return { email: result.email, emailDelivery };
}

/** Staff set a new password (blank = generate one). Signs the student out everywhere. */
export async function setStudentPassword(ctx: OrgCtx, studentId: string, raw: unknown): Promise<LoginCreds> {
  const i = studentPasswordSchema.parse(raw);
  const s = await loadScopedStudent(ctx, studentId);
  if (!s.userId) throw conflict(`${s.fullName} doesn't have a portal login yet. Create one first.`);
  const password = i.password || generateStudentPassword();
  const r = await applyLoginChange(ctx, { ...s, userId: s.userId }, { password, emailLogin: i.emailLogin });
  return { email: r.email, password, name: s.fullName, generated: !i.password, emailDelivery: r.emailDelivery };
}

export const studentLoginSchema = z.object({
  loginEmail: z.string().trim().toLowerCase().email("Enter a valid email").optional().or(z.literal("")),
  newPassword: z.string().max(100).optional().or(z.literal("")),
  emailLogin: z.boolean().default(false),
});

/**
 * Edit a student's portal credentials: create the login if there is none, otherwise change the login email
 * and/or password (blank password = keep). Returns the credentials to show when a password was set.
 */
export async function updateStudentLogin(ctx: OrgCtx, studentId: string, raw: unknown): Promise<{ creds: LoginCreds | null; changed: boolean }> {
  const i = studentLoginSchema.parse(raw);
  const s = await loadScopedStudent(ctx, studentId);
  if (!s.userId) {
    if (!i.loginEmail && !i.newPassword) return { creds: null, changed: false };
    const c = await ctx.db((tx) => createStudentLoginTx(tx, ctx, studentId, i.loginEmail || undefined, i.newPassword || undefined, { email: i.emailLogin }));
    return { creds: c, changed: true };
  }
  const userId = s.userId;
  const current = await asPlatform((tx) => tx.user.findUnique({ where: { id: userId }, select: { email: true } }));
  const emailChanged = !!i.loginEmail && i.loginEmail !== current?.email.toLowerCase();
  if (!emailChanged && !i.newPassword) return { creds: null, changed: false };
  const r = await applyLoginChange(ctx, { ...s, userId }, { email: emailChanged ? i.loginEmail : undefined, password: i.newPassword || undefined, emailLogin: i.emailLogin });
  return { creds: i.newPassword ? { email: r.email, password: i.newPassword, name: s.fullName, generated: false, emailDelivery: r.emailDelivery } : null, changed: true };
}

/** Reveal a staff-set password. Audited. Null when none is stored (student changed it themselves, or it predates this feature). */
export async function viewStudentPassword(ctx: OrgCtx, studentId: string) {
  assertPerm(ctx, "students.manage", "students.logins");
  const s = await ctx.db((tx) => tx.student.findFirst({ where: { id: studentId, deletedAt: null, ...studentScope(ctx) } }));
  if (!s) throw notFound("Student");
  if (!s.userId) return { password: null, reason: "NO_LOGIN" as const };
  if (!viewablePasswordsEnabled()) return { password: null, reason: "NOT_CONFIGURED" as const };
  const pw = s.portalPasswordEnc ? openStudentPassword(s.portalPasswordEnc, s.id) : null;
  if (!pw) return { password: null, reason: "NOT_STORED" as const };
  await asPlatform((tx) => audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.password_viewed", entityType: "student", entityId: s.id, summary: `Viewed ${s.fullName}'s portal password` }));
  return { password: pw, reason: null };
}

export async function setEnrolmentStatus(ctx: OrgCtx, enrolmentId: string, status: "ACTIVE" | "ON_HOLD" | "COMPLETED" | "DROPPED" | "CANCELLED", reason?: string) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const e = await tx.enrolment.findFirst({ where: { id: enrolmentId }, include: { student: true, batch: true, payments: { where: { status: "COMPLETED" } } } });
    if (!e) throw notFound("Enrolment");
    if (status === "CANCELLED" && e.payments.length) throw conflict("This enrolment has payments. Refund them, or mark it as Dropped instead.");
    await tx.enrolment.update({ where: { id: e.id }, data: { status, ...(status === "DROPPED" ? { droppedAt: new Date() } : {}), ...(status === "COMPLETED" ? { completedAt: new Date() } : {}) } });
    if (status === "CANCELLED") {
      await tx.feeInvoice.updateMany({ where: { enrolmentId: e.id }, data: { voidedAt: new Date(), status: "VOID" } });
      await reallocate(tx, e.id, ctx.org.timezone);
    }
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "enrolment.status", entityType: "enrolment", entityId: e.id, summary: `${e.student.fullName} in ${e.batch.name}: ${e.status} → ${status}${reason ? ` (${reason})` : ""}` });
  });
}

// ───────────── Portal access & preferences ─────────────
export async function inviteStudentToPortal(ctx: OrgCtx, studentId: string) {
  assertPerm(ctx, "students.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await tx.student.findFirst({ where: { id: studentId, deletedAt: null } });
    if (!s) throw notFound("Student");
    if (!s.email) throw badRequest("Add an email address for this student first.");
    if (s.userId) throw conflict("This student already has portal access.");
    const { token, hash } = createToken();
    await tx.invitation.create({ data: { organisationId: ctx.org.id, kind: "STUDENT", email: s.email, name: s.fullName, studentId: s.id, tokenHash: hash, invitedById: ctx.actor.userId, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
    const link = `${process.env.APP_URL ?? ""}/invite/${token}`;
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "student.invite", channels: ["EMAIL"], dedupeKey: `student-invite:${hash}`,
      vars: { org: ctx.org.name, link }, recipients: [{ type: "STUDENT", key: s.id, name: s.fullName, email: s.email, studentId: s.id }],
    });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "student.invite", entityType: "student", entityId: s.id, summary: `Invited ${s.fullName} to the student portal` });
    return { link };
  });
}

export async function setPreference(tx: Tx, orgId: string, studentId: string, channel: NotificationChannel, category: NotificationCategory, optedIn: boolean) {
  if (category === "ESSENTIAL") throw badRequest("Essential messages (cancellations, receipts) cannot be turned off.");
  await tx.notificationPreference.upsert({
    where: { studentId_channel_category: { studentId, channel, category } },
    update: { optedIn },
    create: { organisationId: orgId, studentId, channel, category, optedIn },
  });
}

export const portalProfileSchema = z.object({
  phone: phone.optional().or(z.literal("")),
  addressLine: optStr(200),
  city: optStr(80),
  state: optStr(80),
  postalCode: optStr(12),
  photoUrl: optStr(500),
});
