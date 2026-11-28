import { NextResponse } from "next/server";
import { actionOrgCtx } from "@/server/web/session";
import { runReport } from "@/server/queries/reports";
import { toCsv, toXlsx } from "@/server/export";
import { audit } from "@/server/audit";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; report: string }> }) {
  const { slug, report } = await params;
  const url = new URL(req.url);
  try {
    const ctx = await actionOrgCtx(slug);
    if (!ctx.perms.has("reports.view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const r = await runReport(ctx, report, { from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
    await ctx.db((tx) => audit(tx, ctx.actor, { orgId: ctx.org.id, action: "report.export", entityType: "report", entityId: null, summary: `Exported ${r.title} (${r.rows.length} rows)` }));
    const name = `${slug}-${report}-${new Date().toISOString().slice(0, 10)}`;
    if (url.searchParams.get("format") === "xlsx") {
      return new Response(new Uint8Array(await toXlsx(r)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
    }
    return new Response(toCsv(r), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
