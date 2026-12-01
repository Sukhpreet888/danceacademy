import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Phone, MapPin, Cake, Receipt } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { studentScope } from "@/server/context";
import { orgOptions } from "@/server/queries/options";
import { summarise } from "@/server/services/fees";
import { dayStr, todayStr } from "@/server/tz";
import type { SP } from "@/server/web/present";
import { EmptyState, KV, PageHeader, Section, StatusBadge, TabLinks } from "@/components/app/page";
import { EnrolDialog, PaymentDialog, StudentDialog, StudentLoginActions } from "@/components/org/dialogs";
import { ActionButton } from "@/components/app/form";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { deleteStudentAction, inviteStudentPortalAction, setEnrolmentStatusAction } from "@/server/actions/org";
import { InvoiceActions, PaymentRowActions } from "@/components/org/fee-actions";
import { fmtDate, fmtDateTime, fmtDay, formatMoney, humanize, pct } from "@/lib/utils";

export default async function StudentPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const fees = ctx.perms.has("fees.view");
  const tab = sp.tab ?? "overview";
  const s = await ctx.db((tx) =>
    tx.student.findFirst({
      where: { id, deletedAt: null, ...studentScope(ctx) },
      include: {
        guardians: true,
        enrolments: {
          include: {
            batch: { include: { service: true, staff: { where: { isPrimary: true }, include: { member: { include: { user: true } } } } } },
            invoices: { include: { items: true, allocations: true }, orderBy: [{ dueDate: "asc" }, { instalmentNo: "asc" }] },
            payments: { orderBy: { paidAt: "desc" } },
          },
          orderBy: { enrolledOn: "desc" },
        },
        attendance: { include: { session: { include: { batch: true } } }, orderBy: { markedAt: "desc" }, take: 40 },
        demoBookings: { include: { batch: true }, orderBy: { slotStart: "desc" } },
        user: { select: { email: true, lastLoginAt: true } },
      },
    }),
  );
  if (!s) notFound();
  const notes = await ctx.db((tx) => tx.notification.findMany({ where: { studentId: id }, orderBy: { createdAt: "desc" }, take: 40 }));
  const manage = ctx.perms.has("students.manage") && !ctx.readOnly;
  const opts = manage ? await orgOptions(ctx) : null;
  const logins = (ctx.perms.has("students.manage") || ctx.perms.has("students.logins")) && !ctx.readOnly;
  const today = todayStr(tz);
  const summaries = s.enrolments.map((e) => ({ e, sum: summarise(e, e.invoices, e.payments, today) }));
  const totals = summaries.filter((x) => x.e.status !== "CANCELLED").reduce((a, { sum }) => ({ payable: a.payable + sum.finalPayable, paid: a.paid + sum.amountPaid, out: a.out + sum.outstanding }), { payable: 0, paid: 0, out: 0 });
  const present = s.attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
  const payable = summaries.filter((x) => x.e.status !== "CANCELLED").map(({ e, sum }) => ({ value: e.id, label: e.batch.name, outstanding: sum.outstanding }));
  const g = s.guardians[0];
  const nextDue = summaries.map((x) => x.sum.nextDue).filter(Boolean).sort((a, b) => a!.date.getTime() - b!.date.getTime())[0];

  return (
    <>
      <PageHeader
        back={{ href: `/o/${slug}/students`, label: "Students" }}
        title={<span className="flex items-center gap-3"><Avatar name={s.fullName} src={s.photoUrl} className="size-10 text-sm" />{s.fullName}<StatusBadge status={s.status} /></span>}
        description={`${s.studentCode}${s.enrolledAt ? ` · enrolled ${fmtDay(s.enrolledAt)}` : ""}${s.user ? ` · portal login ${s.user.email}${s.user.lastLoginAt ? `, last sign-in ${fmtDateTime(s.user.lastLoginAt, tz)}` : ", never signed in"}` : s.userId ? " · has portal access" : " · no portal login"}`}
        actions={<>
          {fees && ctx.perms.has("fees.manage") && !ctx.readOnly && payable.length > 0 && <PaymentDialog slug={slug} enrolments={payable} />}
          {manage && opts && <EnrolDialog slug={slug} studentId={id} studentInfo={{ email: s.email, hasLogin: !!s.userId }} batches={opts.batchOpts} trigger={<Button variant="outline" size="sm">Enrol in batch</Button>} />}
          {manage && <StudentDialog slug={slug} id={id} login={{ hasLogin: !!s.userId, loginEmail: s.user?.email ?? null, canManage: logins }} initial={{ ...s, dateOfBirth: s.dateOfBirth ? dayStr(s.dateOfBirth) : "", guardianName: g?.name ?? "", guardianRelation: g?.relation ?? "", guardianPhone: g?.phone ?? "", guardianEmail: g?.email ?? "", phone: s.phone ?? "", email: s.email ?? "", photoUrl: s.photoUrl ?? "", addressLine: s.addressLine ?? "", city: s.city ?? "", state: s.state ?? "", postalCode: s.postalCode ?? "", notes: s.notes ?? "" }} />}
          {logins && <StudentLoginActions slug={slug} studentId={id} hasLogin={!!s.userId} email={s.email} loginEmail={s.user?.email ?? null} />}
          {manage && !s.userId && s.email && <ActionButton action={inviteStudentPortalAction.bind(null, slug, id)} variant="outline">Invite to portal</ActionButton>}
          {manage && <ActionButton action={deleteStudentAction.bind(null, slug, id)} confirm={`Archive ${s.fullName}? Active enrolments are dropped. Payment history is retained.`} variant="ghost" destructive>Archive</ActionButton>}
        </>}
      />
      {fees && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-lg border bg-card p-4"><div className="text-xs text-muted-foreground">Total payable</div><div className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(totals.payable)}</div></div>
          <div className="rounded-lg border bg-card p-4"><div className="text-xs text-muted-foreground">Amount paid</div><div className="mt-1 text-xl font-semibold tabular-nums text-emerald-600">{formatMoney(totals.paid)}</div></div>
          <div className="rounded-lg border bg-card p-4"><div className="text-xs text-muted-foreground">Outstanding</div><div className={`mt-1 text-xl font-semibold tabular-nums ${totals.out ? "text-red-600" : ""}`}>{formatMoney(totals.out)}</div></div>
          <div className="rounded-lg border bg-card p-4"><div className="text-xs text-muted-foreground">Next payment due</div><div className="mt-1 text-xl font-semibold">{nextDue ? fmtDay(nextDue.date, "d MMM") : "—"}</div>{nextDue && <div className="text-xs text-muted-foreground">{formatMoney(nextDue.amount)}</div>}</div>
        </div>
      )}
      <TabLinks base={`/o/${slug}/students/${id}`} current={tab} tabs={[
        { key: "overview", label: "Overview" },
        ...(fees ? [{ key: "fees", label: "Fees & payments" }] : []),
        { key: "attendance", label: "Attendance", count: s.attendance.length },
        { key: "demos", label: "Demos", count: s.demoBookings.length },
        { key: "messages", label: "Messages", count: notes.length },
      ]} />

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <Section title="Enrolments" flush>
            {s.enrolments.length === 0 ? <EmptyState title="Not enrolled in any batch" action={manage && opts && <EnrolDialog slug={slug} studentId={id} studentInfo={{ email: s.email, hasLogin: !!s.userId }} batches={opts.batchOpts} />} /> : (
              <ul className="divide-y">
                {summaries.map(({ e, sum }) => (
                  <li key={e.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><Link href={`/o/${slug}/batches/${e.batchId}`} className="font-medium hover:underline">{e.batch.name}</Link><StatusBadge status={e.status} /></div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{e.batch.service.name} · Instructor: {e.batch.staff[0]?.member.user.name ?? "—"} · Enrolled {fmtDay(e.enrolledOn)} · {humanize(e.planType)}</div>
                      {fees && <div className="mt-1 text-xs">Fee {formatMoney(sum.finalPayable)} · paid {formatMoney(sum.amountPaid)} · <span className={sum.outstanding ? "font-medium text-red-600" : ""}>due {formatMoney(sum.outstanding)}</span></div>}
                    </div>
                    {manage && (e.status === "ACTIVE" || e.status === "ON_HOLD") && (
                      <div className="flex gap-1.5">
                        {e.status === "ACTIVE" ? <ActionButton action={setEnrolmentStatusAction.bind(null, slug, e.id, "ON_HOLD")} variant="ghost">Hold</ActionButton> : <ActionButton action={setEnrolmentStatusAction.bind(null, slug, e.id, "ACTIVE")} variant="ghost">Resume</ActionButton>}
                        <ActionButton action={setEnrolmentStatusAction.bind(null, slug, e.id, "COMPLETED")} variant="ghost" confirm="Mark this enrolment as completed?">Complete</ActionButton>
                        <ActionButton action={setEnrolmentStatusAction.bind(null, slug, e.id, "DROPPED")} variant="ghost" confirm="Drop the student from this batch? Invoices and payments are kept." destructive>Drop</ActionButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <div className="flex flex-col gap-4">
            <Section title="Profile">
              <ul className="flex flex-col gap-2 text-sm">
                {s.phone && <li className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{s.phone}</li>}
                {s.email && <li className="flex items-center gap-2 break-all"><Mail className="size-4 text-muted-foreground" />{s.email}</li>}
                {s.dateOfBirth && <li className="flex items-center gap-2"><Cake className="size-4 text-muted-foreground" />{fmtDay(s.dateOfBirth)}</li>}
                {(s.addressLine || s.city) && <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 text-muted-foreground" />{[s.addressLine, s.city, s.state, s.postalCode].filter(Boolean).join(", ")}</li>}
              </ul>
              {s.attendance.length > 0 && <div className="mt-4 text-sm">Attendance: <b>{pct(present, s.attendance.length)}%</b> <span className="text-muted-foreground">(last {s.attendance.length} classes)</span></div>}
              {s.notes && <p className="mt-4 rounded-md bg-muted/60 p-3 text-xs">{s.notes}</p>}
            </Section>
            <Section title="Parent / guardian">
              {s.guardians.length === 0 ? <p className="text-sm text-muted-foreground">None on file.</p> : s.guardians.map((x) => (
                <KV key={x.id} cols={1} items={[["Name", `${x.name}${x.relation ? ` (${x.relation})` : ""}`], ["Phone", x.phone ?? "—"], ["Email", x.email ?? "—"], ["Notifications", x.receivesNotifications ? "Receives updates" : "Opted out"]]} />
              ))}
            </Section>
          </div>
        </div>
      )}

      {tab === "fees" && fees && (
        <div className="flex flex-col gap-6">
          {summaries.length === 0 && <Section><EmptyState title="No enrolments yet" /></Section>}
          {summaries.map(({ e, sum }) => (
            <Section key={e.id} title={<span className="flex items-center gap-2">{e.batch.name} <StatusBadge status={sum.status} /></span>} description={`${humanize(e.planType)} · course fee ${formatMoney(e.totalFee)}${e.registrationFee ? ` + registration ${formatMoney(e.registrationFee)}` : ""}${e.discount ? ` · discount ${formatMoney(e.discount)}` : ""}${e.scholarship ? ` · scholarship ${formatMoney(e.scholarship)}` : ""}${e.discountReason ? ` (${e.discountReason})` : ""}`} flush>
              <div className="grid grid-cols-2 gap-px border-b bg-border text-sm sm:grid-cols-5">
                {[["Final payable", sum.finalPayable], ["Paid", sum.amountPaid], ["Outstanding", sum.outstanding], ["Late fees", sum.lateFees], ["Advance credit", sum.advance]].map(([k, v]) => (
                  <div key={k as string} className="bg-card px-5 py-3"><div className="text-xs text-muted-foreground">{k}</div><div className="font-semibold tabular-nums">{formatMoney(v as number)}</div></div>
                ))}
              </div>
              <div className="px-5 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoices</div>
              <Table>
                <THead><TR><TH>Invoice</TH><TH>Due</TH><TH>Items</TH><TH className="text-right">Total</TH><TH className="text-right">Paid</TH><TH>Status</TH><TH /></TR></THead>
                <TBody>
                  {e.invoices.map((i) => (
                    <TR key={i.id}>
                      <TD className="font-mono text-xs">{i.number}</TD>
                      <TD className="whitespace-nowrap text-xs">{fmtDay(i.dueDate)}</TD>
                      <TD className="text-xs">{i.items.map((it) => <div key={it.id} className={it.amount < 0 ? "text-emerald-700 dark:text-emerald-400" : ""}>{it.description}: {it.amount < 0 ? "−" : ""}{formatMoney(Math.abs(it.amount))}</div>)}</TD>
                      <TD className="text-right tabular-nums">{formatMoney(i.total)}</TD>
                      <TD className="text-right tabular-nums">{formatMoney(i.amountPaid)}</TD>
                      <TD><StatusBadge status={i.status} /></TD>
                      <TD>{ctx.perms.has("fees.manage") && !ctx.readOnly && i.status !== "VOID" && <InvoiceActions slug={slug} invoiceId={i.id} />}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <div className="px-5 pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment history</div>
              {e.payments.length === 0 ? <div className="px-5 py-4 text-sm text-muted-foreground">No payments recorded.</div> : (
                <Table>
                  <THead><TR><TH>Receipt</TH><TH>Date</TH><TH>Method</TH><TH>Reference</TH><TH>Recorded by</TH><TH className="text-right">Amount</TH><TH /></TR></THead>
                  <TBody>
                    {e.payments.map((p) => (
                      <TR key={p.id} className={p.status === "VOID" ? "opacity-50" : ""}>
                        <TD className="font-mono text-xs">{p.receiptNumber}{p.type === "REFUND" && <Badge tone="purple" className="ml-2">Refund</Badge>}{p.status === "VOID" && <Badge className="ml-2">Void</Badge>}</TD>
                        <TD className="whitespace-nowrap text-xs">{fmtDateTime(p.paidAt, tz)}</TD>
                        <TD className="text-xs">{humanize(p.method)}</TD>
                        <TD className="text-xs">{p.reference ?? "—"}{p.notes && <div className="text-muted-foreground">{p.notes}</div>}</TD>
                        <TD className="text-xs">{p.recordedByName ?? "—"}</TD>
                        <TD className={`text-right font-medium tabular-nums ${p.type === "REFUND" ? "text-purple-600" : ""}`}>{p.type === "REFUND" ? "−" : ""}{formatMoney(p.amount)}</TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            <Button asChild size="sm" variant="ghost"><a href={`/o/${slug}/fees/receipt/${p.id}`} target="_blank"><Receipt /> Receipt</a></Button>
                            {p.status === "COMPLETED" && ctx.perms.has("fees.refund") && !ctx.readOnly && <PaymentRowActions slug={slug} paymentId={p.id} isRefund={p.type === "REFUND"} amount={p.amount} />}
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Section>
          ))}
        </div>
      )}

      {tab === "attendance" && (
        <Section flush>
          {s.attendance.length === 0 ? <EmptyState title="No attendance recorded yet" /> : (
            <Table>
              <THead><TR><TH>Class</TH><TH>Date</TH><TH>Status</TH><TH>Note</TH></TR></THead>
              <TBody>{s.attendance.map((a) => <TR key={a.id}><TD>{a.session.batch.name}</TD><TD className="text-xs">{fmtDateTime(a.session.startsAt, tz)}</TD><TD><StatusBadge status={a.status} /></TD><TD className="text-xs text-muted-foreground">{a.note ?? ""}</TD></TR>)}</TBody>
            </Table>
          )}
        </Section>
      )}

      {tab === "demos" && (
        <Section flush>
          {s.demoBookings.length === 0 ? <EmptyState title="No demo bookings" /> : (
            <Table>
              <THead><TR><TH>Ref</TH><TH>Batch</TH><TH>Slot</TH><TH>Status</TH></TR></THead>
              <TBody>{s.demoBookings.map((d) => <TR key={d.id}><TD className="font-mono text-xs">{d.reference}</TD><TD>{d.batch.name}</TD><TD className="text-xs">{fmtDateTime(d.slotStart, tz)}</TD><TD><StatusBadge status={d.status} /></TD></TR>)}</TBody>
            </Table>
          )}
        </Section>
      )}

      {tab === "messages" && (
        <Section flush>
          {notes.length === 0 ? <EmptyState title="No messages sent yet" /> : (
            <Table>
              <THead><TR><TH>Sent</TH><TH>To</TH><TH>Channel</TH><TH>Message</TH><TH>Status</TH></TR></THead>
              <TBody>{notes.map((n) => <TR key={n.id}><TD className="whitespace-nowrap text-xs">{fmtDate(n.createdAt, tz, "d MMM, h:mm a")}</TD><TD className="text-xs">{n.recipientName}<div className="text-muted-foreground">{humanize(n.recipientType)}</div></TD><TD className="text-xs">{humanize(n.channel)}</TD><TD className="max-w-md text-xs"><div className="font-medium">{n.subject}</div><div className="line-clamp-2 text-muted-foreground">{n.body}</div></TD><TD><StatusBadge status={n.status} /></TD></TR>)}</TBody>
            </Table>
          )}
        </Section>
      )}
    </>
  );
}
