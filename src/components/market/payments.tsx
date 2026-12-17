"use client";
import { useState } from "react";
import { Check, Copy, QrCode, Smartphone, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog, ActionButton } from "@/components/app/form";
import {
  confirmFeePaymentAction, reviewDemoFeeAction, reviewSubscriptionProofAction, submitDemoFeeProofAction, setPlatformPayToAction, setTeacherQrAction,
  submitFeeProofAction, submitClassProofAction, confirmClassPaymentAction, submitSubscriptionProofAction,
} from "@/server/actions/market";

export interface PayToView { qrUrl: string; upiId: string; payee: string }

/** A UPI QR with the amount, UPI ID (tap to copy) and an "open UPI app" link for phones. */
export function PayQr({ to, amountLabel, upiHref, caption }: { to: PayToView; amountLabel: string; upiHref?: string | null; caption?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border bg-white p-4 text-center text-zinc-900">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">Scan to pay {amountLabel}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={to.qrUrl} alt={`UPI QR code to pay ${to.payee || "the teacher"}`} className="size-52 object-contain" />
      {to.payee && <div className="text-sm font-semibold">{to.payee}</div>}
      {to.upiId && (
        <button type="button" className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs hover:bg-zinc-200"
          onClick={() => { navigator.clipboard?.writeText(to.upiId).then(() => { setCopied(true); toast.success("UPI ID copied"); setTimeout(() => setCopied(false), 1500); }); }}>
          {to.upiId} {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
        </button>
      )}
      {upiHref && <a href={upiHref} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline sm:hidden"><Smartphone className="size-3.5" /> Open a UPI app to pay</a>}
      {caption && <p className="max-w-xs text-xs text-zinc-500">{caption}</p>}
    </div>
  );
}

// ───────── Teacher: start / renew subscription ─────────
export function StartSubscriptionButton({ to, plan, plans, upiHrefs, label = "Start subscription", variant = "default" }: {
  to: PayToView; plan: "MONTHLY" | "YEARLY"; plans: { value: "MONTHLY" | "YEARLY"; label: string; amountLabel: string }[];
  upiHrefs: Record<string, string | null>; label?: string; variant?: "default" | "outline";
}) {
  const [chosen, setChosen] = useState<string>(plan);
  const p = plans.find((x) => x.value === chosen) ?? plans[0];
  return (
    <FormDialog
      title="Start your subscription"
      description="1. Pay with any UPI app using the QR below.  2. Upload the payment screenshot.  The Nexora Tutors team approves it and your subscription activates."
      trigger={<Button variant={variant}><QrCode className="size-4" /> {label}</Button>}
      initial={{ plan }}
      onValuesChange={(next) => { setChosen(String(next.plan ?? plan)); }}
      fields={[
        { name: "plan", label: "Plan", type: "select", required: true, span: 2, options: plans.map((x) => ({ value: x.value, label: `${x.label} — ${x.amountLabel}` })) },
        { name: "proofUrl", label: "Payment screenshot", type: "proof", required: true },
        { name: "proofRef", label: "UPI reference / UTR (optional)", span: 2, placeholder: "12-digit number from your UPI app" },
      ]}
      action={submitSubscriptionProofAction}
      submitLabel="Submit for approval"
    >
      <PayQr to={to} amountLabel={p.amountLabel} upiHref={upiHrefs[p.value]} caption="Pay the exact amount for the plan you choose below." />
    </FormDialog>
  );
}

// ───────── Super Admin: approve / reject a subscription payment ─────────
export function ReviewProofButtons({ id, teacher, amountLabel }: { id: string; teacher: string; amountLabel: string }) {
  return (
    <div className="flex justify-end gap-1.5">
      <ActionButton variant="default" action={() => reviewSubscriptionProofAction(id, true)} confirm={`Approve ${teacher}'s ${amountLabel} payment? Their subscription becomes active (and their affiliate, if any, earns 20%).`}>
        <Check className="size-4" /> Approve
      </ActionButton>
      <FormDialog
        title={`Reject ${teacher}'s payment`}
        description="The teacher is told why and can upload a new screenshot."
        trigger={<Button variant="outline" size="sm">Reject</Button>}
        fields={[{ name: "note", label: "Reason", type: "textarea", required: true, placeholder: "e.g. Amount received was ₹100, not ₹200 / screenshot unreadable / no payment found" }]}
        action={(v) => reviewSubscriptionProofAction(id, false, v)}
        submitLabel="Reject payment"
      />
    </div>
  );
}

// ───────── Super Admin: approve / reject a student's ₹99 demo payment ─────────
export function ReviewDemoFeeButtons({ id, student, subject, amountLabel }: { id: string; student: string; subject: string; amountLabel: string }) {
  return (
    <div className="flex justify-end gap-1.5">
      <ActionButton variant="default" action={() => reviewDemoFeeAction(id, true)} confirm={`Approve ${student}'s ${amountLabel} for ${subject} demos? They can then book their 3 demo classes.`}>
        <Check className="size-4" /> Approve
      </ActionButton>
      <FormDialog
        title={`Reject ${student}'s payment`}
        description="The student is told why and can upload a new screenshot."
        trigger={<Button variant="outline" size="sm">Reject</Button>}
        fields={[{ name: "note", label: "Reason", type: "textarea", required: true, placeholder: "e.g. No payment found / amount was not ₹99 / screenshot unreadable" }]}
        action={(v) => reviewDemoFeeAction(id, false, v)}
        submitLabel="Reject payment"
      />
    </div>
  );
}

// ───────── Student: pay ₹99 for a subject's demo classes ─────────
export function PayDemoFeeButton({ id, subject, to, amountLabel, upiHref, submitted }: { id: string; subject: string; to: PayToView; amountLabel: string; upiHref: string | null; submitted: boolean }) {
  return (
    <FormDialog
      title={`Pay ${amountLabel} for ${subject} demo classes`}
      description="1. Pay with any UPI app using the QR below.  2. Upload the payment screenshot.  The Nexora Tutors team approves it, then you can book your 3 demo classes."
      trigger={<Button variant={submitted ? "outline" : "default"}>{submitted ? <><Upload className="size-4" /> Upload again</> : <><QrCode className="size-4" /> Pay {amountLabel}</>}</Button>}
      fields={[
        { name: "proofUrl", label: "Payment screenshot", type: "proof", required: true },
        { name: "proofRef", label: "UPI reference / UTR (optional)", span: 2, placeholder: "12-digit number from your UPI app" },
      ]}
      action={(v) => submitDemoFeeProofAction(id, v)}
      submitLabel="Submit for approval"
    >
      <PayQr to={to} amountLabel={amountLabel} upiHref={upiHref} caption={`${amountLabel} covers your 3 demo classes for ${subject}.`} />
    </FormDialog>
  );
}

export function PlatformQrForm({ initial }: { initial: PayToView }) {
  return (
    <FormDialog
      title="Subscription payment QR"
      description="Teachers scan this to pay their subscription, then upload a screenshot for you to approve."
      trigger={<Button variant="outline" size="sm">Change</Button>}
      initial={{ ...initial }}
      fields={[
        { name: "qrUrl", label: "QR image", type: "image", required: true },
        { name: "upiId", label: "UPI ID", placeholder: "name@bank", help: "Shown under the QR and used for the 'open UPI app' link on phones." },
        { name: "payee", label: "Payee name" },
      ]}
      action={setPlatformPayToAction}
    />
  );
}

// ───────── Teacher: own QR for class fees ─────────
export function TeacherQrForm({ initial, has }: { initial: { paymentQrUrl: string; paymentUpi: string }; has: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <FormDialog
        title="Your payment QR"
        description="Required. Students who join your classes see this QR, pay you directly and upload a screenshot for you to confirm."
        trigger={<Button variant={has ? "outline" : "default"}><QrCode className="size-4" /> {has ? "Change QR" : "Add your payment QR"}</Button>}
        initial={initial}
        fields={[
          { name: "paymentQrUrl", label: "UPI QR image", type: "image", required: true, help: "Download it from your UPI app (GPay, PhonePe, Paytm → 'My QR')." },
          { name: "paymentUpi", label: "UPI ID (optional)", placeholder: "yourname@okbank", span: 2, help: "Lets students on a phone open their UPI app with the amount filled in." },
        ]}
        action={setTeacherQrAction}
      />
    </div>
  );
}

// ───────── Student: pay the teacher's QR for a class ─────────
export function PayFeeButton({ enrollmentId, classId, to, amountLabel, upiHref, classTitle, submitted, size = "sm" }: {
  /** A class joined from a post… */ enrollmentId?: string;
  /** …or one weekly class with the student's chosen teacher. */ classId?: string;
  to: PayToView; amountLabel: string; upiHref: string | null; classTitle: string; submitted: boolean; size?: "sm" | "default";
}) {
  return (
    <FormDialog
      title={`Pay for ${classTitle}`}
      description="Pay your teacher with any UPI app, then upload the screenshot. Your teacher confirms it."
      trigger={<Button size={size} variant={submitted ? "outline" : "default"}>{submitted ? <><Upload className="size-4" /> Re-upload</> : <><QrCode className="size-4" /> Pay {amountLabel}</>}</Button>}
      fields={[
        { name: "proofUrl", label: "Payment screenshot", type: "proof", required: true },
        { name: "proofRef", label: "UPI reference / UTR (optional)", span: 2 },
      ]}
      action={(v) => (classId ? submitClassProofAction(classId, v) : submitFeeProofAction(enrollmentId!, v))}
      submitLabel="Send to teacher"
    >
      <PayQr to={to} amountLabel={amountLabel} upiHref={upiHref} />
    </FormDialog>
  );
}

// ───────── Teacher: confirm a student's payment ─────────
export function ConfirmFeeButtons({ id, name, amountLabel, proofUrl, onDone, weekly }: { id: string; name: string; amountLabel: string; proofUrl?: string | null; onDone?: () => void; /** id is a weekly class, not a class-post enrolment */ weekly?: boolean }) {
  const confirmAction = (ok: boolean) => (weekly ? confirmClassPaymentAction(id, ok) : confirmFeePaymentAction(id, ok));
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {proofUrl && <a href={proofUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Screenshot</a>}
      <ActionButton variant={proofUrl ? "default" : "outline"} action={() => confirmAction(true)} onDone={onDone}
        confirm={`Confirm you received ${amountLabel} from ${name}? The fee is marked paid to you directly.`}>
        {proofUrl ? "Confirm paid" : "Mark paid"}
      </ActionButton>
      {proofUrl && <ActionButton variant="ghost" action={() => confirmAction(false)} onDone={onDone} confirm={`Send the screenshot back to ${name}? They'll be asked to check it and upload again.`}>Not received</ActionButton>}
    </div>
  );
}
