import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/web/session";
import { teacherForUser } from "@/server/marketplace/service";
import { BecomeTeacherButton } from "@/components/market/post-actions";

export const metadata = { title: "Start teaching" };

export default async function TeachPage() {
  const auth = await getAuth();
  if (!auth) redirect(`/signup/teacher?next=${encodeURIComponent("/t/posts?new=1")}`);
  if (await teacherForUser(auth.user.id)) redirect("/t/posts?new=1");
  return (
    <>
      <h1 className="text-2xl font-semibold">Start teaching</h1>
      <p className="mb-2 mt-1 text-sm text-muted-foreground">Turn on teaching for <b>{auth.user.email}</b> and post your first class. You keep your student chats and classes.</p>
      <ul className="mb-6 list-inside list-disc text-xs text-muted-foreground">
        <li>₹200/month or ₹2,000/year (2 months free). Both include 200 AI-assisted student chats every month (7-day grace to pay).</li>
        <li>Students pay ₹100 per class they join: ₹70 goes to you, ₹30 is the platform fee.</li>
      </ul>
      <BecomeTeacherButton />
      <p className="mt-6 text-center text-sm text-muted-foreground"><Link href="/classes" className="text-primary hover:underline">Back to classes</Link></p>
    </>
  );
}
