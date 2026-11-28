import Link from "next/link";
import { Building2, GraduationCap, Users, BookOpen, Layers, Wallet, CalendarCheck2, AlertCircle } from "lucide-react";
import { platformStats } from "@/server/queries/admin";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { BarSeries } from "@/components/app/charts";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtDay, formatMoney, pct } from "@/lib/utils";

export const metadata = { title: "Platform dashboard" };

export default async function AdminHome() {
  const s = await platformStats();
  const pending = s.byStatus.PENDING ?? 0;
  const demoTotal = Object.values(s.demos).reduce((a, b) => a + b, 0);
  return (
    <>
      <PageHeader title="Platform overview" description="All affiliate organisations at a glance." actions={pending > 0 && <Button asChild size="sm"><Link href="/admin/organisations?status=PENDING">Review {pending} pending registration{pending > 1 ? "s" : ""}</Link></Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Organisations" value={s.orgs} hint={`${s.byStatus.ACTIVE ?? 0} active · ${pending} pending · ${s.byStatus.SUSPENDED ?? 0} suspended`} icon={<Building2 />} href="/admin/organisations" />
        <StatCard label="Students" value={s.students} icon={<GraduationCap />} />
        <StatCard label="Staff" value={s.staff} icon={<Users />} />
        <StatCard label="Services / batches" value={`${s.services} / ${s.batches}`} icon={<Layers />} />
        <StatCard label="Fees processed (all time)" value={formatMoney(s.revenue)} tone="green" icon={<Wallet />} href="/admin/payments" />
        <StatCard label="Last 30 days" value={formatMoney(s.monthRev)} tone="green" />
        <StatCard label="Overdue across network" value={formatMoney(s.overdue)} tone="red" icon={<AlertCircle />} />
        <StatCard label="Demo bookings" value={demoTotal} hint={`${pct(s.demos.COMPLETED ?? 0, (s.demos.COMPLETED ?? 0) + (s.demos.NO_SHOW ?? 0))}% attended`} icon={<CalendarCheck2 />} href="/admin/demos" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Section title="Fee collections across the network" description="Net, last 6 months" className="lg:col-span-2">
          {s.monthly.length ? <BarSeries data={s.monthly.map((m) => ({ month: fmtDay(new Date(m.month + "-01T00:00:00Z"), "MMM yy"), amount: m.amount / 100 }))} x="month" y="amount" format="money" /> : <EmptyState title="No payments yet" />}
        </Section>
        <Section title="Recently joined" flush>
          <ul className="divide-y">
            {s.recentOrgs.map((o) => (
              <li key={o.id}><Link href={`/admin/organisations/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-muted/40"><span className="min-w-0"><span className="block truncate text-sm font-medium">{o.name}</span><span className="text-xs text-muted-foreground">{o.city ?? "—"} · {o.plan?.name ?? "No plan"} · {fmtDate(o.createdAt)}</span></span><StatusBadge status={o.status} /></Link></li>
            ))}
          </ul>
        </Section>
        <Section title="Top organisations" description="By fees processed" className="lg:col-span-3" flush>
          <ul className="divide-y">
            {s.topOrgs.map((o, i) => (
              <li key={o.id}><Link href={`/admin/organisations/${o.id}`} className="flex items-center gap-4 px-5 py-2.5 hover:bg-muted/40"><span className="w-5 text-xs text-muted-foreground">{i + 1}</span><span className="flex-1 text-sm font-medium">{o.name}</span><span className="text-xs text-muted-foreground">{o.students} active students</span><span className="w-28 text-right text-sm font-semibold tabular-nums">{formatMoney(o.revenue)}</span></Link></li>
            ))}
          </ul>
        </Section>
      </div>
      <span className="hidden"><BookOpen /></span>
    </>
  );
}
