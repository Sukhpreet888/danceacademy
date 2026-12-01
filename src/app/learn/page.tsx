import Link from "next/link";
import { MessagesSquare, Store } from "lucide-react";
import { getLearnerPage } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, fmtDateTime, formatMoney } from "@/lib/utils";

export const metadata = { title: "My classes" };

export default async function LearnHome() {
  const { auth, db } = await getLearnerPage();
  const [joined, chats] = await db((tx) => Promise.all([
    tx.postEnrollment.findMany({ where: { studentUserId: auth.user.id }, include: { post: { include: { teacher: { select: { displayName: true } } } } }, orderBy: { createdAt: "desc" } }),
    tx.postChat.findMany({ where: { studentUserId: auth.user.id }, include: { post: { include: { teacher: { select: { displayName: true } } } } }, orderBy: { lastMessageAt: "desc" }, take: 100 }),
  ]));
  const due = joined.filter((j) => j.status === "DUE").reduce((a, j) => a + j.price, 0);
  return (
    <>
      <PageHeader title={`Hi ${auth.user.name.split(" ")[0]} 👋`} description="Your classes, chats with teachers and class fees." actions={<Button asChild><Link href="/classes"><Store className="size-4" /> Find classes</Link></Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Classes joined" value={joined.length} />
        <StatCard label="Open chats" value={chats.length} icon={<MessagesSquare />} />
        <StatCard label="Fees due" value={formatMoney(due)} tone={due ? "amber" : "green"} hint={due ? "Pay your teacher as agreed; the platform marks it paid" : "All paid up"} />
      </div>
      <Section title="Chats" className="mt-6" flush>
        {chats.length === 0 ? <EmptyState title="No chats yet" description="Open a class and tap “Ask a question”." icon={<MessagesSquare />} /> : (
          <ul className="divide-y">{chats.map((c) => {
            const unread = (!c.studentReadAt || c.lastMessageAt > c.studentReadAt);
            return (
              <li key={c.id}><Link href={`/learn/chats/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-accent/50">
                <div className="min-w-0"><div className={`truncate text-sm ${unread ? "font-semibold" : "font-medium"}`}>{c.post.title}</div><div className="text-xs text-muted-foreground">{c.post.teacher.displayName}</div></div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">{unread && <span className="size-2 rounded-full bg-primary" />}{fmtDateTime(c.lastMessageAt)}</div>
              </Link></li>
            );
          })}</ul>
        )}
      </Section>
      <Section title="Classes joined" className="mt-6" flush>
        {joined.length === 0 ? <EmptyState title="You haven't joined a class yet" /> : (
          <Table>
            <THead><TR><TH>Class</TH><TH>Teacher</TH><TH>Joined</TH><TH className="text-right">Fee</TH><TH>Status</TH></TR></THead>
            <TBody>{joined.map((j) => (
              <TR key={j.id}><TD><Link href={`/classes/${j.postId}`} className="font-medium hover:underline">{j.post.title}</Link>{j.post.schedule && <div className="text-xs text-muted-foreground">{j.post.schedule}</div>}</TD>
                <TD>{j.post.teacher.displayName}</TD><TD>{fmtDate(j.createdAt)}</TD><TD className="text-right">{formatMoney(j.price)}</TD><TD><StatusBadge status={j.status} /></TD></TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
