import Link from "next/link";
import { MessagesSquare, Wallet, Megaphone, Users } from "lucide-react";
import { getTeacherPage, teacherOverview, userNames } from "@/server/marketplace/pages";
import { EmptyState, Meter, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { PostEditor } from "@/components/market/post-actions";
import { fmtDate, fmtDateTime, formatMoney } from "@/lib/utils";
import { MARKET } from "@/lib/marketplace";
import { aiConfigured } from "@/server/marketplace/ai";

export const metadata = { title: "Teacher dashboard" };

export default async function TeacherHome() {
  const { teacher, db } = await getTeacherPage();
  const { quota, balance } = await teacherOverview(teacher.id);
  const [posts, students, chats] = await db((tx) => Promise.all([
    tx.marketPost.count({ where: { teacherId: teacher.id, status: "PUBLISHED" } }),
    tx.postEnrollment.count({ where: { teacherId: teacher.id, status: { in: ["DUE", "PAID"] } } }),
    tx.postChat.findMany({ where: { teacherId: teacher.id }, include: { post: { select: { title: true } } }, orderBy: { lastMessageAt: "desc" }, take: 6 }),
  ]));
  const names = await userNames(chats.map((c) => c.studentUserId));
  const sub = quota.sub;
  return (
    <>
      <PageHeader title={`Welcome, ${teacher.displayName.split(" ")[0]}`} description="Post classes, answer students and track what you've earned." actions={<PostEditor />} />
      {!aiConfigured() && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          The class assistant isn&apos;t set up on this site yet, so students&apos; questions come to you. Reply from <a href="/t/chats" className="font-medium underline">Student chats</a>.
        </div>
      )}
      {!quota.active && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Your {formatMoney(sub.amount)} {sub.interval === "YEARLY" ? "yearly" : "monthly"} subscription is unpaid and the grace period has ended, so new chats are teacher-only (no assistant). Pay the platform to switch the assistant back on.
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="AI chats this month" value={`${quota.used} / ${sub.chatQuota}`} hint={`${quota.remaining} left · resets ${fmtDate(quota.resetsAt)}`} icon={<MessagesSquare />} href="/t/chats" tone={quota.remaining === 0 ? "red" : quota.remaining < 20 ? "amber" : "default"} />
        <StatCard label="Subscription" value={<StatusBadge status={sub.status} />} hint={`${sub.interval === "YEARLY" ? "Yearly" : "Monthly"} · ${formatMoney(sub.amount)} for ${fmtDate(sub.periodStart, undefined, "d MMM")} – ${fmtDate(sub.periodEnd, undefined, "d MMM yy")}`} href="/t/earnings" />
        <StatCard label="Available balance" value={formatMoney(balance.balance)} hint={`${formatMoney(balance.pending)} pending from unpaid fees`} icon={<Wallet />} tone="green" href="/t/earnings" />
        <StatCard label="Students joined" value={students} hint={`${posts} live class${posts === 1 ? "" : "es"}`} icon={<Users />} />
      </div>
      <div className="mt-3"><Meter value={quota.used} max={sub.chatQuota} /></div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Recent chats" flush actions={<Link href="/t/chats" className="text-xs text-primary hover:underline">All chats</Link>}>
          {chats.length === 0 ? <EmptyState title="No chats yet" description="When a student asks about one of your classes, the chat shows up here." icon={<MessagesSquare />} /> : (
            <ul className="divide-y">{chats.map((c) => (
              <li key={c.id}><Link href={`/t/chats/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-accent/50">
                <div className="min-w-0"><div className="truncate text-sm font-medium">{names.get(c.studentUserId) ?? "Student"}</div><div className="truncate text-xs text-muted-foreground">{c.post.title}</div></div>
                <div className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(c.lastMessageAt)}</div>
              </Link></li>
            ))}</ul>
          )}
        </Section>
        <Section title="How it works">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-2"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" />Post a class with full details. Students find it on the <Link href="/classes" className="text-primary hover:underline">marketplace</Link>.</li>
            <li className="flex gap-2"><MessagesSquare className="mt-0.5 size-4 shrink-0 text-primary" />Each new student chat uses one of your {MARKET.chatQuota} monthly AI chats. The assistant answers from your post; you can reply or take over at any time.</li>
            <li className="flex gap-2"><Wallet className="mt-0.5 size-4 shrink-0 text-primary" />Each student who joins pays {formatMoney(MARKET.classPrice)}: {formatMoney(MARKET.teacherShare)} is yours and {formatMoney(MARKET.platformShare)} is the platform fee.</li>
          </ul>
        </Section>
      </div>
    </>
  );
}
