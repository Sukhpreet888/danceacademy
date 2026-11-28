import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { asPlatform } from "@/server/db";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { CreateOrgDialog } from "@/components/admin/dialogs";
import { ActionButton } from "@/components/app/form";
import { setOrgStatusAction } from "@/server/actions/admin";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDate, humanize } from "@/lib/utils";

export const metadata = { title: "Organisations" };

export default async function OrgsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const where: Prisma.OrganisationWhereInput = { deletedAt: null, ...(sp.status ? { status: sp.status as never } : {}), ...(sp.plan ? { planId: sp.plan } : {}), ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { city: { contains: sp.q, mode: "insensitive" } }, { email: { contains: sp.q, mode: "insensitive" } }] } : {}) };
  const [orgs, plans] = await asPlatform((tx) => Promise.all([
    tx.organisation.findMany({ where, include: { plan: true, _count: { select: { students: { where: { deletedAt: null } }, members: { where: { status: "ACTIVE" } }, batches: { where: { deletedAt: null, status: { in: ["ACTIVE", "UPCOMING"] } } } } } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    tx.plan.findMany({ orderBy: { sortOrder: "asc" } }),
  ]));
  const planOpts = plans.map((p) => ({ value: p.id, label: p.name }));
  return (
    <>
      <PageHeader title="Organisations" description="Affiliate organisations on the platform." actions={<CreateOrgDialog plans={planOpts} />} />
      <Card>
        <Toolbar>
          <SearchInput placeholder="Name, city, email…" />
          <FilterSelect param="status" placeholder="All statuses" options={["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"].map((s) => ({ value: s, label: humanize(s) }))} />
          <FilterSelect param="plan" placeholder="All plans" options={planOpts} />
        </Toolbar>
        {orgs.length === 0 ? <EmptyState title="No organisations match" /> : (
          <Table>
            <THead><TR><TH>Organisation</TH><TH>Plan</TH><TH className="text-right">Students</TH><TH className="text-right">Staff</TH><TH className="text-right">Batches</TH><TH>Joined</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {orgs.map((o) => (
                <TR key={o.id}>
                  <TD><Link href={`/admin/organisations/${o.id}`} className="font-medium hover:underline">{o.name}</Link><div className="text-xs text-muted-foreground">/{o.slug} · {o.city ?? "—"}</div></TD>
                  <TD className="text-xs">{o.plan?.name ?? "—"}<div><Badge tone={o.subscriptionStatus === "ACTIVE" ? "green" : o.subscriptionStatus === "PAST_DUE" ? "amber" : "gray"}>{humanize(o.subscriptionStatus)}</Badge></div></TD>
                  <TD className="text-right tabular-nums">{o._count.students}</TD>
                  <TD className="text-right tabular-nums">{o._count.members}</TD>
                  <TD className="text-right tabular-nums">{o._count.batches}</TD>
                  <TD className="text-xs">{fmtDate(o.createdAt)}</TD>
                  <TD><StatusBadge status={o.status} /></TD>
                  <TD className="text-right">
                    {o.status === "PENDING" && <div className="flex justify-end gap-1"><ActionButton action={setOrgStatusAction.bind(null, o.id, "ACTIVE")} variant="default">Approve</ActionButton><ActionButton action={setOrgStatusAction.bind(null, o.id, "REJECTED")} confirm={`Reject ${o.name}?`} reason="Reason (sent to the applicant)" variant="ghost" destructive>Reject</ActionButton></div>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
