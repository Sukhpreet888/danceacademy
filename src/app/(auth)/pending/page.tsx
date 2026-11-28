import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/server/actions/auth";
export const metadata = { title: "Awaiting approval" };
export default function Page() {
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex size-10 items-center justify-center rounded-full bg-amber-100 text-amber-700"><Clock className="size-5" /></div>
      <h1 className="text-2xl font-semibold">Your organisation is under review</h1>
      <p className="text-sm text-muted-foreground">Thanks for registering! Our team reviews every new organisation to keep the platform safe for students. You&apos;ll get an email as soon as you&apos;re approved — usually within one business day.</p>
      <form action={logoutAction}><Button variant="outline" className="mt-2">Sign out</Button></form>
    </div>
  );
}
