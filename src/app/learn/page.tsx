import Link from "next/link";
import { Plus } from "lucide-react";
import { getLearnerPage } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { formatMoney } from "@/lib/utils";
import { platformPayTo, upiLink } from "@/server/marketplace/payments";
import { PayDemoFeeButton, PayFeeButton } from "@/components/market/payments";
import { demoFeePaid, demoSummary, matchingTeachers, studentRequests } from "@/server/marketplace/demos";
import { subjectList } from "@/server/marketplace/tutoring";
import { BookDemoButton, CancelDemoButton, ChangePreference, ChooseTeacherButton, PreferencePicker, StudentJoinButton } from "@/components/market/demos";
import { myTeacher } from "@/server/marketplace/my-teacher";
import { DEMOS, classTimeName, demoTime, demoWhen, gradeLabel, gradeRange, slotLabel, slotName } from "@/lib/tutoring";
import { MARKET } from "@/lib/marketplace";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function LearnHome({ searchParams }: { searchParams: Promise<{ s?: string; new?: string }> }) {
  const sp = await searchParams;
  const { auth } = await getLearnerPage();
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
  const tints = ["bg-emerald-100 text-emerald-950 dark:bg-emerald-500/15 dark:text-emerald-50", "bg-primary/15 text-foreground dark:bg-primary/20", "bg-amber-100 text-amber-950 dark:bg-amber-500/15 dark:text-amber-50", "bg-sky-100 text-sky-950 dark:bg-sky-500/15 dark:text-sky-50"];
  const subjectCards = reqs.length > 0 && (
    <Section title="My subjects" description="Each subject has its own teacher, demos and time.">
      <nav className="grid grid-cols-2 gap-3" aria-label="Your subjects" data-testid="subject-tabs">
        {reqs.map((r, n) => (
          <Link key={r.id} href={`/learn?s=${r.id}`} aria-current={current?.id === r.id ? "page" : undefined}
            className={`flex min-h-28 flex-col rounded-2xl p-4 transition hover:-translate-y-0.5 hover:shadow-md ${tints[n % tints.length]} ${current?.id === r.id ? "ring-2 ring-foreground/80" : ""}`}>
            <span className="text-[15px] font-semibold">{r.subject}</span>
            <span className="mt-1 text-xs opacity-80">{r.grade ? `Class ${r.grade} · ` : ""}{r.board}</span>
            <span className="mt-auto pt-3 text-[11px] font-medium opacity-80">{slotName(r.weekday, r.startHour)}</span>
          </Link>
        ))}
        {freeSubjects.length > 0 && <Link href="/learn?new=1" aria-current={adding ? "page" : undefined} className={`flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed text-sm font-medium ${adding ? "border-primary text-primary" : "text-muted-foreground hover:bg-muted"}`}><Plus className="size-5" /> Add a subject</Link>}
      </nav>
    </Section>
  );
  return (
    <>
      <PageHeader title={`Hi ${auth.user.name.split(" ")[0]} 👋`} description={pref ? `Your ${pref.subject} teachers, demo classes and classes.` : "Tell us what you want to learn and when, and we'll show you teachers."} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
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
          {mt.link && (
            <Section title="Your classes" description={`Pay ${formatMoney(MARKET.classPrice)} to ${mt.link.teacher.displayName} before each class, then join. Classes not paid by the time they end are marked missed.`} flush>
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
            <Section title="Choose your teacher" description={`You've had all ${DEMOS.perStudent} demos. Choose one teacher for all your future ${pref.subject} classes: 5 a week, Monday to Friday, ${slotLabel(pref.startHour)} (IST), ${formatMoney(MARKET.classPrice)} a class paid before each class. This choice is final.`}>
              <div className="grid gap-3 md:grid-cols-3">
                {mt.choices.map((t) => (
                  <div key={t.id} className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-canvas/60 p-4" data-testid="choice-card">
                    <Link href={`/teachers/${t.slug}`} className="font-medium hover:underline">{t.displayName}</Link>
                    {t.headline && <div className="text-sm text-muted-foreground">{t.headline}</div>}
                    <div className="text-xs text-muted-foreground">Demo on {demoTime(t.demoAt)}</div>
                    <div className="mt-auto pt-1">{t.available ? <ChooseTeacherButton teacherId={t.id} teacher={t.displayName} slot={classTimeName(pref.startHour)} requestId={pref.id} /> : <span className="text-xs text-muted-foreground">{t.full ? "Batch full at your time" : "Not taking students right now"}</span>}</div>
                  </div>
                ))}
              </div>
            </Section>
          )}
          {!settled && <Section title={`Teachers for ${pref.subject}`} description={`Teaching ${pref.grade ? `${gradeLabel(pref.grade)}, ` : ""}${pref.board} on ${slotName(pref.weekday, pref.startHour)}.${demos.canBook && demos.left > 0 ? ` You have ${demos.left} demo${demos.left === 1 ? "" : "s"} left: book each with a different teacher.` : ""} Up to ${DEMOS.teachersShown} new teachers are shown.`} >
            {demos.canBook && demos.left > 0 && teachers.length > 0 && !teachers.some((t) => t.demo === "none") && (
              <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" data-testid="no-new-teacher">
                You have {demos.left} demo{demos.left === 1 ? "" : "s"} left, but no other teacher is free at your time right now (each demo is with a different teacher). Try another day or time with &ldquo;Change class, board or time&rdquo;, or check back soon — new teachers join every week.
              </div>
            )}
            {teachers.length === 0 ? (
              <EmptyState title="No teachers match yet" description="Try another day or time, or another board. New teachers join every week." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {teachers.map((t) => (
                  <div key={t.id} className="flex flex-col gap-2 rounded-lg border p-4" data-testid="teacher-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3"><Avatar name={t.displayName} className="size-11 text-sm" /><div className="min-w-0"><Link href={`/teachers/${t.slug}`} className="font-medium hover:underline">{t.displayName}</Link>{t.headline && <div className="text-sm text-muted-foreground">{t.headline}</div>}</div></div>
                      {t.demo === "done" ? <Badge>Demo done</Badge> : t.demo === "upcoming" ? <Badge tone="blue">Demo booked</Badge> : null}
                    </div>
                    {t.demo === "upcoming" && (() => { const b = demos.upcoming.find((x) => x.teacherId === t.id); return b ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm" data-testid="booked-on-card">
                        <span><span className="text-muted-foreground">Your demo:</span> {demoTime(b.startsAt)}</span>
                        <span className="flex items-start gap-1"><StudentJoinButton href={`/meet/demo/${b.id}`} startsAt={b.startsAt.toISOString()} /><CancelDemoButton id={b.id} who="student" /></span>
                      </div>) : null; })()}
                    <div className="flex flex-wrap gap-1">{t.grades.length > 0 && <Badge>{gradeRange(t.grades)}</Badge>}{t.boards.map((b) => <Badge key={b} tone="blue">{b}</Badge>)}{t.batchSize && <Badge>Up to {t.batchSize} per batch</Badge>}</div>
                    {t.demo === "none" && t.nextStart && (
                      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                        <div className="text-sm"><span className="text-muted-foreground">Next demo:</span> {demoTime(t.nextStart)}</div>
                        {!paid ? <span className="text-xs text-muted-foreground">{pref.feeProofSubmittedAt ? "Booking opens once your payment is approved" : `Pay ${formatMoney(pref.feeAmount)} to book`}</span> : demos.canBook ? <BookDemoButton teacherId={t.id} teacher={t.displayName} when={demoTime(t.nextStart)} requestId={pref.id} /> : <span className="text-xs text-muted-foreground">{demos.left === 0 ? "No demos left" : "3 demos booked"}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>}
          {demos.done.length > 0 && (
            <Section title="Demos you've had" flush>
              <Table>
                <TBody>{demos.done.map((d) => (
                  <TR key={d.id}><TD><Link href={`/teachers/${d.teacher.slug}`} className="font-medium hover:underline">{d.teacher.displayName}</Link></TD><TD className="text-muted-foreground">{demoTime(d.startsAt)}</TD></TR>
                ))}</TBody>
              </Table>
            </Section>
          )}
            </>
          )}
        </div>
        <div className="order-first flex min-w-0 flex-col gap-6 xl:order-none">
          {subjectCards}
          {pref && demos && mt && !(pref.grade === null && !settled) && (
            <>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border/60 bg-card p-5 shadow-card">
              <div><div className="text-xs text-muted-foreground">Subject</div><div className="font-medium">{pref.subject}</div></div>
              {pref.grade !== null && <div><div className="text-xs text-muted-foreground">Class</div><div className="font-medium">{pref.grade}</div></div>}
              <div><div className="text-xs text-muted-foreground">Board</div><div className="font-medium">{pref.board}</div></div>
              <div><div className="text-xs text-muted-foreground">Time (IST)</div><div className="font-medium">{slotName(pref.weekday, pref.startHour)}</div></div>
              {!settled && <div className="ml-auto"><ChangePreference subjects={subjects} initial={pref} taken={taken(pref.id)} /></div>}
            </div>
            {mt.link ? (
              <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-card" data-testid="my-teacher">
                <div className="text-xs text-muted-foreground">Your teacher</div>
                <Link href={`/teachers/${mt.link.teacher.slug}`} className="text-lg font-semibold text-primary hover:underline">{mt.link.teacher.displayName}</Link>
                <div className="text-[11px] text-muted-foreground">{classTimeName(mt.link.startHour)} · {formatMoney(MARKET.classPrice)} a class</div>
              </div>
            ) : !paid ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100" data-testid="demo-fee">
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
            <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-card" data-testid="demos-left">
              <div className="text-xs text-muted-foreground">{pref.subject} demo classes</div>
              <div className={`text-2xl font-semibold ${demos.left === 0 ? "text-muted-foreground" : "text-primary"}`}>{demos.left === 0 ? "No demos left" : `${demos.left} ${demos.left === 1 ? "demo" : "demos"} left`}</div>
              <div className="mt-2 flex gap-1.5">{Array.from({ length: DEMOS.perStudent }, (_, n) => <span key={n} className={`h-2 flex-1 rounded-full ${n < demos.done.length ? "bg-muted-foreground/30" : n < demos.done.length + demos.upcoming.length ? "bg-primary/40" : "bg-primary"}`} />)}</div>
              {demos.upcoming.length > 0 && <div className="mt-1 text-[11px] text-muted-foreground">{demos.upcoming.length} booked · counted once it has happened</div>}
            </div>
            )}
          </div>
          {!settled && demos.upcoming.length > 0 && (
            <Section title="My schedule" description="Your booked demo classes. Join opens 5 minutes before the start." flush>
              <Table>
                <THead><TR><TH>Teacher</TH><TH>When (IST)</TH><TH /></TR></THead>
                <TBody>{demos.upcoming.map((d) => (
                  <TR key={d.id}><TD><div className="flex items-center gap-2.5"><Avatar name={d.teacher.displayName} /><div><Link href={`/teachers/${d.teacher.slug}`} className="font-medium hover:underline">{d.teacher.displayName}</Link><div className="text-xs text-muted-foreground">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></div></div></TD>
                    <TD>{demoTime(d.startsAt)}</TD>
                    <TD><div className="flex items-start justify-end gap-2"><StudentJoinButton href={`/meet/demo/${d.id}`} startsAt={d.startsAt.toISOString()} /><CancelDemoButton id={d.id} who="student" /></div></TD></TR>
                ))}</TBody>
              </Table>
            </Section>
          )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
