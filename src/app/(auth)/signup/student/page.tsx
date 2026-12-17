import Link from "next/link";
import { Suspense } from "react";
import { SignupForm } from "@/components/market/signup-forms";
import { emailCodeRequired } from "@/server/marketplace/student-signup";

export const dynamic = "force-dynamic";

export const metadata = { title: "Student sign-up" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Join as a student</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">{emailCodeRequired() ? "We'll email you a 6-digit code to confirm your address." : "Add your phone and your parent's phone so teachers' updates reach the family."}</p>
      <Suspense><SignupForm kind="student" /></Suspense>
      <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="text-primary hover:underline">Sign in</Link></p>
    </>
  );
}
