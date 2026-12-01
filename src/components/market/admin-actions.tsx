"use client";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormDialog } from "@/components/app/form";
import { useAction } from "@/components/app/use-action";
import { recordPayoutAction, setChargeStatusAction, setSubscriptionStatusAction, setTeacherStatusAction } from "@/server/actions/market";

export function ChargeMenu({ id, status }: { id: string; status: string }) {
  const { exec, pending } = useAction(setChargeStatusAction);
  const opts = (["PAID", "DUE", "WAIVED", "REFUNDED"] as const).filter((s) => s !== status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" loading={pending} aria-label="Change status"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">{opts.map((s) => <DropdownMenuItem key={s} onSelect={() => exec(id, s)}>Mark {s.toLowerCase()}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SubscriptionMenu({ id, status }: { id: string; status: string }) {
  const { exec, pending } = useAction(setSubscriptionStatusAction);
  const opts = (["PAID", "DUE", "WAIVED"] as const).filter((s) => s !== status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" loading={pending} aria-label="Change status"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">{opts.map((s) => <DropdownMenuItem key={s} onSelect={() => exec(id, s)}>Mark {s.toLowerCase()}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TeacherMenu({ id, name, status, balanceRupees }: { id: string; name: string; status: string; balanceRupees: number }) {
  const { exec, pending } = useAction(setTeacherStatusAction);
  return (
    <div className="flex justify-end gap-1">
      <FormDialog
        title={`Record payout to ${name}`}
        description={`Balance owed: ₹${balanceRupees.toLocaleString("en-IN")}. Record money you've already sent.`}
        trigger={<Button variant="outline" size="sm" disabled={balanceRupees <= 0}>Pay out</Button>}
        initial={{ amount: balanceRupees, method: "UPI" }}
        fields={[
          { name: "amount", label: "Amount (₹)", type: "number", required: true, min: 1, step: 0.01 },
          { name: "method", label: "Method", type: "select", options: ["UPI", "Bank transfer", "Cash", "Other"].map((v) => ({ value: v, label: v })) },
          { name: "reference", label: "Reference", span: 2, placeholder: "UTR / transaction id" },
          { name: "note", label: "Note", span: 2 },
        ]}
        action={(v) => recordPayoutAction(id, v)}
        submitLabel="Record payout"
      />
      <Button variant="ghost" size="sm" loading={pending} onClick={() => exec(id, status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}>{status === "ACTIVE" ? "Suspend" : "Reactivate"}</Button>
    </div>
  );
}
