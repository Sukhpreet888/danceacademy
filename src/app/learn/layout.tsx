import { AppShell, type NavSection } from "@/components/app/shell";
import { getLearnerPage } from "@/server/marketplace/pages";
import { inboxFor, switcherFor } from "@/server/web/nav";

export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const { auth } = await getLearnerPage();
  const sections: NavSection[] = [{ items: [
    { href: "/learn", label: "My classes", icon: "LayoutDashboard", exact: true },
    { href: "/learn/calendar", label: "Calendar", icon: "CalendarDays" },
    { href: "/learn/recordings", label: "Recordings", icon: "Video" },
  ] }];
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, "Asia/Kolkata"), switcherFor(auth.user.id, "learn", auth.user.isSuperAdmin)]);
  return (
    <AppShell brand="Nexora Tutors" brandSub="Student" sections={sections} switcher={switcher} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}>
      {children}
    </AppShell>
  );
}
