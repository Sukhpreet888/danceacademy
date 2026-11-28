import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { asPlatform } from "@/server/db";
import { dayStr } from "@/server/tz";
import type { SP } from "@/server/web/present";
import { KV, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { EditOrgDialog, SupportDialog } from "@/components/admin/dialogs";
import { ActionButton } from "@/components/app/form";
import { deleteOrgAction, setOrgStatusAction } from "@/server/actions/admin";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDate, fmtDateTime, formatMoney, humanize, pct } from "@/lib/utils";

export default async function OrgDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const data = await asPlatform(async (tx) => {
    const o = await tx.organisation.findFirst({ where: { id, deletedAt: null }, include: { plan: true, members: { include: { user: true, role: true }, orderBy: { createdAt: "asc" } } } });
    if (!o) return null;
    const [students, active, batches, services, paid, refunded, overdue, demos, converted, sessions, audit, plans] = await Promise.all([
      tx.student.count({ where: { organisationId: id, deletedAt: null } }),
      tx.student.count({ where: { organisationId: id, deletedAt: null, status: { in: ["ACTIVE", "ENROLLED"] } } }),
      tx.batch.count({ where: { organisationId: id, deletedAt: null, status: { in: ["ACTIVE", "UPCOMING"] } } }),
      tx.service.count({ where: { organisationId: id, deletedAt: null, status: "ACTIVE" } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { organisationId: id, type: "PAYMENT", status: "COMPLETED" } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { organisationId: id, type: "REFUND", status: "COMPLETED" } }),
      tx.feeInvoice.aggregate({ _sum: { total: true, amountPaid: true }, where: { organisationId: id, status: "OVERDUE", voidedAt: null } }),
      tx.demoBooking.count({ where: { organisationId: id } }),
      tx.demoBooking.count({ where: { organisationId: id, convertedEnrolmentId: { not: null } } }),
      tx.classSession.groupBy({ by: ["status"], where: { organisationId: id, startsAt: { gte: new Date(Date.now() - 30 * 86_400_000), lt: new Date() } }, _count: true }),
      tx.auditLog.findMany({ where: { organisationId: id }, orderBy: { createdAt: "desc" }, take: 15 }),
      tx.plan.findMany({ orderBy: { sortOrder: "asc" } }),
    ]);
    return { o, students, active, batches, services, revenue: (paid._sum.amount ?? 0) - (refunded._sum.amount ?? 0), overdue: (overdue._sum.total ?? 0) - (overdue._sum.amountPaid ?? 0), demos, converted, sessions, audit, plans };
  });
  if (!data) notFound();
  const { o } = data;
  const held = data.sessions.find((s) => s.status === "COMPLETED")?._count ?? 0;
  const cancelled = data.sessions.find((s) => s.status === "CANCELLED")?._count ?? 0;
  return (
    <>
      <PageHeader back={{ href: "/admin/organisations", label: "Organisations" }}
        title={<span className="flex items-center gap-3">{o.name}<StatusBadge status={o.status} /></span>}
        description={`/${o.slug} · ${o.city ?? ""} · joined ${fmtDate(o.createdAt)}`}
        actions={<>
          {o.status === "ACTIVE" && <Button asChild size="sm" variant="outline"><a href={`/organisation/${o.slug}`} target="_blank" rel="noreferrer">Public page <ExternalLink /></a></Button>}
          <EditOrgDialog orgId={o.id} plans={data.plans.map((p) => ({ value: p.id, label: p.name }))} initial={{ name: o.name, email: o.email ?? "", phone: o.phone ?? "", planId: o.planId ?? "", subscriptionStatus: o.subscriptionStatus, renewsAt: o.renewsAt ? dayStr(o.renewsAt) : "" }} />
          {o.status === "PENDING" && <><ActionButton action={setOrgStatusAction.bind(null, o.id, "ACTIVE")} variant="default">Approve</ActionButton><ActionButton action={setOrgStatusAction.bind(null, o.id, "REJECTED")} confirm="Reject this registration?" reason="Reason (sent to the applicant)" variant="outline" destructive>Reject</ActionButton></>}
          {o.status === "ACTIVE" && <ActionButton action={setOrgStatusAction.bind(null, o.id, "SUSPENDED")} confirm={`Suspend ${o.name}? Staff will lose access until reactivated. Data is preserved.`} reason="Reason" variant="outline" destructive>Suspend</ActionButton>}
          {(o.status === "SUSPENDED" || o.status === "REJECTED") && <ActionButton action={setOrgStatusAction.bind(null, o.id, "ACTIVE")} variant="outline">Activate</ActionButton>}
          <SupportDialog orgId={o.id} defaultOpen={sp.support === "1"} />
          <ActionButton action={deleteOrgAction.bind(null, o.id)} confirm={`Delete ${o.name}? The organisation is removed from the platform. Records are soft-deleted and retained for audit.`} variant="ghost" destructive>Delete</ActionButton>
        </>} />
      {o.suspendedReason && o.status === "SUSPENDED" && <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">Suspended: {o.suspendedReason}</div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Students" value={data.students} hint={`${data.active} active`} />
        <StatCard label="Services / batches" value={`${data.services} / ${data.batches}`} />
        <StatCard label="Fees processed" value={formatMoney(data.revenue)} tone="green" />
        <StatCard label="Overdue" value={formatMoney(data.overdue)} tone="red" />
        <StatCard label="Classes held (30d)" value={held} hint={`${cancelled} cancelled`} />
        <StatCard label="Demo bookings" value={data.demos} hint={`${pct(data.converted, data.demos)}% converted`} />
        <StatCard label="Staff" value={o.members.filter((m) => m.status === "ACTIVE").length} />
        <StatCard label="Plan" value={o.plan?.name ?? "—"} hint={`${humanize(o.subscriptionStatus)}${o.renewsAt ? ` · renews ${fmtDate(o.renewsAt)}` : ""}`} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <Section title="Recent activity" flush>
          <Table>
            <TBody>{data.audit.map((a) => <TR key={a.id}><TD className="whitespace-nowrap text-xs">{fmtDateTime(a.createdAt)}</TD><TD className="text-xs">{a.actorName}{a.supportMode && <Badge tone="amber" className="ml-1">Support</Badge>}</TD><TD className="text-xs">{a.summary ?? a.action}</TD></TR>)}</TBody>
          </Table>
        </Section>
        <div className="flex flex-col gap-4">
          <Section title="Details"><KV cols={1} items={[["Email", o.email ?? "—"], ["Phone", o.phone ?? "—"], ["Address", [o.addressLine1, o.city, o.state].filter(Boolean).join(", ") || "—"], ["Timezone", o.timezone], ["Approved", o.approvedAt ? fmtDate(o.approvedAt) : "—"], ...(o.rejectionReason ? [["Rejection reason", o.rejectionReason] as [string, string]] : [])]} /></Section>
          <Section title="Team" flush>
            <Table><THead><TR><TH>Name</TH><TH>Role</TH></TR></THead><TBody>{o.members.map((m) => <TR key={m.id}><TD className="text-sm">{m.user.name}<div className="text-xs text-muted-foreground">{m.user.email}</div></TD><TD className="text-xs">{m.role.name}{m.status !== "ACTIVE" && ` (${m.status.toLowerCase()})`}</TD></TR>)}</TBody></Table>
          </Section>
        </div>
      </div>
      <p className="mt-6 text-xs text-muted-foreground"><Link href="/admin/audit" className="underline">Full audit log</Link></p>
    </>
  );
}
