import Link from "next/link";
import { Suspense } from "react";
import { SignupForm } from "@/components/market/signup-forms";

export const metadata = { title: "Student sign-up" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Join as a student</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Ask teachers about their classes and join the ones you like (₹100 per class).</p>
      <Suspense><SignupForm kind="student" /></Suspense>
      <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="text-primary hover:underline">Sign in</Link></p>
    </>
  );
}
