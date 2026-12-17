import { z } from "zod";
import { randomInt } from "node:crypto";
import { asPlatform } from "../db";
import { audit } from "../audit";
import { AppError, badRequest } from "../errors";
import { hashPassword, hashToken, safeEqual } from "../crypto";
import { passwordSchema } from "../services/auth";
import { rateLimit } from "../rate-limit";
import { emailDeliveryConfigured, getAdapter } from "../notify/adapters";
import { normalizeIndianPhone } from "@/lib/tutoring";

/** How long an email code stays valid, wrong tries allowed per code, and codes per email per hour. */
export const OTP = { ttlMinutes: 10, maxAttempts: 5, maxSendsPerHour: 5 } as const;

const phone = (label: string) =>
  z.string().trim().min(1, `Enter ${label}`).transform((v, ctx) => {
    const p = normalizeIndianPhone(v);
    if (!p) { ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number" }); return z.NEVER; }
    return p;
  });

export const studentSignupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: phone("your phone number"),
  parentPhone: phone("your parent's phone number"),
  password: passwordSchema,
});

/** The email code is only asked for once real email delivery (Gmail SMTP) is set up; until then students sign up directly. */
export function emailCodeRequired() {
  return emailDeliveryConfigured();
}

function codeHash(email: string, code: string) {
  return hashToken(`${email.toLowerCase()}:${code}`);
}
function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

async function sendCode(email: string, name: string, code: string) {
  try {
    await getAdapter("EMAIL").send({
      channel: "EMAIL",
      to: email,
      subject: `${code} is your Nexora Tutors code`,
      body: `Hi ${name},\n\nYour Nexora Tutors sign-up code is ${code}.\nIt works for ${OTP.ttlMinutes} minutes.\n\nIf you didn't try to sign up, you can ignore this email.`,
    });
  } catch {
    throw new AppError("We couldn't send the email. Check the address and try again.", "BAD_REQUEST");
  }
}

async function emailTaken(email: string) {
  return asPlatform(async (tx) => !!(await tx.user.findUnique({ where: { email }, select: { id: true } })));
}

/**
 * Step 1 of student sign-up. With email delivery set up, stores the details and emails a 6-digit code
 * (returns { needsCode: true }). Without it, creates the account straight away (returns the user).
 */
export async function startStudentSignup(raw: unknown, meta: { ip?: string }) {
  await rateLimit(`signup:${meta.ip ?? "unknown"}`, 10, 3600);
  const i = studentSignupSchema.parse(raw);
  if (await emailTaken(i.email)) throw badRequest("An account with this email already exists. Sign in instead.", { email: "Already registered" });
  const passwordHash = await hashPassword(i.password);

  if (!emailCodeRequired()) {
    const user = await asPlatform(async (tx) => {
      const u = await tx.user.create({ data: { email: i.email, name: i.name, phone: i.phone, parentPhone: i.parentPhone, passwordHash } });
      await audit(tx, { userId: u.id, name: u.name, ip: meta.ip }, { action: "learner.signup", entityType: "user", entityId: u.id, summary: `${u.name} signed up as a student` });
      return u;
    });
    return { needsCode: false as const, user };
  }

  await rateLimit(`otp:send:${i.email}`, OTP.maxSendsPerHour, 3600);
  const code = newCode();
  const data = {
    name: i.name, phone: i.phone, parentPhone: i.parentPhone, passwordHash,
    codeHash: codeHash(i.email, code), attempts: 0, expiresAt: new Date(Date.now() + OTP.ttlMinutes * 60_000),
  };
  await asPlatform((tx) => tx.signupCode.upsert({ where: { email: i.email }, create: { email: i.email, ...data }, update: { ...data, sends: { increment: 1 } } }));
  await sendCode(i.email, i.name, code);
  return { needsCode: true as const, email: i.email };
}

/** Sends a fresh code for a sign-up that is waiting. */
export async function resendStudentCode(rawEmail: unknown, meta: { ip?: string }) {
  const email = z.string().trim().toLowerCase().email().parse(rawEmail);
  await rateLimit(`otp:resend:${meta.ip ?? "unknown"}`, 20, 3600);
  const row = await asPlatform((tx) => tx.signupCode.findUnique({ where: { email } }));
  if (!row) throw badRequest("Please fill in the sign-up form again.");
  await rateLimit(`otp:send:${email}`, OTP.maxSendsPerHour, 3600);
  const code = newCode();
  await asPlatform((tx) => tx.signupCode.update({
    where: { email },
    data: { codeHash: codeHash(email, code), attempts: 0, expiresAt: new Date(Date.now() + OTP.ttlMinutes * 60_000), sends: { increment: 1 } },
  }));
  await sendCode(email, row.name, code);
  return { email };
}

/** Step 2: checks the code and creates the student account (email marked as verified). */
export async function verifyStudentSignup(raw: unknown, meta: { ip?: string }) {
  const i = z.object({
    email: z.string().trim().toLowerCase().email(),
    code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email"),
  }).parse(raw);
  await rateLimit(`otp:verify:${meta.ip ?? "unknown"}`, 30, 3600);
  const row = await asPlatform((tx) => tx.signupCode.findUnique({ where: { email: i.email } }));
  if (!row) throw badRequest("Please fill in the sign-up form again.");
  if (row.expiresAt < new Date()) throw badRequest("This code has expired. Send a new code.", { code: "Expired" });
  if (row.attempts >= OTP.maxAttempts) throw badRequest("Too many wrong tries. Send a new code.", { code: "Too many tries" });
  if (!safeEqual(row.codeHash, codeHash(i.email, i.code))) {
    // Counted in its own transaction so the count survives the error below.
    await asPlatform((tx) => tx.signupCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } }));
    const left = OTP.maxAttempts - row.attempts - 1;
    throw badRequest(left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Send a new code.", { code: "Wrong code" });
  }
  return asPlatform(async (tx) => {
    // Delete first: if two requests race with the right code, only one finds the row.
    const gone = await tx.signupCode.deleteMany({ where: { id: row.id } });
    if (gone.count === 0) throw badRequest("Please fill in the sign-up form again.");
    if (await tx.user.findUnique({ where: { email: i.email }, select: { id: true } })) throw badRequest("An account with this email already exists. Sign in instead.");
    const user = await tx.user.create({
      data: { email: i.email, name: row.name, phone: row.phone, parentPhone: row.parentPhone, passwordHash: row.passwordHash, emailVerifiedAt: new Date() },
    });
    await audit(tx, { userId: user.id, name: user.name, ip: meta.ip }, { action: "learner.signup", entityType: "user", entityId: user.id, summary: `${user.name} signed up as a student (email confirmed)` });
    return user;
  });
}

/** Removes sign-ups that were never finished (called by the daily cron). */
export async function purgeStaleSignupCodes(olderThanHours = 24) {
  return asPlatform((tx) => tx.signupCode.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - olderThanHours * 3_600_000) } } }));
}
