import { asPlatform } from "@/server/db";
import { EmptyState, PageHeader, Section } from "@/components/app/page";
import { AnnouncementDialog } from "@/components/admin/dialogs";
import { ActionButton } from "@/components/app/form";
import { deleteAnnouncementAction } from "@/server/actions/admin";
import { Badge } from "@/components/ui/badge";
import { fmtDate, humanize } from "@/lib/utils";

export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const rows = await asPlatform((tx) => tx.announcement.findMany({ where: { organisationId: null }, orderBy: { publishedAt: "desc" } }));
  return (
    <>
      <PageHeader title="Platform announcements" description="Product news and notices shown across the platform." actions={<AnnouncementDialog />} />
      <Section flush>
        {rows.length === 0 ? <EmptyState title="No announcements" /> : (
          <ul className="divide-y">
            {rows.map((a) => (
              <li key={a.id} className="flex gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">{a.title}<Badge tone="indigo">{humanize(a.audience)}</Badge>{a.expiresAt && a.expiresAt < new Date() && <Badge>Expired</Badge>}</div>
                  <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.body}</p>
                  <div className="mt-1 text-xs text-muted-foreground">Published {fmtDate(a.publishedAt)}{a.expiresAt ? ` · expires ${fmtDate(a.expiresAt)}` : ""}</div>
                </div>
                <ActionButton action={deleteAnnouncementAction.bind(null, a.id)} confirm="Delete this announcement?" variant="ghost" destructive>Delete</ActionButton>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
