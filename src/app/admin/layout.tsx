import { AppShell, type NavSection } from "@/components/app/shell";
import { requireSuperAdmin } from "@/server/web/session";
import { inboxFor, switcherFor } from "@/server/web/nav";
import { asPlatform } from "@/server/db";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireSuperAdmin();
  const pending = await asPlatform((tx) => tx.affiliate.count({ where: { status: "PENDING" } }));
  const sections: NavSection[] = [
    { title: "Marketplace", items: [
      { href: "/admin", label: "Teachers & earnings", icon: "Store", exact: true },
      { href: "/admin/affiliates", label: "Affiliates", icon: "Handshake", badge: pending },
      { href: "/admin/recordings", label: "Recordings", icon: "Video" },
    ] },
    { title: "Platform", items: [
      { href: "/admin/audit", label: "Audit logs", icon: "ScrollText" },
      { href: "/admin/settings", label: "Settings & jobs", icon: "Settings" },
    ] },
  ];
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, "Asia/Kolkata"), switcherFor(auth.user.id, "admin", true)]);
  return (
    <AppShell brand="Nexora Tutors" brandSub="Super Admin" sections={sections} switcher={switcher} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}>
      {children}
    </AppShell>
  );
}
