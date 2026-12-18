import { z } from "zod";
import { asPlatform, prisma } from "../db";
import { audit } from "../audit";
import { badRequest, AppError } from "../errors";
import { createToken, hashPassword, hashToken, verifyPassword } from "../crypto";
import { rateLimit } from "../rate-limit";
import { notify } from "../notify/enqueue";

export const SESSION_TTL_DAYS = 30;
export const passwordSchema = z.string().min(8, "Use at least 8 characters").max(100).regex(/[A-Za-z]/, "Include a letter").regex(/[0-9]/, "Include a number");

/** The Super Admin signs in only at /superadminlogin; everyone else only at the normal sign-in. */
export const SUPER_ADMIN_LOGIN_PATH = "/superadminlogin";
export type LoginPortal = "user" | "superadmin";

export async function login(email: string, password: string, meta: { ip?: string; userAgent?: string }, portal: LoginPortal = "user") {
  const e = email.trim().toLowerCase();
  await rateLimit(`login:ip:${meta.ip ?? "unknown"}`, 30, 15 * 60);
  await rateLimit(`login:email:${e}`, 8, 15 * 60);
  const user = await prisma.user.findUnique({ where: { email: e } });
  const ok = await verifyPassword(password, user?.passwordHash);
  if (!user || !ok) throw new AppError("Invalid email or password", "UNAUTHENTICATED");
  if (user.status !== "ACTIVE") throw new AppError("This account is disabled", "FORBIDDEN");
  // Wrong door: same message as a wrong password, so neither page reveals which accounts are Super Admins.
  if (user.isSuperAdmin !== (portal === "superadmin")) {
    await asPlatform((tx) => audit(tx, { userId: user.id, name: user.name, ip: meta.ip, userAgent: meta.userAgent }, { action: "auth.login_wrong_page", entityType: "user", entityId: user.id, summary: `${user.email} tried to sign in on the ${portal === "superadmin" ? "Super Admin" : "normal"} sign-in page` }));
    throw new AppError("Invalid email or password", "UNAUTHENTICATED");
  }
  return startSession(user, meta);
}

/** Opens a session for a user who has just proved who they are (password or email code). */
export async function startSession<U extends { id: string; name: string; email: string }>(user: U, meta: { ip?: string; userAgent?: string }) {
  const { token, hash } = createToken();
  const session = await prisma.authSession.create({
    data: { userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000), ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) },
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await asPlatform((tx) => audit(tx, { userId: user.id, name: user.name, ip: meta.ip, userAgent: meta.userAgent }, { action: "auth.login", entityType: "user", entityId: user.id, summary: `${user.email} signed in` }));
  return { token, session, user };
}

export async function getSessionByToken(token: string | undefined | null) {
  if (!token) return null;
  const session = await prisma.authSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.status !== "ACTIVE") return null;
  // Sliding activity timestamp (throttled to once per 5 min).
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await prisma.authSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return session;
}

export async function logout(token: string | undefined | null) {
  if (!token) return;
  await prisma.authSession.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeOtherSessions(userId: string, keepSessionId: string) {
  const r = await prisma.authSession.updateMany({ where: { userId, id: { not: keepSessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
  return r.count;
}

/** Always succeeds from the caller's point of view (no user enumeration). */
export async function requestPasswordReset(email: string, meta: { ip?: string }) {
  const e = email.trim().toLowerCase();
  await rateLimit(`reset:ip:${meta.ip ?? "unknown"}`, 10, 15 * 60);
  await rateLimit(`reset:email:${e}`, 3, 15 * 60);
  const user = await prisma.user.findUnique({ where: { email: e } });
  if (!user || user.status !== "ACTIVE") return { link: null };
  const { token, hash } = createToken();
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + 60 * 60_000) } });
  const link = `${process.env.APP_URL ?? ""}/reset-password/${token}`;
  await asPlatform(async (tx) => {
    await notify(tx, { templateKey: "auth.password_reset", channels: ["EMAIL"], dedupeKey: `reset:${hash}`, vars: { link }, recipients: [{ type: "USER", key: user.id, name: user.name, email: user.email, userId: user.id }] });
    await audit(tx, { userId: user.id, name: user.name, ip: meta.ip }, { action: "auth.password_reset_requested", entityType: "user", entityId: user.id });
  });
  return { link: process.env.NODE_ENV === "production" ? null : link };
}

export async function resetPassword(token: string, newPassword: string) {
  const pw = passwordSchema.safeParse(newPassword);
  if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { password: pw.error.issues[0]!.message });
  const rec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!rec || rec.usedAt || rec.expiresAt < new Date()) throw badRequest("This reset link is invalid or has expired.");
  await prisma.$transaction([
    prisma.user.update({ where: { id: rec.userId }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
    prisma.authSession.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await asPlatform((tx) => audit(tx, { userId: rec.userId, name: rec.user.name }, { action: "auth.password_reset", entityType: "user", entityId: rec.userId, summary: "Password reset; all sessions revoked" }));
}

export async function changePassword(userId: string, current: string, next: string, keepSessionId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(current, user.passwordHash))) throw badRequest("Current password is incorrect", { current: "Incorrect" });
  const pw = passwordSchema.safeParse(next);
  if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { next: pw.error.issues[0]!.message });
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } });
  await revokeOtherSessions(userId, keepSessionId);
  await asPlatform((tx) => audit(tx, { userId, name: user.name }, { action: "auth.password_change", entityType: "user", entityId: userId }));
}

