import Link from "next/link";
import { Handshake, Link2, Wallet, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/market/public-header";
import { MARKET, PLANS } from "@/lib/marketplace";
import { formatMoney } from "@/lib/utils";
import { getAuth } from "@/server/web/session";

export const metadata = { title: "Affiliate programme" };

export default async function AffiliatesPage() {
  const auth = await getAuth();
  const rate = MARKET.affiliateRateBps / 100;
  const steps = [
    { icon: Handshake, title: "Apply", text: "Tell us how you'll reach teachers. We review every application." },
    { icon: Link2, title: "Share your link", text: `Once approved you get a personal link. Teachers who sign up through it (within ${MARKET.referralCookieDays} days) are yours.` },
    { icon: Wallet, title: `Earn ${rate}% for ${MARKET.affiliateMonths} months`, text: `Every subscription payment from a teacher you referred earns you ${rate}% for their first ${MARKET.affiliateMonths} months.` },
  ];
  return (
    <div className="min-h-screen bg-muted/30">
      <PublicHeader />
      <div className="mx-auto max-w-4xl px-6 py-14">
        <h1 className="text-center text-3xl font-semibold sm:text-4xl">Earn by bringing teachers to Batchwise</h1>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted-foreground">Know tutors, coaches or studios? Refer them and earn {rate}% of what they pay us for a full year.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg"><Link href={auth ? "/affiliate" : `/signup/student?next=${encodeURIComponent("/affiliate")}`}>{auth ? "Apply now" : "Create an account to apply"}</Link></Button>
          {!auth && <Button asChild size="lg" variant="outline"><Link href={`/login?next=${encodeURIComponent("/affiliate")}`}>Sign in</Link></Button>}
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {steps.map((s) => (
            <div key={s.title} className="rounded-xl border bg-card p-5 shadow-card"><s.icon className="size-5 text-primary" /><div className="mt-3 font-medium">{s.title}</div><p className="mt-1 text-sm text-muted-foreground">{s.text}</p></div>
          ))}
        </div>
        <div className="mt-10 rounded-xl border bg-card p-6 text-sm">
          <div className="font-medium">What one referral is worth</div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            <li>Teacher on the monthly plan: {formatMoney(Math.round(PLANS.MONTHLY.price * MARKET.affiliateRateBps / 10000))} a month → up to {formatMoney(Math.round(PLANS.MONTHLY.price * MARKET.affiliateRateBps / 10000) * 12)} in the first year.</li>
            <li>Teacher on the yearly plan: {formatMoney(Math.round(PLANS.YEARLY.price * MARKET.affiliateRateBps / 10000))} when they pay for the year.</li>
          </ul>
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Commission is earned when the teacher&apos;s payment is confirmed. You can&apos;t refer yourself. Payouts are made by bank transfer or UPI.</p>
        </div>
      </div>
    </div>
  );
}
