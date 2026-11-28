import { Button } from "@/components/ui/button";
import { logoutAction } from "@/server/actions/auth";
export default function Page() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">No workspace yet</h1>
      <p className="text-sm text-muted-foreground">Your account isn&apos;t linked to an organisation or student record. Ask your organisation to invite you, or register your own organisation.</p>
      <form action={logoutAction}><Button variant="outline">Sign out</Button></form>
    </div>
  );
}
