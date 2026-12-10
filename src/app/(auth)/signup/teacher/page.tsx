import Link from "next/link";
import { Suspense } from "react";
import { SignupForm } from "@/components/market/signup-forms";

export const metadata = { title: "Teacher sign-up" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Teach on Nexora Tutors</h1>
      <p className="mb-2 mt-1 text-sm text-muted-foreground">Post classes, chat with students, and get paid for every student who joins.</p>
      <ul className="mb-6 list-inside list-disc text-xs text-muted-foreground">
        <li>₹200/month or ₹2,000/year (2 months free). Both include 200 AI-assisted student chats every month (7-day grace to pay).</li>
        <li>Students pay ₹100 per class they join: ₹70 goes to you, ₹30 is the platform fee.</li>
      </ul>
      <Suspense><SignupForm kind="teacher" /></Suspense>
      <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="text-primary hover:underline">Sign in</Link></p>
    </>
  );
}
