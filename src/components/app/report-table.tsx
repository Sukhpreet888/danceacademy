import type { Report } from "@/server/queries/reports";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "./page";
import { BarSeries } from "./charts";
import { formatMoney } from "@/lib/utils";

export function ReportView({ report }: { report: Report }) {
  const fmt = (v: unknown, t?: string) => (v == null || v === "" ? "—" : t === "money" ? formatMoney(Number(v)) : t === "pct" ? `${v}%` : String(v));
  const chartData = report.chart ? report.rows.slice(0, 24).map((r) => ({ ...r, [report.chart!.y]: report.chart!.format === "money" ? Number(r[report.chart!.y]) / 100 : Number(r[report.chart!.y]) })) as Record<string, string | number>[] : [];
  return (
    <>
      {report.chart && report.rows.length > 0 && <div className="border-b p-4"><BarSeries data={chartData} x={report.chart.x} y={report.chart.y} format={report.chart.format} height={240} /></div>}
      {report.rows.length === 0 ? <EmptyState title="No data for this period" /> : (
        <Table>
          <THead><TR>{report.columns.map((c) => <TH key={c.key} className={c.type && c.type !== "text" ? "text-right" : ""}>{c.label}</TH>)}</TR></THead>
          <TBody>
            {report.rows.slice(0, 300).map((r, i) => (
              <TR key={i}>{report.columns.map((c) => <TD key={c.key} className={c.type && c.type !== "text" ? "text-right tabular-nums" : "text-sm"}>{fmt(r[c.key], c.type)}</TD>)}</TR>
            ))}
          </TBody>
        </Table>
      )}
      {report.rows.length > 300 && <div className="border-t px-4 py-2 text-xs text-muted-foreground">Showing 300 of {report.rows.length} rows — export for the full data.</div>}
    </>
  );
}
