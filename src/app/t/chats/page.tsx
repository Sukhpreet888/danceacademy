import Link from "next/link";
import { MessagesSquare, Bot } from "lucide-react";
import { getTeacherPage, userNames } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Student chats" };

export default async function ChatsPage() {
  const { teacher, db } = await getTeacherPage();
  const chats = await db((tx) => tx.postChat.findMany({
    where: { teacherId: teacher.id }, include: { post: { select: { title: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, where: { role: { not: "SYSTEM" } } } },
    orderBy: { lastMessageAt: "desc" }, take: 200,
  }));
  const names = await userNames(chats.map((c) => c.studentUserId));
  return (
    <>
      <PageHeader title="Student chats" description="Questions from students about your classes. The assistant answers first; you can reply or take over." />
      {chats.length === 0 ? <EmptyState title="No chats yet" icon={<MessagesSquare />} /> : (
        <Section flush>
          <ul className="divide-y">
            {chats.map((c) => {
              const unread = (!c.teacherReadAt || c.lastMessageAt > c.teacherReadAt);
              const last = c.messages[0];
              return (
                <li key={c.id}><Link href={`/t/chats/${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-accent/50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm"><span className={unread ? "font-semibold" : "font-medium"}>{names.get(c.studentUserId) ?? "Student"}</span>
                      {c.aiEnabled ? <Badge tone="blue"><Bot className="size-3" /> Assistant on</Badge> : <Badge>You&apos;re replying</Badge>}
                      {unread && <span className="size-2 rounded-full bg-primary" />}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{c.post.title}{last ? ` — ${last.body}` : ""}</div>
                  </div>
                  <div className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(c.lastMessageAt)}</div>
                </Link></li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}
