import { asPlatform, withScope } from "../db";
import { fmtDateTime } from "@/lib/utils";

export async function inboxFor(userId: string, tz: string) {
  const items = await withScope({ userId }, (tx) =>
    tx.notification.findMany({ where: { recipientUserId: userId, channel: "IN_APP" }, orderBy: { createdAt: "desc" }, take: 12 }),
  );
  return items.map((n) => ({ id: n.id, subject: n.subject, body: n.body, createdAt: fmtDateTime(n.createdAt, tz), readAt: n.readAt?.toISOString() ?? null }));
}

export type Area = "admin" | "teach" | "learn" | "affiliate";

/** The areas this user can switch between (Super Admin, teaching, learning, affiliate). */
export async function switcherFor(userId: string, current: Area, isSuperAdmin: boolean) {
  const [teacher, affiliate] = await asPlatform((tx) => Promise.all([
    tx.teacherProfile.findUnique({ where: { userId }, select: { id: true } }),
    tx.affiliate.findUnique({ where: { userId }, select: { status: true } }),
  ]));
  const out: { label: string; href: string; sub: string; current: boolean }[] = [];
  if (isSuperAdmin) out.push({ label: "Platform Admin", href: "/admin", sub: "Super Admin", current: current === "admin" });
  if (teacher) out.push({ label: "Teaching", href: "/t", sub: "My classes & chats", current: current === "teach" });
  out.push({ label: "Learning", href: "/learn", sub: "Classes I joined", current: current === "learn" });
  out.push({ label: "Affiliate", href: "/affiliate", sub: affiliate ? `Referrals & earnings` : "Earn by referring teachers", current: current === "affiliate" });
  return out;
}
