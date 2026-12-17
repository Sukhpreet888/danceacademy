import { asPlatform } from "@/server/db";
import { KV, PageHeader, Section } from "@/components/app/page";
import { PlatformSettingsForm, SubjectListForm, TestEmailForm } from "@/components/admin/dialogs";
import { subjectList } from "@/server/marketplace/tutoring";
import { emailDeliveryConfigured } from "@/server/notify/adapters";
import { ActionButton } from "@/components/app/form";
import { runJobsNowAction } from "@/server/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime, formatMoney } from "@/lib/utils";
import { PLANS } from "@/lib/marketplace";
import { platformPayTo } from "@/server/marketplace/payments";
import { PayQr, PlatformQrForm } from "@/components/market/payments";

export const metadata = { title: "Platform settings" };

export default async function SettingsPage() {
  const [setting, runs, queue] = await asPlatform((tx) => Promise.all([
    tx.platformSetting.findUnique({ where: { key: "general" } }),
    tx.jobRun.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    tx.notification.groupBy({ by: ["status", "channel"], _count: true }),
  ]));
  const [payTo, subjects] = await Promise.all([platformPayTo(), subjectList()]);
  const v = (setting?.value ?? { supportEmail: "support@batchwise.app", allowSelfRegistration: true, defaultTrialDays: 30, maintenanceBanner: "" }) as Record<string, unknown>;
  return (
    <>
      <PageHeader title="Platform settings & background jobs" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="General" actions={<PlatformSettingsForm initial={v} />}>
          <KV items={[["Support email", String(v.supportEmail ?? "—")], ["Self-registration", v.allowSelfRegistration ? "Allowed" : "Disabled"], ["Trial length", `${v.defaultTrialDays ?? 30} days`], ["Maintenance banner", String(v.maintenanceBanner || "—")]]} />
        </Section>
        <Section title="Subscription payment QR" description="Teachers scan this to pay their subscription, then upload a screenshot for approval (Marketplace → Payment approvals)." actions={<PlatformQrForm initial={payTo} />}>
          <div className="max-w-64"><PayQr to={payTo} amountLabel={`${formatMoney(PLANS.MONTHLY.price)} / ${formatMoney(PLANS.YEARLY.price)}`} /></div>
        </Section>
        <Section title="Subjects" description="Teachers tick the subjects they teach from this list; students choose one." actions={<SubjectListForm subjects={subjects} />}>
          <div className="flex flex-wrap gap-1.5">{subjects.map((s) => <Badge key={s}>{s}</Badge>)}</div>
        </Section>
        <Section title="Email delivery" description="Configured with server environment variables (EMAIL_PROVIDER, SMTP_*, EMAIL_FROM)." actions={<TestEmailForm />}>
          <KV items={[
            ["Provider", process.env.EMAIL_PROVIDER ?? "log"],
            ["Status", emailDeliveryConfigured() ? <Badge key="s" tone="green" dot>Sending emails</Badge> : <Badge key="s" tone="amber" dot>Not configured — emails are only logged</Badge>],
            ["SMTP host", process.env.SMTP_HOST || "—"],
            ["From address", process.env.EMAIL_FROM || "—"],
          ]} />
        </Section>
        <Section title="Notification queue" description="Delivered by the worker (npm run worker) or the /api/cron/tick endpoint." flush>
          <Table><THead><TR><TH>Channel</TH><TH>Status</TH><TH className="text-right">Messages</TH></TR></THead>
            <TBody>{queue.sort((a, b) => a.channel.localeCompare(b.channel)).map((q) => <TR key={q.channel + q.status}><TD className="text-xs">{q.channel}</TD><TD className="text-xs">{q.status}</TD><TD className="text-right tabular-nums">{q._count}</TD></TR>)}</TBody></Table>
        </Section>
        <Section title="Background job runs" description="Reminder scans, session generation, overdue marking & late fees." className="lg:col-span-2" actions={<ActionButton action={runJobsNowAction} variant="outline">Run all jobs now</ActionButton>} flush>
          <Table><THead><TR><TH>Job</TH><TH>Started</TH><TH>Result</TH><TH>Detail</TH></TR></THead>
            <TBody>{runs.map((r) => <TR key={r.id}><TD className="font-mono text-xs">{r.job}</TD><TD className="text-xs">{fmtDateTime(r.startedAt)}</TD><TD>{r.ok == null ? <Badge tone="blue">Running</Badge> : r.ok ? <Badge tone="green">OK</Badge> : <Badge tone="red">Failed</Badge>}</TD><TD className="max-w-md truncate font-mono text-[11px] text-muted-foreground">{JSON.stringify(r.detail)}</TD></TR>)}</TBody></Table>
        </Section>
      </div>
    </>
  );
}
