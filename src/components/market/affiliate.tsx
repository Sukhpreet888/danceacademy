"use client";
import { InlineForm, FormDialog, ActionButton, type Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { applyAffiliateAction, recordAffiliatePayoutAction, setAffiliateStatusAction } from "@/server/actions/affiliate";

const fields: Field[] = [
  { name: "pitch", label: "How will you find teachers?", type: "textarea", required: true, span: 2, placeholder: "I run a WhatsApp group of 300 music teachers in Pune…" },
  { name: "website", label: "Website or social profile (optional)", span: 2, placeholder: "https://instagram.com/…" },
  { name: "payoutDetails", label: "Payout details", required: true, span: 2, placeholder: "UPI ID, or bank account + IFSC", help: "Only the Nexora Tutors team sees this. Used to pay your commission." },
];

export function AffiliateApplyForm({ initial, submitLabel }: { initial: Record<string, string>; submitLabel: string }) {
  return <InlineForm fields={fields} initial={initial} action={applyAffiliateAction} submitLabel={submitLabel} />;
}

export function AffiliateReview({ id, status, name, balanceRupees }: { id: string; status: string; name: string; balanceRupees: number }) {
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {status !== "APPROVED" && <ActionButton size="sm" variant="default" action={() => setAffiliateStatusAction(id, "APPROVED")}>{status === "SUSPENDED" ? "Reinstate" : "Approve"}</ActionButton>}
      {status === "PENDING" && <ActionButton size="sm" action={(i) => setAffiliateStatusAction(id, "REJECTED", { note: i?.reason })} confirm="The applicant is told their application was not approved." reason="Reason (shown to the applicant)">Reject</ActionButton>}
      {status === "APPROVED" && (
        <FormDialog
          title={`Record payout to ${name}`}
          description={`Commission owed: ₹${balanceRupees.toLocaleString("en-IN")}. Record money you've already sent.`}
          trigger={<Button variant="outline" size="sm" disabled={balanceRupees <= 0}>Pay out</Button>}
          initial={{ amount: balanceRupees, method: "UPI" }}
          fields={[
            { name: "amount", label: "Amount (₹)", type: "number", required: true, min: 1, step: 0.01 },
            { name: "method", label: "Method", type: "select", options: ["UPI", "Bank transfer", "Other"].map((v) => ({ value: v, label: v })) },
            { name: "reference", label: "Reference", span: 2, placeholder: "UTR / transaction id" },
            { name: "note", label: "Note", span: 2 },
          ]}
          action={(v) => recordAffiliatePayoutAction(id, v)}
          submitLabel="Record payout"
        />
      )}
      {status === "APPROVED" && <ActionButton size="sm" variant="ghost" action={() => setAffiliateStatusAction(id, "SUSPENDED")} confirm="Suspended affiliates stop earning on new payments and their link stops attributing teachers.">Suspend</ActionButton>}
    </div>
  );
}
