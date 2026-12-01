import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionByToken } from "../services/auth";
import { buildOrgCtx, type Actor, type OrgCtx } from "../context";
import { AppError } from "../errors";
import { asPlatform, withScope, type Tx } from "../db";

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
  const a = await requireAuth();
  if (!a.user.isSuperAdmin) redirect("/");
  return a;
}

/** Throwing variant for server actions (no redirects). */
export async function actionAuth() {
  const a = await getAuth();
  if (!a) throw new AppError("Your session has expired. Please sign in again.", "UNAUTHENTICATED");
  return a;
}

async function resolveOrgCtx(slug: string, mode: "page" | "action"): Promise<OrgCtx> {
  const auth = mode === "page" ? await requireAuth() : await actionAuth();
  const org = await asPlatform((tx) => tx.organisation.findFirst({ where: { slug, deletedAt: null }, select: { id: true } }));
  if (!org) {
    if (mode === "page") redirect("/");
    throw new AppError("Organisation not found", "NOT_FOUND");
  }
  const support = auth.user.isSuperAdmin && auth.session.supportOrgId === org.id ? (auth.session.supportMode as "READ_ONLY" | "SUPPORT") : null;
  try {
    return await buildOrgCtx({ id: org.id }, auth.actor, { supportMode: support });
  } catch (e) {
    if (mode === "page") {
      if (auth.user.isSuperAdmin) redirect(`/admin/organisations/${org.id}?support=1`);
      if (e instanceof AppError && /awaiting approval|not active/.test(e.message)) redirect("/pending");
      redirect("/");
    }
    throw e;
  }
}

export const getOrgCtx = cache((slug: string) => resolveOrgCtx(slug, "page"));
export const actionOrgCtx = (slug: string) => resolveOrgCtx(slug, "action");

/** Student portal: the signed-in user's linked student record(s). */
export const getPortal = cache(async () => {
  const auth = await requireAuth();
  const studentIdParam = (await cookies()).get("bw_student")?.value;
  const students = await withScope({ userId: auth.user.id }, (tx) =>
    tx.student.findMany({ where: { userId: auth.user.id, deletedAt: null }, include: { organisation: { select: { id: true, name: true, slug: true, timezone: true, logoUrl: true } } } }),
  );
  if (!students.length) redirect("/");
  const current = students.find((s) => s.id === studentIdParam) ?? students[0]!;
  const db = <T,>(fn: (tx: Tx) => Promise<T>) => withScope({ orgId: current.organisationId, userId: auth.user.id, studentId: current.id }, fn);
  return { auth, students, student: current, org: current.organisation, db };
});

/** Where should this user land after signing in? */
export async function homeFor(userId: string, isSuperAdmin: boolean) {
  if (isSuperAdmin) return "/admin";
  const [members, students] = await withScope({ userId }, (tx) =>
    Promise.all([
      tx.organisationMember.findMany({ where: { userId, status: "ACTIVE" }, include: { organisation: { select: { slug: true, status: true, deletedAt: true } } } }),
      tx.student.count({ where: { userId, deletedAt: null } }),
    ]),
  );
  const live = members.filter((m) => !m.organisation.deletedAt);
  const active = live.find((m) => m.organisation.status === "ACTIVE");
  if (active) return `/o/${active.organisation.slug}`;
  if (live.some((m) => m.organisation.status === "PENDING")) return "/pending";
  const teacher = await asPlatform((tx) => tx.teacherProfile.findUnique({ where: { userId }, select: { id: true } }));
  if (teacher) return "/t";
  if (students) return "/portal";
  // Everyone else is a marketplace student.
  return "/learn";
}
