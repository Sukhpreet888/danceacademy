import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/forms";
import { getAuth, homeFor } from "@/server/web/session";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  const a = await getAuth();
  if (a) redirect(await homeFor(a.user.id, a.user.isSuperAdmin));
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome back</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Sign in to your academy, staff or student account.</p>
      <Suspense><LoginForm /></Suspense>
      <p className="mt-6 text-center text-sm text-muted-foreground">Student at an academy? <Link href="/student-signup" className="text-primary hover:underline">Create your student login</Link></p>
      <p className="mt-2 text-center text-sm text-muted-foreground">New here? <Link href="/signup" className="text-primary hover:underline">Create an account</Link> as a teacher, student or academy.</p>
      {process.env.NODE_ENV !== "production" && (
        <div className="mt-8 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">Demo accounts (password <code>Password1</code>)</div>
          admin@batchwise.app (<code>Admin@123</code>) · owner@brightacademy.in · claire@brightacademy.in · priya@brightacademy.in · kavya@brightacademy.in · student@example.com
        </div>
      )}
    </>
  );
}
