import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionByToken } from "../services/auth";
import type { Actor } from "../context";
import { AppError } from "../errors";
import { asPlatform } from "../db";

export const SESSION_COOKIE = "bw_session";

export const getRequestMeta = cache(async () => {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim(),
    userAgent: h.get("user-agent") ?? undefined,
  };
});

export const getAuth = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await getSessionByToken(token);
  if (!session) return null;
  const meta = await getRequestMeta();
  const actor: Actor = { userId: session.user.id, name: session.user.name, email: session.user.email, isSuperAdmin: session.user.isSuperAdmin, ip: meta.ip, userAgent: meta.userAgent };
  return { session, user: session.user, actor };
});

export async function requireAuth() {
  const a = await getAuth();
  if (!a) redirect("/login");
  return a;
}

export async function requireSuperAdmin() {
  const a = await getAuth();
  if (!a) redirect("/superadminlogin");
  if (!a.user.isSuperAdmin) redirect("/");
  return a;
}

/** Throwing variant for server actions (no redirects). */
export async function actionAuth() {
  const a = await getAuth();
  if (!a) throw new AppError("Your session has expired. Please sign in again.", "UNAUTHENTICATED");
  return a;
}

/** Where should this user land after signing in? */
export async function homeFor(userId: string, isSuperAdmin: boolean) {
  if (isSuperAdmin) return "/admin";
  const teacher = await asPlatform((tx) => tx.teacherProfile.findUnique({ where: { userId }, select: { id: true } }));
  return teacher ? "/t" : "/learn";
}
