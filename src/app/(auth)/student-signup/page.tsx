import Link from "next/link";
import { asPlatform } from "@/server/db";
import { StudentSignupForm } from "@/components/auth/student-signup-form";

export const metadata = { title: "Create your student login" };

export default async function StudentSignupPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org: slug } = await searchParams;
  const org = slug ? await asPlatform((tx) => tx.organisation.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null }, select: { slug: true, name: true } })) : null;
  const academies = org ? [] : await asPlatform((tx) => tx.organisation.findMany({
    where: { status: "ACTIVE", deletedAt: null, settings: { publicProfileEnabled: true } }, select: { slug: true, name: true }, orderBy: { name: "asc" },
  }));
  return (
    <>
      <h1 className="text-2xl font-semibold">Create your student login</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        {org ? <>For students of <b className="text-foreground">{org.name}</b>. </> : null}
        Enter the email and phone number your academy has on file, then choose a password.
      </p>
      <StudentSignupForm slug={org?.slug} academies={academies} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have a login? <Link href={org ? `/login/${org.slug}` : "/login"} className="text-primary hover:underline">Sign in</Link>
      </p>
      <p className="mt-2 text-center text-xs text-muted-foreground">Not registered with an academy yet? Ask them to add you as a student first.</p>
    </>
  );
}
