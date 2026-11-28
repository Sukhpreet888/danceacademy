import Link from "next/link";
import { Bell } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getOrgCtx } from "@/server/web/session";
import type { SP } from "@/server/web/present";
import { orgOptions } from "@/server/queries/options";
import { EmptyState, PageHeader, Pagination, StatCard, StatusBadge, TabLinks } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { AnnounceDialog } from "@/components/org/announce";
import { ActionButton } from "@/components/app/form";
import { retryNotificationAction } from "@/server/actions/org";
import { markNotificationsReadAction } from "@/server/actions/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn, fmtDateTime, humanize } from "@/lib/utils";

export const metadata = { title: "Notifications" };
const PAGE = 40;

export default async function NotificationsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const send = ctx.perms.has("notifications.send");
  const tab = send ? sp.tab ?? "outbox" : "inbox";
  const page = Math.max(1, Number(sp.page ?? 1));
  const where: Prisma.NotificationWhereInput = tab === "inbox"
    ? { recipientUserId: ctx.actor.userId ?? "-", channel: "IN_APP" }
    : { organisationId: ctx.org.id, ...(sp.status ? { status: sp.status as never } : {}), ...(sp.channel ? { channel: sp.channel as never } : {}), ...(sp.template ? { templateKey: sp.template } : {}), ...(sp.q ? { OR: [{ recipientName: { contains: sp.q, mode: "insensitive" } }, { toAddress: { contains: sp.q } }, { subject: { contains: sp.q, mode: "insensitive" } }] } : {}) };
  const [rows, total, stats, opts] = await Promise.all([
    ctx.db((tx) => tx.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE })),
    ctx.db((tx) => tx.notification.count({ where })),
    send ? ctx.db((tx) => tx.notification.groupBy({ by: ["status"], where: { organisationId: ctx.org.id, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: true })) : Promise.resolve([]),
    send ? orgOptions(ctx) : Promise.resolve(null),
  ]);
  const c = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <>
      <PageHeader title="Notifications" description={send ? "Every message queued by the platform — cancellations, reminders, receipts and announcements — with delivery status." : "Messages sent to you."}
        actions={<>
          {tab === "inbox" && <form action={async () => { "use server"; await markNotificationsReadAction(); }}><Button size="sm" variant="outline">Mark all read</Button></form>}
          {send && !ctx.readOnly && opts && <AnnounceDialog slug={slug} targets={[...opts.services.map((s) => ({ value: `service:${s.value}`, label: `Service: ${s.label}` })), ...opts.batchOpts.map((b) => ({ value: `batch:${b.value}`, label: `Batch: ${b.label}` }))]} />}
          {ctx.perms.has("notifications.templates") && <Button asChild size="sm" variant="outline"><Link href={`/o/${slug}/settings?tab=reminders`}>Reminder rules & templates</Link></Button>}
        </>} />
      {send && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Delivered (30 days)" value={c("SENT")} tone="green" />
            <StatCard label="Queued" value={c("QUEUED") + c("SENDING")} tone="blue" />
            <StatCard label="Failed" value={c("FAILED")} tone={c("FAILED") ? "red" : "default"} href={`?tab=outbox&status=FAILED`} />
            <StatCard label="Skipped" value={c("SKIPPED")} hint="e.g. reminders for cancelled classes" />
          </div>
          <TabLinks base={`/o/${slug}/notifications`} current={tab} tabs={[{ key: "outbox", label: "Organisation outbox" }, { key: "inbox", label: "My inbox" }]} />
        </>
      )}
      <Card>
        {tab === "outbox" && (
          <Toolbar>
            <SearchInput placeholder="Recipient or subject…" />
            <FilterSelect param="status" placeholder="Any status" options={["QUEUED", "SENDING", "SENT", "FAILED", "SKIPPED"].map((s) => ({ value: s, label: humanize(s) }))} />
            <FilterSelect param="channel" placeholder="Any channel" options={["EMAIL", "SMS", "WHATSAPP", "IN_APP"].map((s) => ({ value: s, label: s === "IN_APP" ? "In-app" : humanize(s) }))} />
            <FilterSelect param="template" placeholder="Any type" options={["class.cancelled", "class.rescheduled", "class.reminder", "fee.reminder.upcoming", "fee.reminder.due_today", "fee.reminder.overdue", "payment.receipt", "demo.booking.received", "demo.confirmed", "announcement", "enrolment.welcome"].map((s) => ({ value: s, label: s }))} />
          </Toolbar>
        )}
        {rows.length === 0 ? <EmptyState icon={<Bell />} title="Nothing here yet" /> : tab === "inbox" ? (
          <ul className="divide-y">
            {rows.map((n) => (
              <li key={n.id} className={cn("flex gap-3 px-5 py-3", !n.readAt && "bg-primary/[0.03]")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} />
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{n.subject}</div><div className="whitespace-pre-line text-sm text-muted-foreground">{n.body}</div></div>
                <div className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(n.createdAt, tz)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <Table>
            <THead><TR><TH>Queued</TH><TH>Recipient</TH><TH>Channel</TH><TH>Message</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {rows.map((n) => (
                <TR key={n.id}>
                  <TD className="whitespace-nowrap text-xs">{fmtDateTime(n.createdAt, tz)}</TD>
                  <TD className="text-xs"><div className="font-medium">{n.recipientName}</div><div className="text-muted-foreground">{humanize(n.recipientType)}{n.toAddress ? ` · ${n.toAddress}` : ""}</div></TD>
                  <TD className="text-xs">{n.channel === "IN_APP" ? "In-app" : humanize(n.channel)}</TD>
                  <TD className="max-w-md text-xs"><div className="font-medium">{n.subject}</div><div className="line-clamp-2 text-muted-foreground">{n.body}</div></TD>
                  <TD><div className="flex flex-col items-start gap-0.5"><StatusBadge status={n.status} />{n.attempts > 1 && <span className="text-[10px] text-muted-foreground">{n.attempts} attempts</span>}{n.lastError && <span className="max-w-[160px] truncate text-[10px] text-muted-foreground" title={n.lastError}>{n.lastError}</span>}</div></TD>
                  <TD>{n.status === "FAILED" && !ctx.readOnly && <ActionButton action={retryNotificationAction.bind(null, slug, n.id)} variant="ghost">Retry</ActionButton>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE} total={total} href={qs} />
      </Card>
    </>
  );
}
