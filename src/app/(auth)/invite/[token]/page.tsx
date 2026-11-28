import Link from "next/link";
import { InviteForm } from "@/components/auth/forms";
import { getInvitation } from "@/server/services/staff";
export const metadata = { title: "Accept invitation" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await getInvitation(token);
  if (!r) return (
    <>
      <h1 className="text-2xl font-semibold">Invitation unavailable</h1>
      <p className="mt-2 text-sm text-muted-foreground">This invitation link is invalid, already used or has expired. Ask your organisation to send a new one.</p>
      <Link href="/login" className="mt-6 text-sm text-primary hover:underline">Go to sign in</Link>
    </>
  );
  return (
    <>
      <h1 className="text-2xl font-semibold">Join {r.inv.organisation.name}</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        {r.inv.kind === "STAFF" ? <>You&apos;ve been invited as <b>{r.inv.role?.name}</b>.</> : <>Set up your student portal to see classes, fees and receipts.</>}
      </p>
      <InviteForm token={token} email={r.inv.email} name={r.inv.name ?? ""} hasAccount={r.hasAccount} />
    </>
  );
}
