import Link from "next/link";
import { BookOpen, Clock, Layers } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { guard, type SP } from "@/server/web/present";
import { EmptyState, PageHeader, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput } from "@/components/app/filters";
import { ServiceDialog } from "@/components/org/dialogs";
import { ActionButton } from "@/components/app/form";
import { archiveServiceAction } from "@/server/actions/org";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Services" };

export default async function ServicesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "services.view");
  const manage = ctx.perms.has("services.manage") && !ctx.readOnly;
  const services = await ctx.db((tx) =>
    tx.service.findMany({
      where: { deletedAt: null, ...(sp.status ? { status: sp.status as never } : { status: { not: "ARCHIVED" } }), ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { category: { contains: sp.q, mode: "insensitive" } }] } : {}) },
      include: { batches: { where: { deletedAt: null }, select: { status: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } } },
      orderBy: { name: "asc" },
    }),
  );
  return (
    <>
      <PageHeader title="Services" description="Courses and programmes your organisation offers." actions={manage && <ServiceDialog slug={slug} />} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchInput placeholder="Search services…" />
        <FilterSelect param="status" placeholder="Active & inactive" options={[{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "ARCHIVED", label: "Archived" }]} />
      </div>
      {services.length === 0 ? (
        <Card><EmptyState icon={<BookOpen />} title="No services yet" description="Create your first service, e.g. “French Language” or “Class 10 Maths”." action={manage && <ServiceDialog slug={slug} />} /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {services.map((s) => {
            const live = s.batches.filter((b) => b.status === "ACTIVE" || b.status === "UPCOMING");
            const students = s.batches.reduce((a, b) => a + b._count.enrolments, 0);
            return (
              <Card key={s.id} className="flex flex-col overflow-hidden">
                <div className="relative h-32 bg-gradient-to-br from-indigo-100 to-violet-100 dark:from-indigo-500/10 dark:to-violet-500/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.imageUrl && <img src={s.imageUrl} alt="" className="size-full object-cover" />}
                  <div className="absolute left-3 top-3"><StatusBadge status={s.status} /></div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/o/${slug}/batches?service=${s.id}`} className="font-semibold hover:underline">{s.name}</Link>
                    {s.category && <Badge tone="indigo">{s.category}</Badge>}
                  </div>
                  {s.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{s.description}</p>}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><Layers className="size-3.5" />{live.length} active batch{live.length === 1 ? "" : "es"}</span>
                    <span>{students} students</span>
                    {s.durationValue && <span className="flex items-center gap-1"><Clock className="size-3.5" />{s.durationValue} {humanize(s.durationUnit ?? "")}</span>}
                    {s.priceFrom != null && <span>from {formatMoney(s.priceFrom)}</span>}
                    <span>{s.demoAvailable ? "Demos on" : "Demos off"}</span>
                  </div>
                  {manage && (
                    <div className="mt-auto flex gap-2 pt-4">
                      <ServiceDialog slug={slug} id={s.id} initial={{ ...s, priceFrom: s.priceFrom != null ? String(s.priceFrom / 100) : "", durationValue: s.durationValue ?? "" }} />
                      {s.status !== "ARCHIVED" && <ActionButton action={archiveServiceAction.bind(null, slug, s.id)} confirm={`Archive ${s.name}? It will be hidden from public pages. Existing records are kept.`} variant="ghost" destructive>Archive</ActionButton>}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
