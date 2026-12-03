import Link from "next/link";
import { Megaphone } from "lucide-react";
import { getTeacherPage } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { CopyLink, PostEditor, PostStatusButtons } from "@/components/market/post-actions";
import { StudentsButton } from "@/components/market/students";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "My posts" };

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const isNew = (await searchParams).new === "1";
  const { teacher, db } = await getTeacherPage();
  const posts = await db((tx) => tx.marketPost.findMany({
    where: { teacherId: teacher.id }, orderBy: { createdAt: "desc" },
    include: { _count: { select: { chats: true, enrollments: true } } },
  }));
  return (
    <>
      <PageHeader title="My posts" description="Each post is a class students can ask about and join. Add a timetable and its sessions appear in the calendar." actions={<PostEditor autoOpen={isNew} />} />
      {posts.length === 0 ? <EmptyState title="No classes yet" description="Create your first class post." icon={<Megaphone />} action={<PostEditor />} /> : (
        <Section flush>
          <Table>
            <THead><TR><TH>Class</TH><TH>Status</TH><TH className="text-right">Chats</TH><TH className="text-right">Joined</TH><TH>Price</TH><TH /></TR></THead>
            <TBody>
              {posts.map((p) => (
                <TR key={p.id}>
                  <TD><div className="font-medium">{p.title}</div><div className="text-xs text-muted-foreground">{p.subject ?? "—"} · created {fmtDate(p.createdAt)}</div></TD>
                  <TD><StatusBadge status={p.status} /></TD>
                  <TD className="text-right">{p._count.chats}</TD>
                  <TD className="text-right">{p._count.enrollments}</TD>
                  <TD>{formatMoney(p.price)}</TD>
                  <TD><div className="flex flex-wrap justify-end gap-1">
                    {p.status === "PUBLISHED" && <><Link href={`/classes/${p.id}`} className="inline-flex h-8 items-center px-2 text-sm text-primary hover:underline">View</Link><CopyLink path={`/classes/${p.id}`} /></>}
                    <StudentsButton postId={p.id} />
                    <PostEditor post={p} />
                    <PostStatusButtons id={p.id} status={p.status} />
                  </div></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Section>
      )}
    </>
  );
}
