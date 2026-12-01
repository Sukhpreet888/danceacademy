import { AppShell, type NavSection } from "@/components/app/shell";
import { getLearnerPage } from "@/server/marketplace/pages";
import { inboxFor } from "@/server/web/nav";

export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const { auth, db } = await getLearnerPage();
  const chats = await db((tx) => tx.postChat.findMany({ where: { studentUserId: auth.user.id }, select: { lastMessageAt: true, studentReadAt: true }, take: 500 }));
  const unread = chats.filter((c) => !c.studentReadAt || c.lastMessageAt > c.studentReadAt).length;
  const sections: NavSection[] = [{ items: [
    { href: "/learn", label: "My classes & chats", icon: "LayoutDashboard", exact: true, badge: unread },
    { href: "/classes", label: "Find classes", icon: "Store" },
  ] }];
  const inbox = await inboxFor(auth.user.id, "Asia/Kolkata");
  return (
    <AppShell brand="Batchwise" brandSub="Student" sections={sections} switcher={[]} user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }} inbox={inbox}>
      {children}
    </AppShell>
  );
}
