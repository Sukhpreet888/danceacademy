import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/market/public-header";
import { PlanCards } from "@/components/market/plan-cards";
import { MARKET } from "@/lib/marketplace";

export const metadata = { title: "Pricing" };

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <PublicHeader />
      <div className="mx-auto max-w-3xl px-6 py-14">
        <h1 className="text-center text-3xl font-semibold">Simple pricing for teachers</h1>
        <p className="mb-10 mt-2 text-center text-muted-foreground">Same plan, two ways to pay. Switch any time from Earnings &amp; billing.</p>
        <PlanCards action={(k) => <Button asChild className="w-full" variant={k === "YEARLY" ? "default" : "outline"}><Link href={`/signup/teacher?plan=${k}`}>Choose {k === "YEARLY" ? "yearly" : "monthly"}</Link></Button>} />
        <div className="mt-10 grid gap-4 text-sm sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4"><div className="font-medium">Students</div><p className="mt-1 text-muted-foreground">Free to browse and chat. ₹{MARKET.classPrice / 100} per class joined.</p></div>
          <div className="rounded-xl border bg-card p-4"><div className="font-medium">Your share</div><p className="mt-1 text-muted-foreground">₹{MARKET.teacherShare / 100} of every ₹{MARKET.classPrice / 100}; ₹{MARKET.platformShare / 100} platform fee.</p></div>
          <div className="rounded-xl border bg-card p-4"><div className="font-medium">Grace period</div><p className="mt-1 text-muted-foreground">The assistant stays on for {MARKET.graceDays} days while a new period is unpaid.</p></div>
        </div>
      </div>
    </div>
  );
}
