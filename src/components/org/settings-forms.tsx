"use client";
import { useState } from "react";
import { InlineForm, FormDialog, type Values } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { updateOrgProfileAction, updateOrgSettingsAction, upsertOrgTemplateAction, resetOrgTemplateAction } from "@/server/actions/org";
import { useAction } from "@/components/app/use-action";

const CHANNELS = [{ value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }, { value: "SMS", label: "SMS" }, { value: "IN_APP", label: "In-app" }];

export function ProfileForm({ slug, initial, disabled }: { slug: string; initial: Values; disabled?: boolean }) {
  return (
    <InlineForm disabled={disabled} initial={initial} action={(v) => updateOrgProfileAction(slug, v)} fields={[
      { name: "name", label: "Organisation name", required: true },
      { name: "tagline", label: "Tagline" },
      { name: "logoUrl", label: "Logo", type: "image" },
      { name: "description", label: "About (shown on your public page)", type: "textarea" },
      { name: "email", label: "Contact email", type: "email" },
      { name: "phone", label: "Contact phone", type: "tel" },
      { name: "website", label: "Website", type: "url" },
      { name: "timezone", label: "Timezone", required: true, help: "IANA name, e.g. Asia/Kolkata" },
      { name: "addressLine1", label: "Address line 1", span: 2 },
      { name: "addressLine2", label: "Address line 2", span: 2 },
      { name: "city", label: "City" }, { name: "state", label: "State" }, { name: "postalCode", label: "PIN code" },
      { name: "offersOffline", label: "In-person classes", type: "switch" },
      { name: "offersOnline", label: "Online classes", type: "switch" },
    ]} />
  );
}

export function RulesForm({ slug, initial, disabled }: { slug: string; initial: Values; disabled?: boolean }) {
  return (
    <InlineForm disabled={disabled} initial={initial} action={(v) => updateOrgSettingsAction(slug, {
      ...v,
      classReminderOffsets: String(v.classReminderOffsets ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(Number),
      feeReminderDaysBefore: String(v.feeReminderDaysBefore ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(Number),
    })} fields={[
      { name: "_c", label: "Delivery channels", type: "section" },
      { name: "reminderChannels", label: "Send student notifications via", type: "multi", options: CHANNELS, help: "Providers for email, SMS and WhatsApp are configured by the platform (see Integrations)." },
      { name: "notifyGuardians", label: "Parents & guardians", type: "switch", placeholder: "Also notify guardians" },
      { name: "_r", label: "Class reminders", type: "section" },
      { name: "classReminderOffsets", label: "Remind before class (minutes, comma-separated)", help: "e.g. 1440, 120, 30 = 24 hours, 2 hours and 30 minutes before. Never sent for cancelled classes.", span: 2 },
      { name: "_f", label: "Fee reminders", type: "section" },
      { name: "feeReminderDaysBefore", label: "Days before due date (comma-separated)", placeholder: "5, 1" },
      { name: "feeDueTodayReminder", label: "On the due date", type: "switch", placeholder: "Send a ‘due today’ reminder" },
      { name: "overdueReminderIntervalDays", label: "Repeat overdue reminders every (days)", type: "number", min: 0, help: "0 = no overdue reminders" },
      { name: "lateFeeAmount", label: "Late fee per overdue invoice", type: "money" },
      { name: "lateFeeGraceDays", label: "Grace period before late fee (days)", type: "number", min: 0 },
      { name: "_n", label: "Numbering", type: "section" },
      { name: "invoicePrefix", label: "Invoice prefix" }, { name: "receiptPrefix", label: "Receipt prefix" },
      { name: "_d", label: "Public page & demos", type: "section" },
      { name: "publicProfileEnabled", label: "Public profile page", type: "switch" },
      { name: "demoBookingEnabled", label: "Online demo booking", type: "switch" },
      { name: "demoLeadDays", label: "Show demo slots for the next (days)", type: "number", min: 1 },
      { name: "sessionHorizonDays", label: "Generate classes ahead (days)", type: "number", min: 14 },
    ]} />
  );
}

export function TemplateRow({ slug, k, channel, name, subject, body, overridden, vars, disabled }: { slug: string; k: string; channel: string; name: string; subject: string | null; body: string; overridden: boolean; vars: string[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const reset = useAction(resetOrgTemplateAction);
  return (
    <div className="flex items-start gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium">{name} <span className="rounded bg-muted px-1.5 text-[10px] font-normal text-muted-foreground">{channel === "IN_APP" ? "In-app" : channel}</span>{overridden && <span className="rounded bg-indigo-50 px-1.5 text-[10px] text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">customised</span>}</div>
        {subject && <div className="mt-0.5 truncate text-xs font-medium text-muted-foreground">{subject}</div>}
        <div className="line-clamp-2 text-xs text-muted-foreground">{body}</div>
      </div>
      {!disabled && (
        <div className="flex shrink-0 gap-1">
          {overridden && <Button size="sm" variant="ghost" loading={reset.pending} onClick={() => reset.exec(slug, k, channel)}>Reset</Button>}
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Edit</Button>
        </div>
      )}
      <FormDialog open={open} onOpenChange={setOpen} title={`${name} — ${channel}`} description={`Placeholders: ${vars.map((v) => `{{${v}}}`).join(" ")}`} wide initial={{ key: k, channel, subject: subject ?? "", body, isActive: true }}
        fields={[...(channel === "EMAIL" || channel === "IN_APP" ? [{ name: "subject", label: "Subject", span: 2 as const }] : []), { name: "body", label: "Message", type: "textarea" as const }]}
        action={(v) => upsertOrgTemplateAction(slug, { ...v, key: k, channel })} />
    </div>
  );
}
