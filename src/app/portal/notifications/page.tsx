import { getPortal } from "@/server/web/session";
import { markPortalReadAction } from "@/server/actions/portal";
import { EmptyState, PageHeader, Section } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { cn, fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Notifications" };

export default async function PortalNotifications() {
  const p = await getPortal();
  const rows = await p.db((tx) => tx.notification.findMany({ where: { studentId: p.student.id, channel: "IN_APP", recipientType: "STUDENT" }, orderBy: { createdAt: "desc" }, take: 100 }));
  return (
    <>
      <PageHeader title="Notifications" actions={<form action={async () => { "use server"; await markPortalReadAction(); }}><Button size="sm" variant="outline">Mark all read</Button></form>} />
      <Section flush>
        {rows.length === 0 ? <EmptyState title="No notifications yet" /> : (
          <ul className="divide-y">{rows.map((n) => (
            <li key={n.id} className={cn("flex gap-3 px-5 py-3", !n.readAt && "bg-primary/[0.03]")}>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} />
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{n.subject}</div><div className="whitespace-pre-line text-sm text-muted-foreground">{n.body}</div></div>
              <div className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(n.createdAt, p.org.timezone)}</div>
            </li>
          ))}</ul>
        )}
      </Section>
    </>
  );
}
