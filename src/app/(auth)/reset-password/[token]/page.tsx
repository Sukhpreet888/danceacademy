import { ResetForm } from "@/components/auth/forms";
export const metadata = { title: "Choose a new password" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">You&apos;ll be signed out of all other devices.</p>
      <ResetForm token={token} />
    </>
  );
}
