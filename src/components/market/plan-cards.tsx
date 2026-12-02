import { Check } from "lucide-react";
import { MARKET, PLANS, type PlanInterval } from "@/lib/marketplace";
import { cn, formatMoney } from "@/lib/utils";

const perks = [
  `${MARKET.chatQuota} AI-assisted student chats every month`,
  "Unlimited class posts",
  `Keep ₹${MARKET.teacherShare / 100} of every ₹${MARKET.classPrice / 100} class fee`,
  "Reply to students yourself any time",
];

export function PlanCards({ current, action }: { current?: PlanInterval; action?: (p: PlanInterval) => React.ReactNode }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(Object.keys(PLANS) as PlanInterval[]).map((k) => {
        const p = PLANS[k];
        const monthly = k === "YEARLY" ? Math.round(p.price / 12) : p.price;
        return (
          <div key={k} className={cn("relative flex flex-col rounded-xl border bg-card p-6 shadow-card", current === k && "border-primary ring-1 ring-primary")}>
            {k === "YEARLY" && <span className="absolute -top-2.5 right-4 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">2 months free</span>}
            <div className="text-sm font-medium text-muted-foreground">{p.label}</div>
            <div className="mt-2 flex items-baseline gap-1"><span className="text-3xl font-semibold">{formatMoney(p.price)}</span><span className="text-sm text-muted-foreground">/ {p.per}</span></div>
            <div className="mt-1 text-xs text-muted-foreground">{k === "YEARLY" ? `≈ ${formatMoney(monthly)} a month, billed yearly` : "Billed monthly, cancel any time"}</div>
            <ul className="mt-5 flex flex-1 flex-col gap-2 text-sm">
              {perks.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{x}</li>)}
            </ul>
            {action && <div className="mt-6">{action(k)}</div>}
          </div>
        );
      })}
    </div>
  );
}
