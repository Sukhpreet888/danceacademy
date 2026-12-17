"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog, type Values } from "@/components/app/form";
import * as A from "@/server/actions/admin";
import { setSubjectListAction } from "@/server/actions/market";

export function PlatformSettingsForm({ initial }: { initial: Values }) {
  return (
    <FormDialog title="Platform settings" trigger={<Button size="sm" variant="outline">Edit settings</Button>} initial={initial}
      fields={[
        { name: "supportEmail", label: "Support email", type: "email" },
        { name: "allowSelfRegistration", label: "Self-registration", type: "switch", placeholder: "Allow new sign-ups" },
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

export function SubjectListForm({ subjects }: { subjects: string[] }) {
  return (
    <FormDialog title="Subjects" description="One subject per line. Teachers pick from this list, and students choose one of them." trigger={<Button size="sm" variant="outline">Edit subjects</Button>}
      initial={{ subjects: subjects.join("\n") }}
      fields={[{ name: "subjects", label: "Subjects", type: "textarea", span: 2, required: true }]}
      action={(v) => setSubjectListAction({ subjects: String(v.subjects ?? "") })} />
  );
}
