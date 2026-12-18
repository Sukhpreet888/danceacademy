import Link from "next/link";
import { Wallet, Megaphone, Users } from "lucide-react";
import { getTeacherPage, teacherOverview } from "@/server/marketplace/pages";
import { profileGaps, teacherSlots } from "@/server/marketplace/tutoring";
import { PageHeader, Section, StatusBadge } from "@/components/app/page";
import { fmtDate, formatMoney } from "@/lib/utils";
import { MARKET } from "@/lib/marketplace";
import { teacherDemos } from "@/server/marketplace/demos";
import { CancelClassButton, CancelDemoButton } from "@/components/market/demos";
import { teacherWeekly } from "@/server/marketplace/my-teacher";
import { ConfirmFeeButtons } from "@/components/market/payments";
import { classTimeName } from "@/lib/tutoring";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { videoEnabled } from "@/server/video/daily";
import { demoTime, demoWhen } from "@/lib/tutoring";

export const metadata = { title: "Teacher dashboard" };
export const dynamic = "force-dynamic";

export default async function TeacherHome() {
  const { teacher, db, auth } = await getTeacherPage();
  const [demos, weekly] = await Promise.all([teacherDemos(auth.actor), teacherWeekly(auth.actor)]);
  const { subscription, balance } = await teacherOverview(teacher.id);
  const sub = subscription.sub;
  const gaps = profileGaps(teacher, (await teacherSlots(teacher.id)).length);
  return (
    <>
      <PageHeader title={`Welcome, ${teacher.displayName.split(" ")[0]}`} description="Your demo classes, weekly students and what you've earned." />
      {sub.status === "DUE" && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${sub.proofSubmittedAt ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"}`}>
          <span>{sub.proofSubmittedAt
            ? "Your subscription payment is waiting for approval by the Nexora Tutors team."
            : `Start your ${formatMoney(sub.amount)} ${sub.interval === "YEARLY" ? "yearly" : "monthly"} subscription: pay by UPI QR and upload the screenshot.`}
            {!subscription.active && <strong className="block">Students can&apos;t see you or book demos with you until your subscription is paid{sub.proofSubmittedAt ? " and approved" : ""}.</strong>}</span>
          {!sub.proofSubmittedAt && <Link href="/t/earnings" className="font-medium underline">Pay now →</Link>}
        </div>
      )}
      {gaps.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <span><b>Finish your profile so students can find you:</b> add your {gaps.join(", ")}.</span>
          <Link href="/t/profile" className="font-medium underline">Complete profile →</Link>
        </div>
      )}
      {!teacher.paymentQrUrl && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <span><b>Required:</b> add your UPI payment QR. Students pay their ₹100 weekly class fee to it.</span>
          <Link href="/t/earnings" className="font-medium underline">Add payment QR →</Link>
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
      <Section title={`Demo classes booked with you${demos.upcoming.length ? ` (${demos.upcoming.length} coming up)` : ""}`} description={`Students who booked a 45-minute demo in your time slots. You can join from 1 hour before, or cancel before it starts (the student is told).${videoEnabled() ? " Demos run in the Nexora class room, are recorded and end by themselves after 45 minutes." : teacher.meetingUrl ? " Join opens your Zoom link." : " Add your Zoom link in Profile to use it for all your classes."}`} flush>
        {demos.upcoming.length === 0 && demos.past.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">No demos yet. Students who choose your subject, board and one of your time slots can book one.</p>
        ) : (
          <Table>
            <THead><TR><TH>Student</TH><TH>When (IST)</TH><TH /></TR></THead>
            <TBody>
              {demos.upcoming.map((d) => (
                <TR key={d.id}><TD><div className="flex items-center gap-2.5"><Avatar name={d.student.name} /><div><div className="font-medium">{d.student.name}</div><div className="text-xs text-muted-foreground">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></div></div></TD><TD>{demoTime(d.startsAt)}</TD>
                  <TD><div className="flex justify-end gap-2"><Button asChild size="sm"><a href={`/meet/demo/${d.id}`} target="_blank" rel="noreferrer">Join</a></Button><CancelDemoButton id={d.id} who="teacher" /></div></TD></TR>
              ))}
              {demos.past.map((d) => (
                <TR key={d.id} className="text-muted-foreground"><TD>{d.student.name}<div className="text-xs">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></TD><TD>{demoTime(d.startsAt)}</TD>
                  <TD className="text-right">{d.status === "CANCELLED" ? <Badge tone="red">Cancelled{d.cancelledBy === "STUDENT" ? " by student" : ""}</Badge> : <Badge>Done</Badge>}</TD></TR>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
      {weekly.links.length > 0 && (
        <Section title="Weekly classes" description={`Your students: ${weekly.links.map((l) => `${l.student.name} (${l.grade ? `Class ${l.grade}, ` : ""}${classTimeName(l.startHour)})`).join(", ")}. Each class is ${formatMoney(MARKET.classPrice)}, paid to your QR before the class.`} flush>
          {weekly.classes.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No upcoming classes.</p> : (
            <Table>
              <TBody>{weekly.classes.map((c) => (
                <TR key={c.id} data-testid="teacher-weekly-class"><TD><div className="flex items-center gap-2.5"><Avatar name={c.studentName} /><div><div className="font-medium">{c.studentName}</div><div className="text-xs text-muted-foreground">{c.subject}</div></div></div></TD><TD>{demoWhen(c.startsAt)}</TD>
                  <TD>{c.status === "PAID" ? <Badge tone="green">Paid</Badge> : c.proofSubmittedAt ? <ConfirmFeeButtons weekly id={c.id} name={c.studentName} amountLabel={formatMoney(c.price)} proofUrl={c.proofUrl} /> : <div className="flex items-center justify-end gap-1.5"><Badge tone="amber">Not paid yet</Badge><ConfirmFeeButtons weekly id={c.id} name={c.studentName} amountLabel={formatMoney(c.price)} /></div>}</TD>
                  <TD><div className="flex justify-end gap-2"><Button asChild size="sm" variant="outline"><a href={`/meet/class/${c.id}`} target="_blank" rel="noreferrer">Join</a></Button>{c.status === "DUE" && !c.proofSubmittedAt && <CancelClassButton id={c.id} />}</div></TD></TR>
              ))}</TBody>
            </Table>
          )}
        </Section>
      )}
      </div>
      <div className="order-first flex min-w-0 flex-col gap-6 xl:order-none">
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-2">
          <Link href="/t/earnings" className="flex min-h-32 flex-col rounded-2xl bg-primary/15 p-4 transition hover:-translate-y-0.5 hover:shadow-md dark:bg-primary/20">
            <span className="text-xs font-medium opacity-80">Subscription</span>
            <span className="mt-2"><StatusBadge status={sub.status} /></span>
            <span className="mt-auto pt-3 text-[11px] opacity-80">{sub.interval === "YEARLY" ? "Yearly" : "Monthly"} · {formatMoney(sub.amount)} for {fmtDate(sub.periodStart, undefined, "d MMM")} – {fmtDate(sub.periodEnd, undefined, "d MMM yy")}</span>
          </Link>
          <Link href="/t/earnings" className="flex min-h-32 flex-col rounded-2xl bg-emerald-100 p-4 text-emerald-950 transition hover:-translate-y-0.5 hover:shadow-md dark:bg-emerald-500/15 dark:text-emerald-50">
            <span className="flex items-center justify-between text-xs font-medium opacity-80">Available balance <Wallet className="size-4" /></span>
            <span className="mt-2 text-2xl font-semibold tabular-nums">{formatMoney(balance.balance)}</span>
            <span className="mt-auto pt-3 text-[11px] opacity-80">{formatMoney(balance.pending)} pending from unpaid fees</span>
          </Link>
          <div className="flex min-h-32 flex-col rounded-2xl bg-amber-100 p-4 text-amber-950 sm:col-span-1 xl:col-span-2 dark:bg-amber-500/15 dark:text-amber-50">
            <span className="flex items-center justify-between text-xs font-medium opacity-80">Weekly students <Users className="size-4" /></span>
            <span className="mt-2 text-2xl font-semibold tabular-nums">{weekly.links.length}</span>
            <span className="mt-auto pt-3 text-[11px] opacity-80">{demos.upcoming.length} demo{demos.upcoming.length === 1 ? "" : "s"} coming up</span>
          </div>
        </div>
        <Section title="How it works">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-2"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" /><span>Students who pick your subject, class, board and one of your time slots book a demo with you. After 3 demos they choose a teacher.</span></li>
            <li className="flex gap-2"><Wallet className="mt-0.5 size-4 shrink-0 text-primary" />Each student pays you {formatMoney(MARKET.classPrice)} per class. You keep all of it.</li>
          </ul>
        </Section>
      </div>
      </div>
    </>
  );
}
