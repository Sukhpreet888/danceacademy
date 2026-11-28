import { NextResponse } from "next/server";
import { getAuth } from "@/server/web/session";
import { withScope } from "@/server/db";
import { loadReceipt } from "@/server/queries/receipt";
import { receiptPdf } from "@/server/receipt-pdf";

/** Student receipt download — RLS restricts to the signed-in student's own payments. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const students = await withScope({ userId: auth.user.id }, (tx) => tx.student.findMany({ where: { userId: auth.user.id, deletedAt: null }, include: { organisation: true } }));
  for (const s of students) {
    const r = await withScope({ orgId: s.organisationId, userId: auth.user.id, studentId: s.id }, (tx) => loadReceipt(tx, id, s.organisation.timezone));
    if (r && r.p.studentId === s.id) {
      const pdf = await receiptPdf(r);
      return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${r.p.receiptNumber}.pdf"` } });
    }
  }
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
