import { AppShell, type NavSection } from "@/components/app/shell";
import { getTeacherPage } from "@/server/marketplace/pages";
import { inboxFor, switcherFor } from "@/server/web/nav";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const { auth, teacher, db } = await getTeacherPage();
  const chats = await db((tx) => tx.postChat.findMany({ where: { teacherId: teacher.id }, select: { lastMessageAt: true, teacherReadAt: true }, take: 500 }));
  const unread = chats.filter((c) => !c.teacherReadAt || c.lastMessageAt > c.teacherReadAt).length;
  const sections: NavSection[] = [
    { items: [
      { href: "/t", label: "Dashboard", icon: "LayoutDashboard", exact: true },
      { href: "/t/posts", label: "My posts", icon: "Megaphone" },
      { href: "/t/calendar", label: "Calendar", icon: "CalendarDays" },
      { href: "/t/chats", label: "Student chats", icon: "MessagesSquare", badge: unread },
      { href: "/t/requests", label: "Posts by students", icon: "GraduationCap" },
      { href: "/t/earnings", label: "Earnings & billing", icon: "Wallet" },
      { href: "/t/profile", label: "Profile", icon: "UserRound" },
    ] },
    { title: "Marketplace", items: [{ href: "/classes", label: "Browse classes", icon: "Store" }] },
  ];
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, "Asia/Kolkata"), switcherFor(auth.user.id, "teach", auth.user.isSuperAdmin)]);
  return (
    <AppShell brand={teacher.displayName} brandSub="Teacher" sections={sections} switcher={switcher} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}
      banner={teacher.status === "SUSPENDED" ? <div className="bg-red-600 px-4 py-2 text-center text-sm text-white">Your teacher account is suspended. Your classes are hidden. Contact support.</div> : undefined}>
      {children}
    </AppShell>
  );
}
