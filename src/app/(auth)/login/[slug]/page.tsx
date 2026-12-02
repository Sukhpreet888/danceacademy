import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/forms";
import { asPlatform } from "@/server/db";
import { getAuth, homeFor } from "@/server/web/session";

async function getOrg(slug: string) {
  return asPlatform((tx) => tx.organisation.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null }, select: { slug: true, name: true, logoUrl: true } }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrg((await params).slug);
  return { title: org ? `Sign in · ${org.name}` : "Sign in" };
}

export default async function OrgLoginPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await getOrg(slug);
  if (!org) notFound();
  const a = await getAuth();
  if (a) redirect(await homeFor(a.user.id, a.user.isSuperAdmin));
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        {org.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={org.logoUrl} alt="" className="size-10 rounded-xl object-cover" />
        ) : (
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 font-semibold text-primary">{org.name[0]}</div>
        )}
        <div className="font-medium">{org.name}</div>
      </div>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Students and staff of {org.name}.</p>
      <Suspense><LoginForm /></Suspense>
      <div className="mt-6 rounded-lg border bg-muted/40 p-4 text-sm">
        <div className="font-medium">New student?</div>
        <p className="mt-0.5 text-muted-foreground">Create your own login using the email and phone number {org.name} has on file.</p>
        <Link href={`/student-signup?org=${org.slug}`} className="mt-2 inline-block font-medium text-primary hover:underline">Create your student login →</Link>
      </div>
    </>
  );
}
