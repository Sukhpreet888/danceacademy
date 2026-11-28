import { AppShell, type NavSection } from "@/components/app/shell";
import { getPortal } from "@/server/web/session";
import { fmtDateTime } from "@/lib/utils";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const p = await getPortal();
  const inbox = await p.db((tx) => tx.notification.findMany({ where: { studentId: p.student.id, channel: "IN_APP", recipientType: "STUDENT" }, orderBy: { createdAt: "desc" }, take: 10 }));
  const sections: NavSection[] = [{ items: [
    { href: "/portal", label: "My Dashboard", icon: "LayoutDashboard", exact: true },
    { href: "/portal/classes", label: "My Classes", icon: "CalendarDays" },
    { href: "/portal/fees", label: "My Fees", icon: "Wallet" },
    { href: "/portal/payments", label: "Payment History", icon: "Receipt" },
    { href: "/portal/demos", label: "Demo Bookings", icon: "CalendarCheck2" },
    { href: "/portal/notifications", label: "Notifications", icon: "Bell", badge: inbox.filter((n) => !n.readAt).length },
    { href: "/portal/profile", label: "Profile", icon: "UserRound" },
  ] }];
  const switcher = p.students.map((s) => ({ label: s.organisation.name, sub: `${s.fullName} · ${s.studentCode}`, href: `/portal/switch/${s.id}`, current: s.id === p.student.id }));
  return (
    <AppShell brand={p.org.name} brandSub="Student portal" logoUrl={p.org.logoUrl} sections={sections} switcher={switcher}
      user={{ name: p.auth.user.name, email: p.auth.user.email, avatarUrl: p.student.photoUrl }}
      inbox={inbox.map((n) => ({ id: n.id, subject: n.subject, body: n.body, createdAt: fmtDateTime(n.createdAt, p.org.timezone), readAt: n.readAt?.toISOString() ?? null }))} inboxHref="/portal/notifications">
      {children}
    </AppShell>
  );
}
