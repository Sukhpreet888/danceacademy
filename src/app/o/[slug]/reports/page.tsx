import Link from "next/link";
import { Download, FileSpreadsheet } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { guard, type SP } from "@/server/web/present";
import { REPORTS, runReport } from "@/server/queries/reports";
import { PageHeader } from "@/components/app/page";
import { DateRange } from "@/components/app/filters";
import { ReportView } from "@/components/app/report-table";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "reports.view");
  const available = REPORTS.filter((r) => !r.fees || ctx.perms.has("fees.view"));
  const key = available.some((r) => r.key === sp.tab) ? sp.tab! : available[0]!.key;
  const report = await runReport(ctx, key, { from: sp.from, to: sp.to });
  const groups = [...new Set(available.map((r) => r.group))];
  const q = new URLSearchParams({ ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) }).toString();
  return (
    <>
      <PageHeader title="Reports & analytics" description="Every report can be exported to CSV or Excel." />
      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        <nav className="flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g}</div>
              {available.filter((r) => r.group === g).map((r) => (
                <Link key={r.key} href={`?tab=${r.key}${q ? `&${q}` : ""}`} className={cn("block rounded-md px-2 py-1.5 text-sm", r.key === key ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}>{r.title}</Link>
              ))}
            </div>
          ))}
        </nav>
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="font-semibold">{report.title}</h2><p className="text-xs text-muted-foreground">{report.description}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <DateRange />
              <Button asChild variant="outline" size="sm"><a href={`/api/o/${slug}/export/${key}?format=csv${q ? `&${q}` : ""}`}><Download /> CSV</a></Button>
              <Button asChild variant="outline" size="sm"><a href={`/api/o/${slug}/export/${key}?format=xlsx${q ? `&${q}` : ""}`}><FileSpreadsheet /> Excel</a></Button>
            </div>
          </div>
          <ReportView report={report} />
        </Card>
      </div>
    </>
  );
}
