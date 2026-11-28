import { asPlatform } from "@/server/db";
import { DEFAULT_TEMPLATES, defaultFor } from "@/server/notify/templates";
import { PageHeader, Section } from "@/components/app/page";
import { PlatformTemplateDialog } from "@/components/admin/dialogs";
import { ActionButton } from "@/components/app/form";
import { resetPlatformTemplateAction } from "@/server/actions/admin";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Notification templates" };

export default async function TemplatesPage() {
  const overrides = await asPlatform((tx) => tx.notificationTemplate.findMany({ where: { organisationId: null } }));
  return (
    <>
      <PageHeader title="Notification templates" description="Platform defaults for every message. Organisations can override these for their own students." />
      <div className="flex flex-col gap-4">
        {Object.entries(DEFAULT_TEMPLATES).map(([k, def]) => (
          <Section key={k} title={<span className="flex items-center gap-2">{def.name} <code className="text-[11px] font-normal text-muted-foreground">{k}</code><Badge tone={def.category === "ESSENTIAL" ? "indigo" : def.category === "REMINDER" ? "blue" : "gray"}>{def.category.toLowerCase()}</Badge></span>} flush>
            <div className="divide-y">
              {(["EMAIL", "WHATSAPP", "SMS", "IN_APP"] as const).map((ch) => {
                const o = overrides.find((x) => x.key === k && x.channel === ch);
                const d = defaultFor(k, ch)!;
                return (
                  <div key={ch} className="flex items-start gap-3 px-5 py-2.5">
                    <span className="w-20 shrink-0 text-xs font-medium text-muted-foreground">{ch === "IN_APP" ? "In-app" : ch}</span>
                    <div className="min-w-0 flex-1 text-xs"><div className="font-medium">{o?.subject ?? (ch === "EMAIL" || ch === "IN_APP" ? d.subject : "")}</div><div className="line-clamp-2 text-muted-foreground">{o?.body ?? d.body}</div></div>
                    {o && <Badge tone="indigo">custom</Badge>}
                    {o && <ActionButton action={resetPlatformTemplateAction.bind(null, k, ch)} variant="ghost">Reset</ActionButton>}
                    <PlatformTemplateDialog k={k} channel={ch} vars={def.vars} initial={{ subject: o?.subject ?? d.subject, body: o?.body ?? d.body, isActive: o?.isActive ?? true }} />
                  </div>
                );
              })}
            </div>
          </Section>
        ))}
      </div>
    </>
  );
}
