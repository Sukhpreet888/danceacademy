import { AppShell, type NavSection } from "@/components/app/shell";
import { requireAuth } from "@/server/web/session";
import { inboxFor, switcherFor } from "@/server/web/nav";

export default async function AffiliateLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAuth();
  const sections: NavSection[] = [
    { items: [{ href: "/affiliate", label: "Referrals & earnings", icon: "Handshake", exact: true }] },
    { title: "Marketplace", items: [{ href: "/classes", label: "Browse classes", icon: "Store" }] },
  ];
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, "Asia/Kolkata"), switcherFor(auth.user.id, "affiliate", auth.user.isSuperAdmin)]);
  return (
    <AppShell brand="Nexora Tutors" brandSub="Affiliate" sections={sections} switcher={switcher} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}>
      {children}
    </AppShell>
  );
}
