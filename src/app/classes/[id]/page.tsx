import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, MapPin, MonitorSmartphone } from "lucide-react";
import { asPlatform } from "@/server/db";
import { getAuth } from "@/server/web/session";
import { PublicHeader } from "@/components/market/public-header";
import { JoinButton } from "@/components/market/post-actions";
import { Badge } from "@/components/ui/badge";
import { formatMoney, humanize } from "@/lib/utils";
import { readFaqs } from "@/lib/faq";
import { upiLink } from "@/server/marketplace/payments";
import { PayFeeButton } from "@/components/market/payments";

export const dynamic = "force-dynamic";

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuth();
  const post = await asPlatform((tx) => tx.marketPost.findFirst({ where: { id, status: "PUBLISHED", teacher: { status: "ACTIVE" } }, include: { teacher: true } }));
  if (!post) notFound();
  const own = auth?.user.id === post.teacherUserId;
  const joined = auth && !own ? await asPlatform((tx) =>
    tx.postEnrollment.findUnique({ where: { postId_studentUserId: { postId: id, studentUserId: auth.user.id } }, select: { id: true, status: true, price: true, proofSubmittedAt: true } }),
  ) : null;
  const price = formatMoney(post.price);
  const qr = post.teacher.paymentQrUrl ? { qrUrl: post.teacher.paymentQrUrl, upiId: post.teacher.paymentUpi ?? "", payee: post.teacher.displayName } : null;
  const live = joined && joined.status !== "REFUNDED";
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
                {qr || live ? <JoinButton postId={post.id} signedIn={!!auth} joined={!!live} priceLabel={price} payByQr={!!qr} />
                  : <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Joining opens once the teacher finishes setting up payments. Please check back soon.</p>}
                {live && joined.status === "DUE" && (qr ? (
                  <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    {joined.proofSubmittedAt ? "Payment sent — waiting for your teacher to confirm." : `Pay ${formatMoney(joined.price)} to ${post.teacher.displayName} by UPI and upload the screenshot.`}
                    <div className="mt-2"><PayFeeButton enrollmentId={joined.id} to={qr} amountLabel={formatMoney(joined.price)} upiHref={upiLink(qr, joined.price, post.title)} classTitle={post.title} submitted={!!joined.proofSubmittedAt} /></div>
                  </div>
                ) : <p className="text-xs text-muted-foreground">{formatMoney(joined.price)} due — pay your teacher as agreed.</p>)}
                {live && joined.status === "PAID" && <p className="text-xs text-emerald-700 dark:text-emerald-300">Fee paid ✓</p>}
                {live && joined.status === "WAIVED" && <p className="text-xs text-emerald-700 dark:text-emerald-300">No fee for you ✓</p>}
              </div>
            )}
          </div>
          <div className="rounded-xl border bg-card p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Teacher</div>
            <div className="mt-1 font-medium">{post.teacher.displayName}</div>
            {post.teacher.headline && <p className="text-sm text-muted-foreground">{post.teacher.headline}</p>}
            {post.teacher.bio && <p className="mt-2 line-clamp-6 text-sm">{post.teacher.bio}</p>}
            {(post.teacher.boards.length > 0 || post.teacher.batchSize) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {post.teacher.boards.map((b) => <Badge key={b} tone="blue">{b}</Badge>)}
                {post.teacher.batchSize && <Badge>Up to {post.teacher.batchSize} per batch</Badge>}
              </div>
            )}
            <Link href={`/teachers/${post.teacher.slug}`} className="mt-3 inline-block text-sm text-primary hover:underline">View teacher profile →</Link>
          </div>
        </aside>
      </main>
    </div>
  );
}
