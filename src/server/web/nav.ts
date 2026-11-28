import type { NavSection } from "@/components/app/shell";
import type { OrgCtx } from "../context";
import { asPlatform, withScope } from "../db";
import { fmtDateTime } from "@/lib/utils";

export function isStaffMode(ctx: OrgCtx) {
  return ctx.assignedBatchIds !== null;
}

export function orgNav(ctx: OrgCtx, counts: { pendingDemos: number }): NavSection[] {
  const b = `/o/${ctx.org.slug}`;
  const p = (k: Parameters<typeof ctx.perms.has>[0]) => ctx.perms.has(k);
  if (isStaffMode(ctx)) {
    return [
      { items: [
        { href: b, label: "My Dashboard", icon: "LayoutDashboard", exact: true },
        { href: `${b}/batches`, label: "My Batches", icon: "Layers" },
        { href: `${b}/students`, label: "My Students", icon: "GraduationCap" },
        { href: `${b}/calendar`, label: "My Calendar", icon: "CalendarDays" },
        { href: `${b}/attendance`, label: "Attendance", icon: "ClipboardCheck" },
        { href: `${b}/demos`, label: "Demo Classes", icon: "CalendarCheck2", badge: counts.pendingDemos },
        { href: `${b}/notifications`, label: "Notifications", icon: "Bell" },
      ] },
      ...(p("fees.view") || p("reports.view") ? [{ title: "More", items: [
        ...(p("fees.view") ? [{ href: `${b}/fees`, label: "Fees & Payments", icon: "Wallet" as const }] : []),
        ...(p("reports.view") ? [{ href: `${b}/reports`, label: "Reports", icon: "BarChart3" as const }] : []),
      ] }] : []),
    ];
  }
  return [
    { items: [
      { href: b, label: "Dashboard", icon: "LayoutDashboard", exact: true },
      { href: `${b}/calendar`, label: "Calendar", icon: "CalendarDays" },
    ] },
    { title: "Academics", items: [
      ...(p("services.view") ? [{ href: `${b}/services`, label: "Services", icon: "BookOpen" as const }] : []),
      { href: `${b}/batches`, label: "Batches", icon: "Layers" as const },
      { href: `${b}/students`, label: "Students", icon: "GraduationCap" as const },
      ...(p("staff.view") ? [{ href: `${b}/staff`, label: "Staff", icon: "Users" as const }] : []),
      ...(p("demos.view_all") ? [{ href: `${b}/demos`, label: "Demo Bookings", icon: "CalendarCheck2" as const, badge: counts.pendingDemos }] : []),
      { href: `${b}/attendance`, label: "Attendance", icon: "ClipboardCheck" as const },
    ] },
    { title: "Business", items: [
      ...(p("fees.view") ? [{ href: `${b}/fees`, label: "Fees & Payments", icon: "Wallet" as const }] : []),
      { href: `${b}/notifications`, label: "Notifications", icon: "Bell" as const },
      ...(p("reports.view") ? [{ href: `${b}/reports`, label: "Reports", icon: "BarChart3" as const }] : []),
      ...(p("org.settings") || p("staff.manage") || p("notifications.templates") ? [{ href: `${b}/settings`, label: "Settings", icon: "Settings" as const }] : []),
    ] },
  ];
}

export async function inboxFor(userId: string, tz: string) {
  const items = await withScope({ userId }, (tx) =>
    tx.notification.findMany({ where: { recipientUserId: userId, channel: "IN_APP" }, orderBy: { createdAt: "desc" }, take: 12 }),
  );
  return items.map((n) => ({ id: n.id, subject: n.subject, body: n.body, createdAt: fmtDateTime(n.createdAt, tz), readAt: n.readAt?.toISOString() ?? null }));
}

export async function switcherFor(userId: string, currentSlug: string | null, isSuperAdmin: boolean) {
  // Filtered strictly by the signed-in user id; platform scope needed to join org-scoped roles.
  const [members, students] = await asPlatform((tx) => Promise.all([
    tx.organisationMember.findMany({ where: { userId, status: "ACTIVE" }, include: { organisation: true, role: true } }),
    tx.student.count({ where: { userId, deletedAt: null } }),
  ]));
  const out = members
    .filter((m) => !m.organisation.deletedAt && m.organisation.status === "ACTIVE")
    .map((m) => ({ label: m.organisation.name, href: `/o/${m.organisation.slug}`, sub: m.role.name, current: m.organisation.slug === currentSlug }));
  if (isSuperAdmin) out.unshift({ label: "Platform Admin", href: "/admin", sub: "Super Admin", current: currentSlug === null });
  if (students) out.push({ label: "Student portal", href: "/portal", sub: "My classes & fees", current: false });
  return out;
}
