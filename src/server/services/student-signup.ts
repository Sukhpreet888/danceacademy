import { z } from "zod";
import { asPlatform } from "../db";
import { audit } from "../audit";
import { badRequest, conflict, notFound } from "../errors";
import { hashPassword, verifyPassword } from "../crypto";
import { rateLimit } from "../rate-limit";
import { passwordSchema } from "./auth";

export const studentSignupSchema = z.object({
  slug: z.string().trim().min(1, "Choose your academy"),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z.string().trim().min(7, "Enter your phone number").max(20),
  password: z.string().max(100),
});

const NO_MATCH =
  "We couldn't find a student at this academy with that email and phone number. Use the email and phone the academy has on file, or ask them to update your details.";

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").slice(-10);

/**
 * A student creates their own portal login. They prove who they are with the email AND phone
 * (their own or a guardian's) that the academy has on their record, then choose a password.
 * If an account with that email already exists, its current password is required to link it.
 */
export async function studentSelfSignup(raw: unknown, meta: { ip?: string; userAgent?: string }) {
  const i = studentSignupSchema.parse(raw);
  await rateLimit(`student-signup:ip:${meta.ip ?? "unknown"}`, 20, 3600);
  await rateLimit(`student-signup:${i.slug}:${i.email}`, 6, 3600);
  const phone = digits(i.phone);
  if (phone.length < 7) throw badRequest("Enter a valid phone number", { phone: "Invalid" });

  return asPlatform(async (tx) => {
    const org = await tx.organisation.findFirst({ where: { slug: i.slug, status: "ACTIVE", deletedAt: null }, select: { id: true, name: true, slug: true } });
    if (!org) throw notFound("Academy");
    const candidates = await tx.student.findMany({
      where: { organisationId: org.id, deletedAt: null, email: { equals: i.email, mode: "insensitive" } },
      include: { guardians: { select: { phone: true } } },
    });
    const s = candidates.find((c) => [c.phone, ...c.guardians.map((g) => g.phone)].some((p) => p && digits(p) === phone));
    if (!s) throw badRequest(NO_MATCH);
    if (s.userId) throw conflict("You already have a login for this academy. Sign in, or use “Forgot password?” if you can't remember it.");

    const existing = await tx.user.findUnique({ where: { email: i.email } });
    let userId: string;
    if (existing) {
      // Linking an existing account: only its owner (who knows the password) may do it.
      if (!(await verifyPassword(i.password, existing.passwordHash))) {
        throw badRequest("You already have a Batchwise account with this email. Enter that account's password to link it, or reset it with “Forgot password?”.", { password: "Incorrect password for your existing account" });
      }
      if (existing.status !== "ACTIVE") throw badRequest("This account is disabled.");
      userId = existing.id;
    } else {
      const pw = passwordSchema.safeParse(i.password);
      if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { password: pw.error.issues[0]!.message });
      const user = await tx.user.create({ data: { email: i.email, name: s.fullName, phone: s.phone, passwordHash: await hashPassword(i.password) } });
      userId = user.id;
    }
    await tx.student.update({ where: { id: s.id }, data: { userId } });
    await audit(tx, { userId, name: s.fullName, ip: meta.ip, userAgent: meta.userAgent }, {
      orgId: org.id, action: "student.self_signup", entityType: "student", entityId: s.id, summary: `${s.fullName} created their student portal login`,
    });
    return { email: i.email, org };
  });
}
