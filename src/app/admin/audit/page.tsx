import type { Prisma } from "@prisma/client";
import { asPlatform } from "@/server/db";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Pagination } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Audit logs" };

export default async function AuditPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const where: Prisma.AuditLogWhereInput = {
    ...(sp.org ? { organisationId: sp.org } : {}),
    ...(sp.kind === "support" ? { supportMode: true } : sp.kind === "platform" ? { organisationId: null } : sp.kind ? { action: { startsWith: sp.kind } } : {}),
    ...(sp.q ? { OR: [{ summary: { contains: sp.q, mode: "insensitive" } }, { actorName: { contains: sp.q, mode: "insensitive" } }, { action: { contains: sp.q } }] } : {}),
  };
  const [rows, total, orgs] = await asPlatform((tx) => Promise.all([
    tx.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50 }),
    tx.auditLog.count({ where }),
    tx.organisation.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]));
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  return (
    <>
      <PageHeader title="Audit logs" description="Append-only record of sensitive actions across the platform." />
      <Card>
        <Toolbar>
          <SearchInput placeholder="Search…" />
          <FilterSelect param="org" placeholder="All organisations" options={orgs.map((o) => ({ value: o.id, label: o.name }))} />
          <FilterSelect param="kind" placeholder="All actions" options={[{ value: "support", label: "Support access" }, { value: "platform", label: "Platform-level" }, { value: "auth.", label: "Sign-ins & passwords" }, { value: "payment.", label: "Payments" }, { value: "session.", label: "Class changes" }, { value: "organisation.", label: "Organisation changes" }]} />
        </Toolbar>
        {rows.length === 0 ? <EmptyState title="No entries" /> : (
          <Table>
            <THead><TR><TH>When</TH><TH>Organisation</TH><TH>Actor</TH><TH>Action</TH><TH>Summary</TH><TH>IP</TH></TR></THead>
            <TBody>{rows.map((a) => (
              <TR key={a.id}>
                <TD className="whitespace-nowrap text-xs">{fmtDateTime(a.createdAt)}</TD>
                <TD className="text-xs">{a.organisationId ? orgName.get(a.organisationId) ?? "—" : <Badge>Platform</Badge>}</TD>
                <TD className="text-xs">{a.actorName}{a.supportMode && <Badge tone="amber" className="ml-1">Support</Badge>}</TD>
                <TD className="font-mono text-[11px]">{a.action}</TD>
                <TD className="max-w-md text-xs">{a.summary}</TD>
                <TD className="text-[11px] text-muted-foreground">{a.ip ?? ""}</TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={50} total={total} href={(p) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>, page: String(p) })}`} />
      </Card>
    </>
  );
}
