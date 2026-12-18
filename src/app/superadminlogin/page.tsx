import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/forms";
import { getAuth, homeFor } from "@/server/web/session";

// The only page where the Super Admin can sign in (the normal sign-in refuses Super Admins).
export const metadata = { title: "Super Admin sign in", robots: { index: false, follow: false } };

export default async function SuperAdminLoginPage() {
  const a = await getAuth();
  if (a?.user.isSuperAdmin) redirect(await homeFor(a.user.id, true));
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-primary/15 via-primary/[0.06] to-background px-6 py-12">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 size-[42rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
      <div className="relative w-full max-w-md rounded-3xl border border-border/60 bg-card p-6 shadow-lg sm:p-8" data-testid="superadmin-login">
        <div className="mb-6 flex items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={28} height={28} className="size-7 rounded-md" />
          Nexora Tutors
        </div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><ShieldCheck className="size-6 text-primary" /> Super Admin</h1>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">Sign in to manage Nexora Tutors.</p>
        <Suspense><LoginForm portal="superadmin" /></Suspense>
        {process.env.NODE_ENV !== "production" && (
          <div className="mt-8 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">Local demo: admin@batchwise.app (<code>Admin@123</code>)</div>
        )}
      </div>
    </div>
  );
}
