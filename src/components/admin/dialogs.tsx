"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog, type Values } from "@/components/app/form";
import * as A from "@/server/actions/admin";

export function CreateOrgDialog({ plans }: { plans: { value: string; label: string }[] }) {
  const router = useRouter();
  const [link, setLink] = useState<string | null>(null);
  return (
    <>
      <FormDialog title="Add organisation" description="Creates an active organisation with an admin. If you leave the password empty, the admin receives an invitation email." trigger={<Button size="sm"><Plus /> Add organisation</Button>} wide
        initial={{ planId: plans[0]?.value }}
        fields={[
          { name: "name", label: "Organisation name", required: true },
          { name: "slug", label: "URL slug", placeholder: "auto from name" },
          { name: "email", label: "Contact email", type: "email", required: true },
          { name: "phone", label: "Phone", type: "tel" },
          { name: "city", label: "City" },
          { name: "planId", label: "Plan", type: "select", options: plans, required: true },
          { name: "_a", label: "Organisation admin", type: "section" },
          { name: "adminName", label: "Admin name", required: true },
          { name: "adminEmail", label: "Admin email", type: "email", required: true },
          { name: "adminPassword", label: "Temporary password (optional)", type: "password", span: 2 },
        ]}
        action={(v) => A.createOrgAction(v)}
        onDone={(d) => { const r = d as { id: string; inviteLink: string | null }; if (r.inviteLink) setLink(r.inviteLink); router.push(`/admin/organisations/${r.id}`); }} />
      {link && <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-lg border bg-card p-4 text-xs shadow-xl"><div className="font-medium">Admin invitation link</div><input readOnly value={link} className="mt-2 h-8 w-full rounded border bg-muted px-2 font-mono" /><div className="mt-2 flex gap-2"><Button size="sm" onClick={() => { navigator.clipboard.writeText(link); toast.success("Copied"); }}>Copy</Button><Button size="sm" variant="ghost" onClick={() => setLink(null)}>Close</Button></div></div>}
    </>
  );
}

export function EditOrgDialog({ orgId, initial, plans }: { orgId: string; initial: Values; plans: { value: string; label: string }[] }) {
  return (
    <FormDialog title="Plan & subscription" trigger={<Button size="sm" variant="outline">Plan & access</Button>} initial={initial}
      fields={[
        { name: "name", label: "Name", required: true, span: 2 },
        { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone", type: "tel" },
        { name: "planId", label: "Plan", type: "select", options: plans },
        { name: "subscriptionStatus", label: "Subscription", type: "select", required: true, options: ["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"].map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) })) },
        { name: "renewsAt", label: "Renews on", type: "date" },
      ]}
      action={(v) => A.updateOrgAdminAction(orgId, v)} />
  );
}

export function SupportDialog({ orgId, defaultOpen }: { orgId: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <FormDialog open={open} onOpenChange={setOpen} title="Access organisation" description="Support access is logged in this organisation's audit trail with your reason. Read-only mode blocks all changes." trigger={<Button size="sm"><ShieldCheck /> Access workspace</Button>}
      initial={{ mode: "READ_ONLY", reason: "" }}
      fields={[
        { name: "mode", label: "Mode", type: "select", required: true, options: [{ value: "READ_ONLY", label: "Read-only (recommended)" }, { value: "SUPPORT", label: "Support mode (can make changes)" }], span: 2 },
        { name: "reason", label: "Reason / ticket reference", required: true, span: 2 },
      ]}
      submitLabel="Enter workspace"
      action={(v) => A.startSupportAction(orgId, { mode: v.mode as "READ_ONLY" | "SUPPORT", reason: String(v.reason ?? "") })}
      onDone={(d) => router.push((d as { to: string }).to)} />
  );
}

export function PlanDialog({ id, initial }: { id?: string; initial?: Values }) {
  return (
    <FormDialog title={id ? "Edit plan" : "New plan"} trigger={<Button size="sm" variant={id ? "outline" : "default"}>{id ? "Edit" : <><Plus /> New plan</>}</Button>} initial={initial ?? { isActive: true, priceMonthly: "0", maxStudents: 100, maxStaff: 5, maxBatches: 10 }}
      fields={[
        { name: "name", label: "Name", required: true }, { name: "code", label: "Code", required: true, placeholder: "growth" },
        { name: "priceMonthly", label: "Price per month", type: "money" }, { name: "isActive", label: "Available", type: "switch" },
        { name: "maxStudents", label: "Max students", type: "number" }, { name: "maxStaff", label: "Max staff", type: "number" },
        { name: "maxBatches", label: "Max active batches", type: "number" },
        { name: "description", label: "Description", span: 2 },
        { name: "features", label: "Features (one per line)", type: "textarea" },
      ]}
      action={(v) => A.upsertPlanAction(id ?? null, v)} />
  );
}

export function AnnouncementDialog() {
  return (
    <FormDialog title="New platform announcement" description="Shown on organisation dashboards and the student portal, depending on audience." trigger={<Button size="sm"><Plus /> New announcement</Button>} initial={{ audience: "ORG_ADMINS" }}
      fields={[
        { name: "title", label: "Title", required: true, span: 2 },
        { name: "body", label: "Message", type: "textarea", required: true },
        { name: "audience", label: "Audience", type: "select", required: true, options: [{ value: "ORG_ADMINS", label: "Organisation admins" }, { value: "ALL_STAFF", label: "All staff" }, { value: "STUDENTS", label: "Students" }, { value: "EVERYONE", label: "Everyone" }] },
        { name: "expiresAt", label: "Expires", type: "date" },
      ]}
      action={(v) => A.createAnnouncementAction(v)} />
  );
}

export function PlatformTemplateDialog({ k, channel, initial, vars }: { k: string; channel: string; initial: Values; vars: string[] }) {
  return (
    <FormDialog title={`${k} — ${channel}`} description={`Platform default. Placeholders: ${vars.map((v) => `{{${v}}}`).join(" ")}`} wide trigger={<Button size="sm" variant="outline">Edit</Button>} initial={initial}
      fields={[...(channel === "EMAIL" || channel === "IN_APP" ? [{ name: "subject", label: "Subject", span: 2 as const }] : []), { name: "body", label: "Message", type: "textarea" as const }, { name: "isActive", label: "Active", type: "switch" as const }]}
      action={(v) => A.upsertPlatformTemplateAction({ ...v, key: k, channel })} />
  );
}

export function PlatformSettingsForm({ initial }: { initial: Values }) {
  return (
    <FormDialog title="Platform settings" trigger={<Button size="sm" variant="outline">Edit settings</Button>} initial={initial}
      fields={[
        { name: "supportEmail", label: "Support email", type: "email" },
        { name: "allowSelfRegistration", label: "Self-registration", type: "switch", placeholder: "Allow organisations to register" },
        { name: "defaultTrialDays", label: "Trial length (days)", type: "number" },
        { name: "maintenanceBanner", label: "Maintenance banner", type: "textarea" },
      ]}
      action={(v) => A.setPlatformSettingAction("general", v)} />
  );
}

export function TestEmailForm() {
  return (
    <FormDialog title="Send a test email" description="Sends one email using the configured provider so you can confirm delivery works." trigger={<Button size="sm" variant="outline">Send test email</Button>}
      initial={{ to: "" }} submitLabel="Send"
      fields={[{ name: "to", label: "Send to", type: "email", required: true, span: 2 }]}
      action={(v) => A.sendTestEmailAction({ to: String(v.to ?? "") })}
      onDone={(d) => { const r = d as { provider: string; delivered: boolean }; if (r.delivered) toast.success(`Sent via ${r.provider}. Check the inbox (and spam folder).`); else toast.warning("Email provider is 'log': the message was only logged, not sent. Configure SMTP first."); }} />
  );
}
