"use client";
import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormDialog } from "@/components/app/form";
import { addAdjustmentAction, refundPaymentAction, voidPaymentAction } from "@/server/actions/org";

export function InvoiceActions({ slug, invoiceId }: { slug: string; invoiceId: string }) {
  return (
    <FormDialog
      title="Adjust invoice"
      description="Add a discount, scholarship, late fee or other charge. Balances are recalculated from the ledger."
      trigger={<Button size="sm" variant="ghost">Adjust</Button>}
      initial={{ invoiceId, kind: "DISCOUNT" }}
      fields={[
        { name: "kind", label: "Type", type: "select", required: true, options: [{ value: "DISCOUNT", label: "Discount (−)" }, { value: "SCHOLARSHIP", label: "Scholarship (−)" }, { value: "LATE_FEE", label: "Late fee (+)" }, { value: "OTHER", label: "Other charge (+)" }] },
        { name: "amount", label: "Amount", type: "money", required: true },
        { name: "description", label: "Description", required: true, span: 2 },
      ]}
      action={(v) => addAdjustmentAction(slug, { ...v, invoiceId })}
    />
  );
}

export function PaymentRowActions({ slug, paymentId, isRefund, amount }: { slug: string; paymentId: string; isRefund: boolean; amount: number }) {
  const [refund, setRefund] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8"><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!isRefund && <DropdownMenuItem onSelect={() => setRefund(true)}>Issue refund</DropdownMenuItem>}
          <DropdownMenuItem destructive onSelect={() => setVoidOpen(true)}>Void entry</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog open={refund} onOpenChange={setRefund} title="Issue refund" description="A refund is recorded as a separate ledger entry with its own receipt." initial={{ amount: String(amount / 100), method: "UPI" }}
        fields={[
          { name: "amount", label: "Refund amount", type: "money", required: true },
          { name: "method", label: "Method", type: "select", required: true, options: [{ value: "CASH", label: "Cash" }, { value: "UPI", label: "UPI" }, { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "CARD", label: "Card" }, { value: "OTHER", label: "Other" }] },
          { name: "reference", label: "Reference" },
          { name: "reason", label: "Reason", required: true },
        ]}
        action={(v) => refundPaymentAction(slug, paymentId, v)} />
      <FormDialog open={voidOpen} onOpenChange={setVoidOpen} title="Void this entry" description="Use for entries recorded by mistake. The record stays in the ledger, marked void, and is excluded from balances." submitLabel="Void entry" initial={{ reason: "" }}
        fields={[{ name: "reason", label: "Reason", required: true, span: 2 }]}
        action={(v) => voidPaymentAction(slug, paymentId, { reason: String(v.reason ?? "") })} />
    </>
  );
}
