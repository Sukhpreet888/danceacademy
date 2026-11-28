import { asPlatform } from "@/server/db";
import { PageHeader } from "@/components/app/page";
import { PlanDialog } from "@/components/admin/dialogs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/utils";

export const metadata = { title: "Plans" };

export default async function PlansPage() {
  const plans = await asPlatform((tx) => tx.plan.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { organisations: { where: { deletedAt: null } } } } } }));
  return (
    <>
      <PageHeader title="Subscription plans & access" description="Plan limits are enforced when organisations add students, staff and batches." actions={<PlanDialog />} />
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id} className="flex flex-col p-5">
            <div className="flex items-center justify-between"><h3 className="font-semibold">{p.name}</h3>{p.isActive ? <Badge tone="green">Available</Badge> : <Badge>Hidden</Badge>}</div>
            <div className="mt-2 text-2xl font-semibold">{p.priceMonthly ? formatMoney(p.priceMonthly) : "Free"}<span className="text-sm font-normal text-muted-foreground">{p.priceMonthly ? " /month" : ""}</span></div>
            <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
            <ul className="mt-4 flex flex-col gap-1 text-sm">
              <li>Up to <b>{p.maxStudents}</b> students</li><li>Up to <b>{p.maxStaff}</b> staff</li><li>Up to <b>{p.maxBatches}</b> active batches</li>
              {p.features.map((f) => <li key={f} className="text-muted-foreground">✓ {f}</li>)}
            </ul>
            <div className="mt-auto flex items-center justify-between pt-5"><span className="text-xs text-muted-foreground">{p._count.organisations} organisations</span><PlanDialog id={p.id} initial={{ ...p, priceMonthly: String(p.priceMonthly / 100), features: p.features.join("\n"), description: p.description ?? "" }} /></div>
          </Card>
        ))}
      </div>
    </>
  );
}
