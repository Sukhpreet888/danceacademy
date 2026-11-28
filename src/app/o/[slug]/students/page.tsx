import Link from "next/link";
import { GraduationCap } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getOrgCtx } from "@/server/web/session";
import { studentScope } from "@/server/context";
import { orgOptions } from "@/server/queries/options";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Pagination, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { StudentDialog } from "@/components/org/dialogs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { fmtDay, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Students" };
const PAGE = 25;

export default async function StudentsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const page = Math.max(1, Number(sp.page ?? 1));
  const fees = ctx.perms.has("fees.view");
  const where: Prisma.StudentWhereInput = {
    deletedAt: null, ...studentScope(ctx),
    ...(sp.status ? { status: sp.status as never } : {}),
    ...(sp.batch ? { enrolments: { some: { batchId: sp.batch, status: { in: ["ACTIVE", "ON_HOLD"] } } } } : {}),
    ...(sp.service ? { enrolments: { some: { batch: { serviceId: sp.service } } } } : {}),
    ...(sp.q ? { OR: [{ fullName: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }, { email: { contains: sp.q, mode: "insensitive" } }, { studentCode: { contains: sp.q, mode: "insensitive" } }, { guardians: { some: { name: { contains: sp.q, mode: "insensitive" } } } }] } : {}),
  };
  const [rows, total, opts] = await Promise.all([
    ctx.db((tx) => tx.student.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE,
      include: {
        enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] }, ...(ctx.assignedBatchIds ? { batchId: { in: ctx.assignedBatchIds } } : {}) }, include: { batch: { select: { name: true } } } },
        guardians: { take: 1 },
        ...(fees ? { invoices: { where: { voidedAt: null }, select: { total: true, amountPaid: true, status: true } } } : {}),
      },
    })),
    ctx.db((tx) => tx.student.count({ where })),
    orgOptions(ctx),
  ]);
  const manage = ctx.perms.has("students.manage") && !ctx.readOnly;
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <>
      <PageHeader
        title={ctx.assignedBatchIds && !ctx.perms.has("students.view_all") ? "My students" : "Students"}
        description="Student records, guardians, enrolments and fee status."
        actions={<>
          {ctx.perms.has("reports.view") && <Button asChild variant="outline" size="sm"><a href={`/api/o/${slug}/export/students?format=xlsx`}>Export</a></Button>}
          {manage && <StudentDialog slug={slug} />}
        </>}
      />
      <Card>
        <Toolbar>
          <SearchInput placeholder="Name, phone, email, ID…" className="sm:w-72" />
          <FilterSelect param="status" placeholder="All statuses" options={["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED", "ENROLLED", "ACTIVE", "ON_HOLD", "COMPLETED", "DROPPED"].map((s) => ({ value: s, label: humanize(s) }))} />
          <FilterSelect param="batch" placeholder="All batches" options={opts.batchOpts.filter((b) => !ctx.assignedBatchIds || ctx.assignedBatchIds.includes(b.value)).map((b) => ({ value: b.value, label: b.label }))} />
          {!ctx.assignedBatchIds && <FilterSelect param="service" placeholder="All services" options={opts.services} />}
        </Toolbar>
        {rows.length === 0 ? <EmptyState icon={<GraduationCap />} title="No students found" description={sp.q ? "Try a different search." : "Register a student or convert a demo booking."} action={manage && !sp.q && <StudentDialog slug={slug} />} /> : (
          <Table>
            <THead><TR><TH>Student</TH><TH>Contact</TH><TH>Batches</TH><TH>Status</TH>{fees && <TH className="text-right">Outstanding</TH>}<TH>Joined</TH></TR></THead>
            <TBody>
              {rows.map((s) => {
                const invs = (s as unknown as { invoices?: { total: number; amountPaid: number; status: string }[] }).invoices ?? [];
                const out = invs.reduce((a, i) => a + Math.max(0, i.total - i.amountPaid), 0);
                const overdue = invs.some((i) => i.status === "OVERDUE");
                return (
                  <TR key={s.id}>
                    <TD>
                      <Link href={`/o/${slug}/students/${s.id}`} className="flex items-center gap-2.5">
                        <Avatar name={s.fullName} src={s.photoUrl} />
                        <span><span className="block font-medium hover:underline">{s.fullName}</span><span className="text-xs text-muted-foreground">{s.studentCode}</span></span>
                      </Link>
                    </TD>
                    <TD className="text-xs"><div>{s.phone ?? s.guardians[0]?.phone ?? "—"}</div><div className="text-muted-foreground">{s.email ?? ""}</div></TD>
                    <TD className="max-w-[220px] text-xs">{s.enrolments.length ? s.enrolments.map((e) => e.batch.name).join(", ") : <span className="text-muted-foreground">—</span>}</TD>
                    <TD><StatusBadge status={s.status} /></TD>
                    {fees && <TD className={`text-right tabular-nums ${overdue ? "font-medium text-red-600" : ""}`}>{out ? formatMoney(out) : <span className="text-muted-foreground">—</span>}</TD>}
                    <TD className="whitespace-nowrap text-xs text-muted-foreground">{s.enrolledAt ? fmtDay(s.enrolledAt, "d MMM yy") : fmtDay(s.createdAt, "d MMM yy")}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE} total={total} href={qs} />
      </Card>
    </>
  );
}
