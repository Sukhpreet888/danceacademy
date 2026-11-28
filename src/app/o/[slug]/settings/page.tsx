import { getOrgCtx } from "@/server/web/session";
import { guard, type SP } from "@/server/web/present";
import { DEFAULT_TEMPLATES, defaultFor } from "@/server/notify/templates";
import { PERMISSIONS } from "@/lib/permissions";
import { EmptyState, PageHeader, Pagination, Section, TabLinks } from "@/components/app/page";
import { ProfileForm, RulesForm, TemplateRow } from "@/components/org/settings-forms";
import { RoleDialog } from "@/components/org/dialogs";
import { SearchInput, Toolbar } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "org.settings", "staff.manage", "notifications.templates", "audit.view");
  const tabs = [
    ...(ctx.perms.has("org.settings") ? [{ key: "profile", label: "Organisation profile" }] : []),
    ...(ctx.perms.has("org.settings") || ctx.perms.has("notifications.templates") ? [{ key: "reminders", label: "Reminders & fees" }] : []),
    ...(ctx.perms.has("notifications.templates") ? [{ key: "templates", label: "Message templates" }] : []),
    ...(ctx.perms.has("staff.manage") ? [{ key: "roles", label: "Roles & permissions" }] : []),
    { key: "integrations", label: "Integrations" },
    ...(ctx.perms.has("audit.view") ? [{ key: "audit", label: "Audit log" }] : []),
  ];
  const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : tabs[0]!.key;
  const ro = ctx.readOnly;
  const tz = ctx.org.timezone;

  const [org, settings] = await ctx.db((tx) => Promise.all([tx.organisation.findUniqueOrThrow({ where: { id: ctx.org.id } }), tx.organisationSettings.findUniqueOrThrow({ where: { organisationId: ctx.org.id } })]));

  return (
    <>
      <PageHeader title="Settings" description={`Configure ${org.name}. Your public page: /organisation/${org.slug}`} />
      <TabLinks base={`/o/${slug}/settings`} current={tab} tabs={tabs} />

      {tab === "profile" && (
        <Section title="Organisation profile" description="Shown on your public page, receipts and messages." className="max-w-3xl">
          <ProfileForm slug={slug} disabled={ro} initial={Object.fromEntries(Object.entries(org).map(([k, v]) => [k, v ?? ""]))} />
        </Section>
      )}

      {tab === "reminders" && (
        <Section title="Reminders, notifications & fees" className="max-w-3xl">
          <RulesForm slug={slug} disabled={ro} initial={{ ...settings, classReminderOffsets: settings.classReminderOffsets.join(", "), feeReminderDaysBefore: settings.feeReminderDaysBefore.join(", "), lateFeeAmount: String(settings.lateFeeAmount / 100) }} />
        </Section>
      )}

      {tab === "templates" && <TemplatesTab slug={slug} ro={ro} />}
      {tab === "roles" && <RolesTab slug={slug} ro={ro} />}

      {tab === "integrations" && (
        <Section title="Messaging & storage providers" description="Providers are configured with server-side environment variables. Secrets are never shown in the browser." className="max-w-3xl" flush>
          <Table>
            <THead><TR><TH>Channel</TH><TH>Provider</TH><TH>Status</TH></TR></THead>
            <TBody>
              {[
                ["Email", process.env.EMAIL_PROVIDER ?? "log", process.env.EMAIL_PROVIDER === "smtp" ? !!process.env.SMTP_HOST : true],
                ["SMS", process.env.SMS_PROVIDER ?? "log", process.env.SMS_PROVIDER === "twilio" ? !!process.env.TWILIO_ACCOUNT_SID : process.env.SMS_PROVIDER === "webhook" ? !!process.env.NOTIFY_WEBHOOK_URL : true],
                ["WhatsApp", process.env.WHATSAPP_PROVIDER ?? "log", process.env.WHATSAPP_PROVIDER === "meta" ? !!process.env.META_WA_TOKEN : process.env.WHATSAPP_PROVIDER === "twilio" ? !!process.env.TWILIO_ACCOUNT_SID : true],
                ["In-app", "built-in", true],
                ["File storage", process.env.STORAGE_PROVIDER ?? "local", process.env.STORAGE_PROVIDER === "supabase" ? !!process.env.SUPABASE_URL : true],
              ].map(([c, p, ok]) => (
                <TR key={c as string}><TD className="font-medium">{c as string}</TD><TD className="font-mono text-xs">{p as string}{p === "log" && <span className="ml-2 font-sans text-muted-foreground">(development: messages are logged, not sent)</span>}</TD><TD>{ok ? <Badge tone="green" dot>Configured</Badge> : <Badge tone="red" dot>Missing credentials</Badge>}</TD></TR>
              ))}
            </TBody>
          </Table>
        </Section>
      )}

      {tab === "audit" && <AuditTab ctxSlug={slug} q={sp.q} page={Number(sp.page ?? 1)} tz={tz} />}
    </>
  );

  async function TemplatesTab({ slug, ro }: { slug: string; ro: boolean }) {
    const overrides = await ctx.db((tx) => tx.notificationTemplate.findMany({ where: { organisationId: ctx.org.id } }));
    const platform = await ctx.db((tx) => tx.notificationTemplate.findMany({ where: { organisationId: null } }));
    const keys = Object.entries(DEFAULT_TEMPLATES).filter(([k]) => !k.startsWith("org.") && !k.startsWith("auth.") && k !== "staff.invite");
    return (
      <Section title="Message templates" description="Customise wording per channel. Use {{placeholders}} for dynamic values." flush>
        <div className="divide-y">
          {keys.flatMap(([k, def]) => (["EMAIL", "WHATSAPP", "SMS", "IN_APP"] as const).map((ch) => {
            const o = overrides.find((x) => x.key === k && x.channel === ch);
            const p = platform.find((x) => x.key === k && x.channel === ch);
            const d = defaultFor(k, ch)!;
            return <TemplateRow key={`${k}-${ch}`} slug={slug} k={k} channel={ch} name={def.name} subject={(o ?? p)?.subject ?? (ch === "EMAIL" || ch === "IN_APP" ? d.subject : null)} body={(o ?? p)?.body ?? d.body} overridden={!!o} vars={def.vars} disabled={ro} />;
          }))}
        </div>
      </Section>
    );
  }

  async function RolesTab({ slug, ro }: { slug: string; ro: boolean }) {
    const roles = await ctx.db((tx) => tx.role.findMany({ include: { permissions: true, _count: { select: { members: true } } }, orderBy: [{ isSystem: "desc" }, { name: "asc" }] }));
    return (
      <Section title="Roles & permissions" description="System roles are a starting point — adjust them or create custom roles. Organisation Admin always has full access." actions={!ro && <RoleDialog slug={slug} />} flush>
        <ul className="divide-y">
          {roles.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row">
              <div className="w-56 shrink-0">
                <div className="flex items-center gap-2 font-medium">{r.name}{!r.isSystem && <Badge tone="purple">Custom</Badge>}</div>
                <div className="text-xs text-muted-foreground">{r.description} · {r._count.members} member{r._count.members === 1 ? "" : "s"}</div>
              </div>
              <div className="flex flex-1 flex-wrap gap-1">{r.permissions.map((p) => <Badge key={p.permissionKey} tone="gray">{PERMISSIONS[p.permissionKey as keyof typeof PERMISSIONS]?.label ?? p.permissionKey}</Badge>)}</div>
              {!ro && r.key !== "ORG_ADMIN" && <div><RoleDialog slug={slug} id={r.id} initial={{ name: r.name, description: r.description ?? "", permissions: r.permissions.map((p) => p.permissionKey) }} /></div>}
            </li>
          ))}
        </ul>
      </Section>
    );
  }

  async function AuditTab({ ctxSlug, q, page, tz }: { ctxSlug: string; q?: string; page: number; tz: string }) {
    const where = { organisationId: ctx.org.id, ...(q ? { OR: [{ summary: { contains: q, mode: "insensitive" as const } }, { actorName: { contains: q, mode: "insensitive" as const } }, { action: { contains: q } }] } : {}) };
    const [rows, total] = await ctx.db((tx) => Promise.all([tx.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 50 }), tx.auditLog.count({ where })]));
    return (
      <Section flush>
        <Toolbar><SearchInput placeholder="Search actions, people…" /></Toolbar>
        {rows.length === 0 ? <EmptyState title="No activity" /> : (
          <Table>
            <THead><TR><TH>When</TH><TH>Who</TH><TH>Action</TH><TH>Details</TH></TR></THead>
            <TBody>{rows.map((a) => (
              <TR key={a.id}>
                <TD className="whitespace-nowrap text-xs">{fmtDateTime(a.createdAt, tz)}</TD>
                <TD className="text-xs">{a.actorName}{a.supportMode && <Badge tone="amber" className="ml-1">Support</Badge>}</TD>
                <TD className="font-mono text-[11px]">{a.action}</TD>
                <TD className="max-w-lg text-xs">{a.summary}</TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={50} total={total} href={(p) => `/o/${ctxSlug}/settings?tab=audit&page=${p}${q ? `&q=${q}` : ""}`} />
      </Section>
    );
  }
}
