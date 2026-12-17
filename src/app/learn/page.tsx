import Link from "next/link";
import { Plus, Store } from "lucide-react";
import { getLearnerPage } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";
import { asPlatform } from "@/server/db";
import { platformPayTo, upiLink } from "@/server/marketplace/payments";
import { PayDemoFeeButton, PayFeeButton } from "@/components/market/payments";
import { demoFeePaid, demoSummary, matchingTeachers, studentRequests } from "@/server/marketplace/demos";
import { subjectList } from "@/server/marketplace/tutoring";
import { BookDemoButton, CancelDemoButton, ChangePreference, ChooseTeacherButton, PreferencePicker, StudentJoinButton } from "@/components/market/demos";
import { myTeacher } from "@/server/marketplace/my-teacher";
import { DEMOS, demoWhen, gradeLabel, gradeRange, slotName } from "@/lib/tutoring";
import { MARKET } from "@/lib/marketplace";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function LearnHome({ searchParams }: { searchParams: Promise<{ s?: string; new?: string }> }) {
  const sp = await searchParams;
  const { auth, db } = await getLearnerPage();
  const joined = await db((tx) => tx.postEnrollment.findMany({ where: { studentUserId: auth.user.id }, include: { post: { include: { teacher: { select: { displayName: true } } } } }, orderBy: { createdAt: "desc" } }));
  // Teachers' payment QRs (public info shown on their class pages).
  const qrs = new Map((await asPlatform((tx) => tx.teacherProfile.findMany({ where: { id: { in: [...new Set(joined.map((j) => j.teacherId))] } }, select: { id: true, displayName: true, paymentQrUrl: true, paymentUpi: true } }))).map((t) => [t.id, t]));
  const due = joined.filter((j) => j.status === "DUE").reduce((a, j) => a + j.price, 0);
  // Each subject the child learns is its own request (tab): ₹99 for its 3 demos, its own teacher and weekly time.
  const [reqs, subjects, payTo] = await Promise.all([studentRequests(auth.user.id), subjectList(), platformPayTo()]);
  const adding = sp.new === "1" || reqs.length === 0;
  const current = adding ? null : reqs.find((r) => r.id === sp.s) ?? reqs[0]!;
  const [{ pref, teachers }, demos, mt] = current
    ? await Promise.all([matchingTeachers(auth.user.id, current.id), demoSummary(auth.user.id, current.id), myTeacher(auth.user.id, current.id)])
    : [{ pref: null, teachers: [] }, null, null];
  const freeSubjects = subjects.filter((x) => !reqs.some((r) => r.subject === x));
  const taken = (except?: string) => reqs.filter((r) => r.id !== except).map((r) => ({ subject: r.subject, weekday: r.weekday, startHour: r.startHour }));
  const feeLabel = formatMoney(MARKET.demoFee);
  const paid = !!pref && demoFeePaid(pref);
  const settled = !!mt?.link || demos?.left === 0; // after all 3 demos, class, board and time are fixed too
  return (
    <>
      <PageHeader title={`Hi ${auth.user.name.split(" ")[0]} 👋`} description={pref ? `Your ${pref.subject} teachers, demo classes and classes.` : "Tell us what you want to learn and when, and we'll show you teachers."} actions={<Button asChild variant="outline"><Link href="/classes"><Store className="size-4" /> Browse classes</Link></Button>} />
      {reqs.length > 0 && (
        <nav className="mb-4 flex flex-wrap items-center gap-2" aria-label="Your subjects" data-testid="subject-tabs">
          {reqs.map((r) => (
            <Link key={r.id} href={`/learn?s=${r.id}`} aria-current={current?.id === r.id ? "page" : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${current?.id === r.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}>{r.subject}</Link>
          ))}
          {freeSubjects.length > 0 && <Link href="/learn?new=1" aria-current={adding ? "page" : undefined} className={`inline-flex items-center gap-1 rounded-full border border-dashed px-3.5 py-1.5 text-sm ${adding ? "border-primary text-primary" : "text-muted-foreground hover:bg-accent"}`}><Plus className="size-3.5" /> Add a subject</Link>}
        </nav>
      )}
      {!pref || !demos || !mt ? (
        <Section title={reqs.length ? "Add a subject" : "Find your teacher"} description={`Choose a subject, your class, your board and a weekly time. You'll see up to 5 teachers who match. ${feeLabel} gets you 3 demo classes for that subject.`}>
          <PreferencePicker subjects={freeSubjects} initial={null} taken={taken()} feeLabel={feeLabel} />
        </Section>
      ) : pref.grade === null && !settled ? (
        <Section title="Add your class" description="Teachers are now matched by class too. Pick your class (you can check the rest) to see your teachers.">
          <PreferencePicker subjects={subjects} initial={pref} taken={taken(pref.id)} />
        </Section>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-4">
              <div><div className="text-xs text-muted-foreground">Subject</div><div className="font-medium">{pref.subject}</div></div>
              {pref.grade !== null && <div><div className="text-xs text-muted-foreground">Class</div><div className="font-medium">{pref.grade}</div></div>}
              <div><div className="text-xs text-muted-foreground">Board</div><div className="font-medium">{pref.board}</div></div>
              <div><div className="text-xs text-muted-foreground">Time (IST)</div><div className="font-medium">{slotName(pref.weekday, pref.startHour)}</div></div>
              {!settled && <div className="ml-auto"><ChangePreference subjects={subjects} initial={pref} taken={taken(pref.id)} /></div>}
            </div>
            {mt.link ? (
              <div className="rounded-xl border bg-card p-4 md:min-w-56" data-testid="my-teacher">
                <div className="text-xs text-muted-foreground">Your teacher</div>
                <Link href={`/teachers/${mt.link.teacher.slug}`} className="text-lg font-semibold text-primary hover:underline">{mt.link.teacher.displayName}</Link>
                <div className="text-[11px] text-muted-foreground">Every {slotName(mt.link.weekday, mt.link.startHour)} · {formatMoney(MARKET.classPrice)} a class</div>
              </div>
            ) : !paid ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 md:min-w-64 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100" data-testid="demo-fee">
                <div className="text-xs">{pref.subject} demo classes</div>
                {pref.feeProofSubmittedAt ? (
                  <><div className="text-lg font-semibold">Payment sent</div><div className="text-xs">Waiting for approval by the Nexora Tutors team. You can book demos once it&apos;s approved.</div></>
                ) : (
                  <>
                    <div className="text-lg font-semibold">Pay {formatMoney(pref.feeAmount)} for 3 demos</div>
                    {pref.feeReviewNote && <div className="mt-1 text-xs"><b>Not approved:</b> {pref.feeReviewNote}</div>}
                    <div className="mt-2"><PayDemoFeeButton id={pref.id} subject={pref.subject} to={payTo} amountLabel={formatMoney(pref.feeAmount)} upiHref={upiLink(payTo, pref.feeAmount, `${pref.subject} demos`)} submitted={!!pref.feeReviewNote} /></div>
                  </>
                )}
              </div>
            ) : (
            <div className="rounded-xl border bg-card p-4 md:min-w-56" data-testid="demos-left">
              <div className="text-xs text-muted-foreground">{pref.subject} demo classes</div>
              <div className={`text-2xl font-semibold ${demos.left === 0 ? "text-muted-foreground" : "text-primary"}`}>{demos.left === 0 ? "No demos left" : `${demos.left} ${demos.left === 1 ? "demo" : "demos"} left`}</div>
              <div className="mt-2 flex gap-1.5">{Array.from({ length: DEMOS.perStudent }, (_, n) => <span key={n} className={`h-2 flex-1 rounded-full ${n < demos.done.length ? "bg-muted-foreground/30" : n < demos.done.length + demos.upcoming.length ? "bg-primary/40" : "bg-primary"}`} />)}</div>
              {demos.upcoming.length > 0 && <div className="mt-1 text-[11px] text-muted-foreground">{demos.upcoming.length} booked · counted once it has happened</div>}
            </div>
            )}
          </div>

          {mt.link && (
            <Section title="Your classes" description={`Pay ${formatMoney(MARKET.classPrice)} to ${mt.link.teacher.displayName} before each class, then join. Classes not paid by the time they end are marked missed.`} className="mt-6" flush>
              <Table>
                <THead><TR><TH>When (IST)</TH><TH>Payment</TH><TH /></TR></THead>
                <TBody>{mt.upcoming.map((c) => {
                  const to = mt.link!.teacher.paymentQrUrl ? { qrUrl: mt.link!.teacher.paymentQrUrl, upiId: mt.link!.teacher.paymentUpi ?? "", payee: mt.link!.teacher.displayName } : null;
                  const paid = c.status !== "DUE";
                  return (
                    <TR key={c.id} data-testid="weekly-class"><TD className="font-medium">{demoWhen(c.startsAt)}</TD>
                      <TD><div className="flex flex-wrap items-center gap-2">
                        {paid ? <StatusBadge status={c.status} /> : c.proofSubmittedAt ? <Badge tone="blue">Paid · waiting for teacher</Badge> : <Badge tone="amber">{formatMoney(c.price)} to pay</Badge>}
                        {!paid && (to ? <PayFeeButton classId={c.id} to={to} amountLabel={formatMoney(c.price)} upiHref={upiLink(to, c.price, `${c.subject} class`)} classTitle={`the class on ${demoWhen(c.startsAt)}`} submitted={!!c.proofSubmittedAt} /> : <span className="text-[11px] text-muted-foreground">Pay your teacher as agreed</span>)}
                      </div></TD>
                      <TD className="text-right">{(paid || c.proofSubmittedAt) && <StudentJoinButton href={`/meet/class/${c.id}`} startsAt={c.startsAt.toISOString()} variant="outline" />}</TD></TR>
                  );
                })}</TBody>
              </Table>
              {mt.past.length > 0 && <div className="border-t px-5 py-3 text-xs text-muted-foreground">Earlier: {mt.past.map((c) => `${demoWhen(c.startsAt)} (${c.classStatus === "CANCELLED" ? "cancelled" : c.classStatus === "MISSED" ? "missed" : c.status === "PAID" ? "paid" : "waiting for teacher"})`).join(" · ")}</div>}
            </Section>
          )}

          {!mt.link && mt.choices.length > 0 && (
            <Section title="Choose your teacher" description={`You've had all ${DEMOS.perStudent} demos. Choose one teacher for all your future ${pref.subject} classes, every ${slotName(pref.weekday, pref.startHour)} (IST), ${formatMoney(MARKET.classPrice)} a class paid before each class. This choice is final.`} className="mt-6">
              <div className="grid gap-3 md:grid-cols-3">
                {mt.choices.map((t) => (
                  <div key={t.id} className="flex flex-col gap-2 rounded-lg border p-4" data-testid="choice-card">
                    <Link href={`/teachers/${t.slug}`} className="font-medium hover:underline">{t.displayName}</Link>
                    {t.headline && <div className="text-sm text-muted-foreground">{t.headline}</div>}
                    <div className="text-xs text-muted-foreground">Demo on {demoWhen(t.demoAt)}</div>
                    <div className="mt-auto pt-1">{t.available ? <ChooseTeacherButton teacherId={t.id} teacher={t.displayName} slot={slotName(pref.weekday, pref.startHour)} requestId={pref.id} /> : <span className="text-xs text-muted-foreground">{t.full ? "Batch full at your time" : "Not taking students right now"}</span>}</div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {!settled && demos.upcoming.length > 0 && (
            <Section title="Your booked demos" className="mt-6" flush>
              <Table>
                <THead><TR><TH>Teacher</TH><TH>When (IST)</TH><TH /></TR></THead>
                <TBody>{demos.upcoming.map((d) => (
                  <TR key={d.id}><TD><Link href={`/teachers/${d.teacher.slug}`} className="font-medium hover:underline">{d.teacher.displayName}</Link><div className="text-xs text-muted-foreground">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></TD>
                    <TD>{demoWhen(d.startsAt)}</TD>
                    <TD><div className="flex items-start justify-end gap-2"><StudentJoinButton href={`/meet/demo/${d.id}`} startsAt={d.startsAt.toISOString()} /><CancelDemoButton id={d.id} who="student" /></div></TD></TR>
                ))}</TBody>
              </Table>
            </Section>
          )}

          {!settled && <Section title={`Teachers for ${pref.subject}`} description={`Teaching ${pref.grade ? `${gradeLabel(pref.grade)}, ` : ""}${pref.board} on ${slotName(pref.weekday, pref.startHour)}. Up to ${DEMOS.teachersShown} are shown.`} className="mt-6">
            {teachers.length === 0 ? (
              <EmptyState title="No teachers match yet" description="Try another day or time, or another board. New teachers join every week." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {teachers.map((t) => (
                  <div key={t.id} className="flex flex-col gap-2 rounded-lg border p-4" data-testid="teacher-card">
                    <div className="flex items-start justify-between gap-2">
                      <div><Link href={`/teachers/${t.slug}`} className="font-medium hover:underline">{t.displayName}</Link>{t.headline && <div className="text-sm text-muted-foreground">{t.headline}</div>}</div>
                      {t.demo === "done" ? <Badge>Demo done</Badge> : t.demo === "upcoming" ? <Badge tone="blue">Demo booked</Badge> : null}
                    </div>
                    <div className="flex flex-wrap gap-1">{t.grades.length > 0 && <Badge>{gradeRange(t.grades)}</Badge>}{t.boards.map((b) => <Badge key={b} tone="blue">{b}</Badge>)}{t.batchSize && <Badge>Up to {t.batchSize} per batch</Badge>}</div>
                    {t.demo === "none" && t.nextStart && (
                      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                        <div className="text-sm"><span className="text-muted-foreground">Next demo:</span> {demoWhen(t.nextStart)}</div>
                        {!paid ? <span className="text-xs text-muted-foreground">{pref.feeProofSubmittedAt ? "Booking opens once your payment is approved" : `Pay ${formatMoney(pref.feeAmount)} to book`}</span> : demos.canBook ? <BookDemoButton teacherId={t.id} teacher={t.displayName} when={demoWhen(t.nextStart)} requestId={pref.id} /> : <span className="text-xs text-muted-foreground">{demos.left === 0 ? "No demos left" : "3 demos booked"}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>}

          {demos.done.length > 0 && (
            <Section title="Demos you've had" className="mt-6" flush>
              <Table>
                <TBody>{demos.done.map((d) => (
                  <TR key={d.id}><TD><Link href={`/teachers/${d.teacher.slug}`} className="font-medium hover:underline">{d.teacher.displayName}</Link></TD><TD className="text-muted-foreground">{demoWhen(d.startsAt)}</TD></TR>
                ))}</TBody>
              </Table>
            </Section>
          )}
        </>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <StatCard label="Classes joined" value={joined.length} />
        <StatCard label="Fees due" value={formatMoney(due)} tone={due ? "amber" : "green"} hint={due ? "Tap Pay next to a class to pay your teacher" : "All paid up"} />
      </div>
      <Section title="Classes joined" className="mt-6" flush>
        {joined.length === 0 ? <EmptyState title="You haven't joined a class yet" /> : (
          <Table>
            <THead><TR><TH>Class</TH><TH>Teacher</TH><TH>Joined</TH><TH className="text-right">Fee</TH><TH>Status</TH></TR></THead>
            <TBody>{joined.map((j) => (
              <TR key={j.id}><TD><Link href={`/classes/${j.postId}`} className="font-medium hover:underline">{j.post.title}</Link>{j.post.schedule && <div className="text-xs text-muted-foreground">{j.post.schedule}</div>}</TD>
                <TD>{j.post.teacher.displayName}</TD><TD>{fmtDate(j.createdAt)}</TD><TD className="text-right">{j.status === "WAIVED" ? "Free" : formatMoney(j.price)}</TD><TD><div className="flex flex-wrap items-center gap-2"><StatusBadge status={j.status} />{(() => {
                  const t = qrs.get(j.teacherId);
                  if (j.status !== "DUE") return null;
                  if (!t?.paymentQrUrl) return <span className="text-[11px] text-muted-foreground">Pay as agreed</span>;
                  const to = { qrUrl: t.paymentQrUrl, upiId: t.paymentUpi ?? "", payee: t.displayName };
                  return <>{j.proofSubmittedAt && <span className="text-[11px] text-blue-700">Waiting for teacher</span>}<PayFeeButton enrollmentId={j.id} to={to} amountLabel={formatMoney(j.price)} upiHref={upiLink(to, j.price, j.post.title)} classTitle={j.post.title} submitted={!!j.proofSubmittedAt} /></>;
                })()}</div></TD></TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
