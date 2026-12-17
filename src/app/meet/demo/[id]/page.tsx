import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/server/web/session";
import { joinDemo } from "@/server/marketplace/demos";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join demo" };

/** Checks the viewer may join the demo right now, then sends them to its video room. */
export default async function MeetDemo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const r = await joinDemo({ ...auth.actor, name: auth.user.name }, id).catch(() => null);
  if (!r) notFound();
  if (r.ok) redirect(r.url);
  const back = r.role === "TEACHER" ? "/t" : "/learn";
  const msg = r.reason === "cancelled" ? "This demo was cancelled."
    : r.reason === "ended" ? "This demo has ended."
    : `You can join from ${r.opens.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} (IST).`;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">{r.demo.subject} demo class</h1>
      <p className="text-muted-foreground">{msg}</p>
      <Button asChild variant="outline"><Link href={back}>Back</Link></Button>
    </div>
  );
}
