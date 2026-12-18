import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/server/web/session";
import { joinTutorClass } from "@/server/marketplace/my-teacher";
import { Button } from "@/components/ui/button";
import { VideoRoom } from "@/components/market/video-room";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join class" };

/** Checks the viewer may join this weekly class now (students after paying), then sends them to the batch video room. */
export default async function MeetClass({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireAuth();
  const r = await joinTutorClass({ ...auth.actor, name: auth.user.name }, id).catch(() => null);
  if (!r) notFound();
  const back = r.role === "TEACHER" ? "/t" : "/learn";
  if (r.ok && "room" in r && r.room) return <VideoRoom title={`${r.cls.subject} class`} roomUrl={r.room.url} token={r.room.token} endsAt={r.room.endsAt.toISOString()} back={back} />;
  if (r.ok) redirect(r.url);
  const msg = r.reason === "cancelled" ? "This class was cancelled."
    : r.reason === "unpaid" ? "Pay ₹100 for this class on your home page first, then join."
    : r.reason === "ended" ? "This class has ended."
    : `You can join from ${r.opens.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} (IST).`;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-xl font-semibold">{r.cls.subject} class</h1>
      <p className="text-muted-foreground">{msg}</p>
      <Button asChild variant="outline"><Link href={back}>Back</Link></Button>
    </div>
  );
}
