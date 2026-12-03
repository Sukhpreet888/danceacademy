import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/server/web/session";
import { joinSession } from "@/server/marketplace/sessions";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join class" };

/** Checks the viewer may join right now, then sends them to the video room. */
export default async function Meet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const r = await joinSession({ ...auth.actor, name: auth.user.name }, id).catch(() => null);
  if (!r) notFound();
  if (r.ok) redirect(r.url);
  const back = r.role === "TEACHER" ? "/t/calendar" : "/learn/calendar";
  const msg = r.reason === "cancelled" ? "This class was cancelled."
    : r.reason === "ended" ? "This class has ended."
    : `You can join from ${r.opens.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} (IST).`;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">{r.session.post.title}</h1>
      <p className="text-muted-foreground">{msg}</p>
      <Button asChild variant="outline"><Link href={back}>Back to calendar</Link></Button>
    </div>
  );
}
