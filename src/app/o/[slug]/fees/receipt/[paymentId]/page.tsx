import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { guard } from "@/server/web/present";
import { loadReceipt } from "@/server/queries/receipt";
import { ReceiptView } from "@/components/app/receipt-view";
import { PrintButton } from "@/components/org/print-button";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Receipt" };

export default async function ReceiptPage({ params }: { params: Promise<{ slug: string; paymentId: string }> }) {
  const { slug, paymentId } = await params;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "fees.view");
  const r = await ctx.db((tx) => loadReceipt(tx, paymentId, ctx.org.timezone));
  if (!r) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex justify-end gap-2 no-print">
        <PrintButton />
        <Button asChild size="sm"><a href={`/api/o/${slug}/receipt/${paymentId}`}><Download /> Download PDF</a></Button>
      </div>
      <ReceiptView r={r} />
    </div>
  );
}
