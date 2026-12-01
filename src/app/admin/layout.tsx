import { AppShell, type NavSection } from "@/components/app/shell";
import { requireSuperAdmin } from "@/server/web/session";
import { inboxFor, switcherFor } from "@/server/web/nav";
import { asPlatform } from "@/server/db";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireSuperAdmin();
  const pending = await asPlatform((tx) => tx.organisation.count({ where: { status: "PENDING", deletedAt: null } }));
  const sections: NavSection[] = [
    { items: [{ href: "/admin", label: "Dashboard", icon: "LayoutDashboard", exact: true }, { href: "/admin/calendar", label: "Calendar", icon: "CalendarDays" }] },
    { title: "Network", items: [
      { href: "/admin/organisations", label: "Organisations", icon: "Building2", badge: pending },
      { href: "/admin/plans", label: "Plans & access", icon: "Package" },
      { href: "/admin/demos", label: "Demo bookings", icon: "CalendarCheck2" },
      { href: "/admin/payments", label: "Payments", icon: "CreditCard" },
    ] },
    { title: "Marketplace", items: [
      { href: "/admin/marketplace", label: "Teachers & earnings", icon: "Store" },
    ] },
    { title: "Platform", items: [
      { href: "/admin/announcements", label: "Announcements", icon: "Megaphone" },
      { href: "/admin/templates", label: "Notification templates", icon: "FileText" },
      { href: "/admin/audit", label: "Audit logs", icon: "ScrollText" },
      { href: "/admin/settings", label: "Settings & jobs", icon: "Settings" },
    ] },
  ];
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, "Asia/Kolkata"), switcherFor(auth.user.id, null, true)]);
  return (
    <AppShell brand="Batchwise" brandSub="Super Admin" sections={sections} switcher={switcher} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}>
      {children}
    </AppShell>
  );
}
