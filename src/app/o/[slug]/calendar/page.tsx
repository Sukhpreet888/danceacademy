import { getOrgCtx } from "@/server/web/session";
import { orgCalendar, type CalView } from "@/server/queries/calendar";
import { orgOptions } from "@/server/queries/options";
import { todayStr } from "@/server/tz";
import type { SP } from "@/server/web/present";
import { PageHeader } from "@/components/app/page";
import { Calendar } from "@/components/app/calendar";
import { FilterSelect } from "@/components/app/filters";
import { EventDialog } from "@/components/org/dialogs";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const view = (["day", "week", "month", "agenda"].includes(sp.view ?? "") ? sp.view : "week") as CalView;
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : todayStr(ctx.org.timezone);
  const [data, opts] = await Promise.all([orgCalendar(ctx, view, anchor, { batchId: sp.batch, staffId: sp.staff }), orgOptions(ctx)]);
  const staffMode = ctx.assignedBatchIds !== null;
  return (
    <>
      <PageHeader
        title={staffMode ? "My calendar" : "Calendar"}
        description={`Classes, demos, holidays and staff availability · times in ${ctx.org.timezone.replace("_", " ")}`}
        actions={!ctx.readOnly && <EventDialog slug={slug} staff={opts.staff} canManageAll={ctx.perms.has("calendar.manage")} memberId={ctx.member?.id} />}
      />
      <Calendar
        events={data.events} view={view} anchor={anchor} from={data.from} to={data.to} today={data.today} slug={slug}
        filters={<>
          <FilterSelect param="batch" placeholder="All batches" className="sm:w-48" options={opts.batchOpts.filter((b) => !ctx.assignedBatchIds || ctx.assignedBatchIds.includes(b.value)).map((b) => ({ value: b.value, label: b.label }))} />
          {!staffMode && <FilterSelect param="staff" placeholder="All staff" className="sm:w-44" options={opts.staff} />}
        </>}
      />
    </>
  );
}
