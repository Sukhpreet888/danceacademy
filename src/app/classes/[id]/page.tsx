import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, MapPin, MonitorSmartphone } from "lucide-react";
import { asPlatform } from "@/server/db";
import { getAuth } from "@/server/web/session";
import { PublicHeader } from "@/components/market/public-header";
import { AskButton, JoinButton } from "@/components/market/post-actions";
import { Badge } from "@/components/ui/badge";
import { formatMoney, humanize } from "@/lib/utils";
import { readFaqs } from "@/lib/faq";

export const dynamic = "force-dynamic";

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuth();
  const post = await asPlatform((tx) => tx.marketPost.findFirst({ where: { id, status: "PUBLISHED", teacher: { status: "ACTIVE" } }, include: { teacher: true } }));
  if (!post) notFound();
  const own = auth?.user.id === post.teacherUserId;
  const [chat, joined] = auth && !own ? await asPlatform((tx) => Promise.all([
    tx.postChat.findUnique({ where: { postId_studentUserId: { postId: id, studentUserId: auth.user.id } }, select: { id: true } }),
    tx.postEnrollment.findUnique({ where: { postId_studentUserId: { postId: id, studentUserId: auth.user.id } }, select: { id: true } }),
  ])) : [null, null];
  const price = formatMoney(post.price);
  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_300px]">
        <article>
          <Link href="/classes" className="text-sm text-muted-foreground hover:text-foreground">← All classes</Link>
          <div className="mt-4 flex flex-wrap gap-1.5">{post.subject && <Badge>{post.subject}</Badge>}{post.mode && <Badge tone="blue">{humanize(post.mode)}</Badge>}</div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{post.title}</h1>
          {post.summary && <p className="mt-2 text-lg text-muted-foreground">{post.summary}</p>}
          <div className="mt-6 whitespace-pre-wrap leading-relaxed">{post.body}</div>
          {readFaqs(post.faqs).length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">Common questions</h2>
              <div className="mt-3 divide-y rounded-xl border bg-card">
                {readFaqs(post.faqs).map((f, i) => (
                  <details key={i} className="group px-4 py-3">
                    <summary className="cursor-pointer list-none font-medium marker:hidden">{f.q}</summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
        </article>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-xl border bg-card p-5">
            <div className="text-2xl font-semibold">{price}</div>
            <div className="text-xs text-muted-foreground">one-off, to join this class</div>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              {post.schedule && <li className="flex gap-2"><CalendarDays className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{post.schedule}</li>}
              {post.mode && <li className="flex gap-2"><MonitorSmartphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{humanize(post.mode)}</li>}
              {post.location && <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{post.location}</li>}
            </ul>
            {own ? <p className="mt-4 rounded-md bg-muted px-3 py-2 text-sm">This is your class. <Link href="/t/posts" className="text-primary hover:underline">Manage it</Link></p> : (
              <div className="mt-5 flex flex-col gap-2">
                <JoinButton postId={post.id} signedIn={!!auth} joined={!!joined} priceLabel={price} />
                <AskButton postId={post.id} signedIn={!!auth} chatHref={chat ? `/learn/chats/${chat.id}` : null} />
              </div>
            )}
          </div>
          <div className="rounded-xl border bg-card p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Teacher</div>
            <div className="mt-1 font-medium">{post.teacher.displayName}</div>
            {post.teacher.headline && <p className="text-sm text-muted-foreground">{post.teacher.headline}</p>}
            {post.teacher.bio && <p className="mt-2 line-clamp-6 text-sm">{post.teacher.bio}</p>}
          </div>
        </aside>
      </main>
    </div>
  );
}
