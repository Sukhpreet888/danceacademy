import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgCtx } from "@/server/web/session";
import { guard } from "@/server/web/present";
import { orgOptions } from "@/server/queries/options";
import { addDaysStr, localRangeToUtc, todayStr } from "@/server/tz";
import { EmptyState, KV, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { MemberDialog } from "@/components/org/dialogs";
import { ActionButton } from "@/components/app/form";
import { setMemberActiveAction } from "@/server/actions/org";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/utils";

export default async function StaffMember({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "staff.view");
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const range = localRangeToUtc(today, addDaysStr(today, 13), tz);
  const m = await ctx.db((tx) => tx.organisationMember.findFirst({
    where: { id },
    include: {
      user: true, role: { include: { permissions: { include: { permission: true } } } },
      batchAssignments: { include: { batch: { include: { service: true } } } },
      sessions: { where: { startsAt: range }, include: { batch: true }, orderBy: { startsAt: "asc" } },
      demoBookings: { where: { slotStart: { gte: range.gte }, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } }, include: { batch: true }, orderBy: { slotStart: "asc" } },
      events: { where: { endsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" } },
    },
  }));
  if (!m) notFound();
  const manage = ctx.perms.has("staff.manage") && !ctx.readOnly;
  const opts = manage ? await orgOptions(ctx) : null;
  const hours = m.sessions.filter((s) => s.status === "SCHEDULED").reduce((a, s) => a + (s.endsAt.getTime() - s.startsAt.getTime()) / 3_600_000, 0);
  const byDay = new Map<string, typeof m.sessions>();
  for (const s of m.sessions) { const k = fmtDate(s.startsAt, tz, "yyyy-MM-dd"); byDay.set(k, [...(byDay.get(k) ?? []), s]); }
  return (
    <>
      <PageHeader
        back={{ href: `/o/${slug}/staff`, label: "Staff" }}
        title={<span className="flex items-center gap-3"><Avatar name={m.user.name} src={m.user.avatarUrl} color={m.calendarColor} className="size-10" />{m.user.name}<StatusBadge status={m.status} /></span>}
        description={`${m.title ?? m.role.name} · ${m.user.email}${m.phone ? ` · ${m.phone}` : ""}`}
        actions={<>
          <Button asChild variant="outline" size="sm"><Link href={`/o/${slug}/calendar?staff=${m.id}&view=week`}>View calendar</Link></Button>
          {manage && opts && <MemberDialog slug={slug} memberId={m.id} roles={opts.roles} initial={{ roleId: m.roleId, title: m.title ?? "", phone: m.phone ?? "", bio: m.bio ?? "", calendarColor: m.calendarColor }} />}
          {manage && m.userId !== ctx.actor.userId && (m.status === "ACTIVE"
            ? <ActionButton action={setMemberActiveAction.bind(null, slug, m.id, false)} confirm={`Deactivate ${m.user.name}? They will lose access immediately. Their history is kept.`} variant="ghost" destructive>Deactivate</ActionButton>
            : <ActionButton action={setMemberActiveAction.bind(null, slug, m.id, true)} variant="outline">Reactivate</ActionButton>)}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <Section title="Schedule — next 14 days" description={`${m.sessions.filter((s) => s.status === "SCHEDULED").length} classes · ${hours.toFixed(1)} teaching hours · ${m.demoBookings.length} demos`} flush>
            {m.sessions.length === 0 ? <EmptyState title="No classes in the next two weeks" /> : (
              <div className="divide-y">
                {[...byDay.entries()].map(([day, list]) => (
                  <div key={day} className="flex gap-4 px-5 py-3">
                    <div className="w-24 shrink-0 text-sm font-medium">{fmtDate(list[0]!.startsAt, tz, "EEE d MMM")}</div>
                    <div className="flex flex-1 flex-wrap gap-2">
                      {list.map((s) => (
                        <span key={s.id} className={`rounded-md border px-2 py-1 text-xs ${s.status !== "SCHEDULED" && s.status !== "COMPLETED" ? "text-muted-foreground line-through" : ""}`}>{fmtTime(s.startsAt, tz)} · {s.batch.name}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
          <Section title="Upcoming demos" flush>
            {m.demoBookings.length === 0 ? <EmptyState title="No demos assigned" /> : (
              <ul className="divide-y">{m.demoBookings.map((d) => <li key={d.id} className="flex justify-between px-5 py-2.5 text-sm"><span>{d.studentName} · {d.batch.name}</span><span className="text-xs text-muted-foreground">{fmtDateTime(d.slotStart, tz)}</span></li>)}</ul>
            )}
          </Section>
        </div>
        <div className="flex flex-col gap-4">
          <Section title="Assigned batches">
            {m.batchAssignments.length === 0 ? <p className="text-sm text-muted-foreground">Not assigned to any batch.</p> : (
              <ul className="flex flex-col gap-2">{m.batchAssignments.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 text-sm"><Link href={`/o/${slug}/batches/${a.batchId}`} className="hover:underline">{a.batch.name}</Link>{a.isPrimary && <Badge tone="indigo">Primary</Badge>}</li>)}</ul>
            )}
          </Section>
          <Section title="Role & permissions">
            <KV cols={1} items={[["Role", m.role.name], ["Joined", m.joinedAt ? fmtDate(m.joinedAt, tz) : "—"], ["Last sign-in", m.user.lastLoginAt ? fmtDateTime(m.user.lastLoginAt, tz) : "Never"]]} />
            <ul className="mt-4 flex flex-col gap-1 text-xs text-muted-foreground">{m.role.permissions.map((p) => <li key={p.permissionKey}>✓ {p.permission.label}</li>)}</ul>
          </Section>
          {m.events.length > 0 && (
            <Section title="Unavailability">
              <ul className="flex flex-col gap-1 text-sm">{m.events.map((e) => <li key={e.id}>{e.title} · <span className="text-muted-foreground">{fmtDate(e.startsAt, tz, "d MMM")}</span></li>)}</ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
