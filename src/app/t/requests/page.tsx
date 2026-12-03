import { Search, Users } from "lucide-react";
import { getTeacherPage } from "@/server/marketplace/pages";
import { openRequests } from "@/server/marketplace/requests";
import { EmptyState, PageHeader } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { RespondButton } from "@/components/market/requests";
import { fmtDate, humanize } from "@/lib/utils";

export const metadata = { title: "Posts by students" };

export default async function PostsByStudents({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { auth, teacher, db } = await getTeacherPage();
  const q = ((await searchParams).q ?? "").trim();
  const [list, posts] = await Promise.all([
    openRequests(auth.actor, q),
    db((tx) => tx.marketPost.findMany({ where: { teacherId: teacher.id, status: "PUBLISHED" }, select: { id: true, title: true }, orderBy: { createdAt: "desc" } })),
  ]);
  return (
    <>
      <PageHeader title="Posts by students" description="Students describe the teacher or class they need. Reply with one of your classes — they're notified and can ask you questions or join." />
      <form className="relative mb-4 max-w-md">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder="Search by subject, area or keyword" className="pl-9" />
      </form>
      {list.length === 0 ? (
        <EmptyState icon={<Users />} title={q ? "No posts match your search" : "No student posts right now"} description="When students post what they're looking for, it shows up here." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {list.map((r) => (
            <div key={r.id} className="flex flex-col rounded-xl border bg-card p-5">
              <div className="flex flex-wrap gap-1.5">
                {r.subject && <Badge>{r.subject}</Badge>}
                {r.mode && <Badge tone="blue">{r.mode === "EITHER" ? "Online or in person" : humanize(r.mode)}</Badge>}
                {r.mine && <Badge tone="green">You replied</Badge>}
              </div>
              <h2 className="mt-2 font-semibold leading-snug">{r.title}</h2>
              <div className="text-xs text-muted-foreground">{r.student} · posted {fmtDate(r.createdAt)}{r.location ? ` · ${r.location}` : ""}</div>
              <p className="mt-3 line-clamp-6 flex-1 whitespace-pre-wrap text-sm">{r.details}</p>
              {(r.schedule || r.budget) && <p className="mt-2 text-sm text-muted-foreground">{[r.schedule && `When: ${r.schedule}`, r.budget && `Budget: ${r.budget}`].filter(Boolean).join(" · ")}</p>}
              <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
                <span className="text-xs text-muted-foreground">{r.responseCount ? `${r.responseCount} teacher${r.responseCount === 1 ? "" : "s"} replied` : "No replies yet"}</span>
                <RespondButton requestId={r.id} posts={posts} mine={r.mine ? { postId: r.mine.postId, message: r.mine.message } : null} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
