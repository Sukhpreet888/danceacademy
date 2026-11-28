import { NextResponse } from "next/server";
import { actionOrgCtx } from "@/server/web/session";
import { loadReceipt } from "@/server/queries/receipt";
import { receiptPdf } from "@/server/receipt-pdf";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  try {
    const ctx = await actionOrgCtx(slug);
    if (!ctx.perms.has("fees.view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const r = await ctx.db((tx) => loadReceipt(tx, id, ctx.org.timezone));
    if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const pdf = await receiptPdf(r);
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${r.p.receiptNumber}.pdf"` } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 401 });
  }
}
