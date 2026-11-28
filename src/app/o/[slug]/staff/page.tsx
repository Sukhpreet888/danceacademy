import Link from "next/link";
import { Users } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { guard } from "@/server/web/present";
import { orgOptions } from "@/server/queries/options";
import { addDaysStr, localRangeToUtc, todayStr } from "@/server/tz";
import { EmptyState, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { InviteStaffDialog } from "@/components/org/dialogs";
import { ActionButton } from "@/components/app/form";
import { revokeInviteAction } from "@/server/actions/org";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDate, fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Staff" };

export default async function StaffPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "staff.view");
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const week = localRangeToUtc(today, addDaysStr(today, 6), tz);
  const [members, invites, opts] = await Promise.all([
    ctx.db((tx) => tx.organisationMember.findMany({
      include: {
        user: true, role: true,
        batchAssignments: { include: { batch: { select: { name: true, status: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } } } },
        _count: { select: { sessions: { where: { startsAt: week, status: "SCHEDULED" } }, demoBookings: { where: { slotStart: week, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } } } } },
      },
      orderBy: [{ status: "asc" }, { user: { name: "asc" } }],
    })),
    ctx.db((tx) => tx.invitation.findMany({ where: { kind: "STAFF", acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, include: { role: true }, orderBy: { createdAt: "desc" } })),
    orgOptions(ctx),
  ]);
  const manage = ctx.perms.has("staff.manage") && !ctx.readOnly;
  return (
    <>
      <PageHeader title="Staff" description="Team members, roles, batch assignments and weekly workload." actions={manage && <InviteStaffDialog slug={slug} roles={opts.roles} />} />
      {invites.length > 0 && (
        <Section title="Pending invitations" className="mb-6" flush>
          <ul className="divide-y">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <div className="min-w-0 flex-1"><span className="font-medium">{i.name}</span> <span className="text-muted-foreground">· {i.email} · {i.role?.name}</span></div>
                <span className="text-xs text-muted-foreground">expires {fmtDate(i.expiresAt, tz, "d MMM")}</span>
                {manage && <ActionButton action={revokeInviteAction.bind(null, slug, i.id)} confirm={`Revoke the invitation for ${i.email}?`} variant="ghost" destructive>Revoke</ActionButton>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section flush>
        {members.length === 0 ? <EmptyState icon={<Users />} title="No staff yet" /> : (
          <Table>
            <THead><TR><TH>Name</TH><TH>Role</TH><TH>Batches</TH><TH className="text-right">Students</TH><TH className="text-right">Classes (7d)</TH><TH className="text-right">Demos (7d)</TH><TH>Status</TH></TR></THead>
            <TBody>
              {members.map((m) => {
                const live = m.batchAssignments.filter((a) => a.batch.status === "ACTIVE" || a.batch.status === "UPCOMING");
                return (
                  <TR key={m.id} className={m.status === "DEACTIVATED" ? "opacity-60" : ""}>
                    <TD>
                      <Link href={`/o/${slug}/staff/${m.id}`} className="flex items-center gap-2.5">
                        <Avatar name={m.user.name} src={m.user.avatarUrl} color={m.calendarColor} />
                        <span><span className="block font-medium hover:underline">{m.user.name}</span><span className="text-xs text-muted-foreground">{m.title ?? m.user.email}</span></span>
                      </Link>
                    </TD>
                    <TD><Badge tone={m.role.key === "ORG_ADMIN" ? "indigo" : m.role.isSystem ? "gray" : "purple"}>{m.role.name}</Badge></TD>
                    <TD className="max-w-[240px] text-xs">{live.map((a) => <span key={a.id} className="mr-1">{a.batch.name}{a.isPrimary ? "★" : ""}{live.at(-1) !== a ? "," : ""}</span>)}{!live.length && <span className="text-muted-foreground">—</span>}</TD>
                    <TD className="text-right tabular-nums">{live.reduce((a, b) => a + b.batch._count.enrolments, 0)}</TD>
                    <TD className="text-right tabular-nums">{m._count.sessions}</TD>
                    <TD className="text-right tabular-nums">{m._count.demoBookings}</TD>
                    <TD><StatusBadge status={m.status} /></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Section>
      <p className="mt-3 text-xs text-muted-foreground">★ primary instructor · Last updated {fmtDateTime(new Date(), tz)}</p>
    </>
  );
}
