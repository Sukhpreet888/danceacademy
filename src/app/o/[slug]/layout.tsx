import { AppShell } from "@/components/app/shell";
import { getOrgCtx, requireAuth } from "@/server/web/session";
import { inboxFor, orgNav, switcherFor } from "@/server/web/nav";
import { endSupportAction } from "@/server/actions/admin";
import { Button } from "@/components/ui/button";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireAuth();
  const ctx = await getOrgCtx(slug);
  const pendingDemos = await ctx.db((tx) =>
    tx.demoBooking.count({ where: { status: "PENDING", ...(ctx.assignedBatchIds ? { OR: [{ batchId: { in: ctx.assignedBatchIds } }, { assignedStaffId: ctx.member?.id }] } : {}) } }),
  );
  const [inbox, switcher] = await Promise.all([inboxFor(auth.user.id, ctx.org.timezone), switcherFor(auth.user.id, slug, auth.user.isSuperAdmin)]);
  if (ctx.supportMode && !switcher.some((s) => s.current)) switcher.push({ label: ctx.org.name, href: `/o/${slug}`, sub: "Support session", current: true });
  const banner = ctx.supportMode ? (
    <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-medium text-amber-950 no-print">
      Super Admin {ctx.supportMode === "READ_ONLY" ? "read-only" : "support"} mode for {ctx.org.name} — every action is audited.
      <form action={endSupportAction}><Button size="sm" variant="outline" className="h-7 border-amber-900/30 bg-amber-100 text-amber-950 hover:bg-amber-50">Exit support mode</Button></form>
    </div>
  ) : null;
  return (
    <AppShell
      brand={ctx.org.name}
      brandSub={ctx.member?.roleName ?? "Support access"}
      logoUrl={ctx.org.logoUrl}
      sections={orgNav(ctx, { pendingDemos })}
      switcher={switcher}
      user={{ name: auth.user.name, email: auth.user.email, avatarUrl: auth.user.avatarUrl }}
      inbox={inbox}
      inboxHref={`/o/${slug}/notifications?tab=inbox`}
      banner={banner}
    >
      {children}
    </AppShell>
  );
}
