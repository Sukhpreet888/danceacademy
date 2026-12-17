import { cache } from "react";
import { redirect } from "next/navigation";
import { requireAuth } from "../web/session";
import { asPlatform, withScope, type Tx } from "../db";
import { subscriptionFor, teacherBalance } from "./service";

/** Teacher area: the signed-in user's teacher profile (redirects anyone else). */
export const getTeacherPage = cache(async () => {
  const auth = await requireAuth();
  const teacher = await asPlatform((tx) => tx.teacherProfile.findUnique({ where: { userId: auth.user.id } }));
  if (!teacher) redirect("/learn");
  const db = <T,>(fn: (tx: Tx) => Promise<T>) => withScope({ userId: auth.user.id }, fn);
  return { auth, teacher, db };
});

export const teacherOverview = cache(async (teacherId: string) => {
  const [subscription, balance] = await Promise.all([subscriptionFor(teacherId), asPlatform((tx) => teacherBalance(tx, teacherId))]);
  return { subscription, balance };
});

/** Student (learner) area: any signed-in user. */
export const getLearnerPage = cache(async () => {
  const auth = await requireAuth();
  const db = <T,>(fn: (tx: Tx) => Promise<T>) => withScope({ userId: auth.user.id }, fn);
  return { auth, db };
});

/** Display names for a set of user ids (names only; ids come from rows the viewer can already see). */
export async function userNames(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await asPlatform((tx) => tx.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } }));
  return new Map(rows.map((r) => [r.id, r.name]));
}
