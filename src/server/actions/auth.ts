"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { run } from "../web/action";
import { getAuth, getRequestMeta, homeFor, SESSION_COOKIE } from "../web/session";
import * as authSvc from "../services/auth";
import { registerOrganisation } from "../services/orgs";
import { acceptInvitation } from "../services/staff";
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

export async function loginAction(input: { email: string; password: string; next?: string }) {
  const res = await run(async () => {
    const meta = await getRequestMeta();
    const { token, user } = await authSvc.login(input.email, input.password, meta);
    await setSessionCookie(token);
    return { to: safeNext(input.next) ?? (await homeFor(user.id, user.isSuperAdmin)) };
  });
  return res;
}

export async function logoutAction() {
  const c = await cookies();
  await authSvc.logout(c.get(SESSION_COOKIE)?.value);
  c.delete(SESSION_COOKIE);
  redirect("/login");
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

export async function registerOrgAction(input: Record<string, unknown>) {
  return run(async () => {
    const meta = await getRequestMeta();
    await rateLimit(`register:${meta.ip}`, 5, 3600);
    const { user } = await registerOrganisation(input, meta);
    const { token } = await authSvc.login(user.email, String(input.password), meta);
    await setSessionCookie(token);
    return { to: "/pending" };
  });
}

export async function acceptInviteAction(input: { token: string; name?: string; password?: string }) {
  return run(async () => {
    const meta = await getRequestMeta();
    await rateLimit(`invite:${meta.ip}`, 20, 3600);
    const { user, kind, orgSlug } = await acceptInvitation(input.token, input);
    const current = await getAuth();
    if (!current || current.user.id !== user.id) {
      if (!input.password) return { to: `/login?next=${encodeURIComponent(kind === "STAFF" ? `/o/${orgSlug}` : "/portal")}` };
      const { token } = await authSvc.login(user.email, input.password, meta);
      await setSessionCookie(token);
    }
    return { to: kind === "STAFF" ? `/o/${orgSlug}` : "/portal" };
  });
}

export async function changePasswordAction(input: { current: string; next: string }) {
  return run(async () => {
    const a = await getAuth();
    if (!a) throw new Error("Not signed in");
    await authSvc.changePassword(a.user.id, input.current, input.next, a.session.id);
  }, "Password changed. Other sessions were signed out.");
}

export async function updateProfileAction(input: { name: string; phone?: string; avatarUrl?: string }) {
  return run(async () => {
    const a = await getAuth();
    if (!a) throw new Error("Not signed in");
    const name = input.name.trim();
    if (name.length < 2 || name.length > 100) throw new Error("Enter your name");
    await prisma.user.update({ where: { id: a.user.id }, data: { name, phone: input.phone?.trim() || null, avatarUrl: input.avatarUrl || null } });
    await asPlatform((tx) => audit(tx, a.actor, { orgId: null, action: "user.profile", entityType: "user", entityId: a.user.id }));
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

export async function studentSignupAction(input: Record<string, unknown>) {
  return run(async () => {
    const meta = await getRequestMeta();
    const { studentSelfSignup } = await import("../services/student-signup");
    const { email } = await studentSelfSignup(input, meta);
    const { token } = await authSvc.login(email, String(input.password ?? ""), meta);
    await setSessionCookie(token);
    return { to: "/portal" };
  });
}
