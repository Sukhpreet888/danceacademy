"use server";
import { normalizeIndianPhone } from "@/lib/tutoring";
import { badRequest } from "../errors";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { run } from "../web/action";
import { getAuth, getRequestMeta, homeFor, SESSION_COOKIE } from "../web/session";
import * as authSvc from "../services/auth";
import { asPlatform, prisma } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: authSvc.SESSION_TTL_DAYS * 86400,
  });
}

function safeNext(next?: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export async function loginAction(input: { email: string; password: string; next?: string; portal?: authSvc.LoginPortal }) {
  const res = await run(async () => {
    const meta = await getRequestMeta();
    const { token, user } = await authSvc.login(input.email, input.password, meta, input.portal === "superadmin" ? "superadmin" : "user");
    await setSessionCookie(token);
    return { to: safeNext(input.next) ?? (await homeFor(user.id, user.isSuperAdmin)) };
  });
  return res;
}

export async function logoutAction() {
  const c = await cookies();
  const admin = (await getAuth())?.user.isSuperAdmin;
  await authSvc.logout(c.get(SESSION_COOKIE)?.value);
  c.delete(SESSION_COOKIE);
  redirect(admin ? authSvc.SUPER_ADMIN_LOGIN_PATH : "/login");
}

export async function forgotPasswordAction(input: { email: string }) {
  return run(async () => {
    const meta = await getRequestMeta();
    const r = await authSvc.requestPasswordReset(input.email, meta);
    return { devLink: r.link };
  }, "If an account exists for that email, a reset link is on its way.");
}

export async function resetPasswordAction(input: { token: string; password: string }) {
  return run(() => authSvc.resetPassword(input.token, input.password), "Password updated. Please sign in.");
}

export async function changePasswordAction(input: { current: string; next: string }) {
  return run(async () => {
    const a = await getAuth();
    if (!a) throw new Error("Not signed in");
    await authSvc.changePassword(a.user.id, input.current, input.next, a.session.id);
  }, "Password changed. Other sessions were signed out.");
}

export async function updateProfileAction(input: { name: string; phone?: string; parentPhone?: string; avatarUrl?: string }) {
  return run(async () => {
    const a = await getAuth();
    if (!a) throw new Error("Not signed in");
    const name = input.name.trim();
    if (name.length < 2 || name.length > 100) throw new Error("Enter your name");
    const tidy = (v: string | undefined, field: string) => {
      if (!v?.trim()) return null;
      const p = normalizeIndianPhone(v);
      if (!p) throw badRequest("Enter a 10-digit Indian mobile number", { [field]: "Enter a 10-digit Indian mobile number" });
      return p;
    };
    // Phones saved before 17 Dec may be in any format: keep them as they are unless they change.
    const phone = input.phone?.trim() === (a.user.phone ?? "") ? a.user.phone : tidy(input.phone, "phone");
    const parentPhone = input.parentPhone === undefined ? a.user.parentPhone : tidy(input.parentPhone, "parentPhone");
    await prisma.user.update({ where: { id: a.user.id }, data: { name, phone, parentPhone, avatarUrl: input.avatarUrl || null } });
    await asPlatform((tx) => audit(tx, a.actor, { action: "user.profile", entityType: "user", entityId: a.user.id }));
  }, "Profile saved");
}

export async function revokeSessionsAction() {
  return run(async () => {
    const a = await getAuth();
    if (!a) throw new Error("Not signed in");
    return authSvc.revokeOtherSessions(a.user.id, a.session.id);
  }, "Signed out of all other devices");
}

export async function markNotificationsReadAction(ids?: string[]) {
  return run(async () => {
    const a = await getAuth();
    if (!a) return;
    const { withScope } = await import("../db");
    await withScope({ userId: a.user.id }, (tx) => tx.notification.updateMany({ where: { recipientUserId: a.user.id, channel: "IN_APP", readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } }));
  });
}
