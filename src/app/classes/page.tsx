import Link from "next/link";
import { ClipboardList, Plus, Search } from "lucide-react";
import { asPlatform } from "@/server/db";
import { PublicHeader } from "@/components/market/public-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { postClassHref } from "@/server/marketplace/post-link";
import { getAuth } from "@/server/web/session";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/app/page";
import { formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Classes" };
export const dynamic = "force-dynamic";

export default async function ClassesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const term = q.trim().slice(0, 80);
  const postHref = await postClassHref();
  // Signed-out visitors create a free student account first, then land on the form.
  const reqHref = (await getAuth()) ? "/learn/requests?new=1" : `/signup/student?next=${encodeURIComponent("/learn/requests?new=1")}`;
  const posts = await asPlatform((tx) => tx.marketPost.findMany({
    where: {
      status: "PUBLISHED", teacher: { status: "ACTIVE" },
      ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { subject: { contains: term, mode: "insensitive" } }, { summary: { contains: term, mode: "insensitive" } }, { teacher: { displayName: { contains: term, mode: "insensitive" } } }] } : {}),
    },
    include: { teacher: { select: { displayName: true, headline: true } } },
    orderBy: { publishedAt: "desc" },
    take: 60,
  }));
  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Find a class</h1>
            <p className="mt-1 text-muted-foreground">Ask the teacher anything before you join. Every class is ₹100 to join.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href={reqHref}><ClipboardList className="size-4" /> Post a requirement</Link></Button>
            <Button asChild><Link href={postHref}><Plus className="size-4" /> Post a class</Link></Button>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
          <span><b>Can&apos;t find the right class?</b> Post what you need — level, timings, area — and teachers will reply with a class that fits.</span>
          <Link href={reqHref} className="font-medium text-primary hover:underline">Post a requirement →</Link>
        </div>
        <form className="relative mt-6 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input name="q" defaultValue={term} placeholder="Search by subject, title or teacher" className="pl-9" />
        </form>
        {posts.length === 0 ? <div className="mt-10"><EmptyState title={term ? "No classes match your search" : "No classes yet"} description="Post a requirement and teachers will reply with a class that fits." action={<Button asChild variant="outline"><Link href={reqHref}><ClipboardList className="size-4" /> Post a requirement</Link></Button>} /></div> : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <Link key={p.id} href={`/classes/${p.id}`} className="flex flex-col rounded-xl border bg-card p-5 transition-shadow hover:shadow-md">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {p.subject && <Badge>{p.subject}</Badge>}
                  {p.mode && <Badge tone="blue">{humanize(p.mode)}</Badge>}
                </div>
                <div className="font-semibold leading-snug">{p.title}</div>
                <p className="mt-1 line-clamp-2 flex-1 text-sm text-muted-foreground">{p.summary || p.body}</p>
                <div className="mt-4 flex items-center justify-between text-sm">
                  <span className="truncate text-muted-foreground">{p.teacher.displayName}</span>
                  <span className="font-semibold">{formatMoney(p.price)}</span>
                </div>
                {p.schedule && <div className="mt-1 truncate text-xs text-muted-foreground">{p.schedule}</div>}
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
