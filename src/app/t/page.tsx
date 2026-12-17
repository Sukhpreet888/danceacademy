import Link from "next/link";
import { Wallet, Megaphone, Users } from "lucide-react";
import { getTeacherPage, teacherOverview } from "@/server/marketplace/pages";
import { profileGaps, teacherSlots } from "@/server/marketplace/tutoring";
import { PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { PostEditor } from "@/components/market/post-actions";
import { fmtDate, formatMoney } from "@/lib/utils";
import { MARKET } from "@/lib/marketplace";
import { teacherDemos } from "@/server/marketplace/demos";
import { CancelClassButton, CancelDemoButton } from "@/components/market/demos";
import { teacherWeekly } from "@/server/marketplace/my-teacher";
import { ConfirmFeeButtons } from "@/components/market/payments";
import { slotName } from "@/lib/tutoring";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { demoWhen } from "@/lib/tutoring";

export const metadata = { title: "Teacher dashboard" };
export const dynamic = "force-dynamic";

export default async function TeacherHome() {
  const { teacher, db, auth } = await getTeacherPage();
  const [demos, weekly] = await Promise.all([teacherDemos(auth.actor), teacherWeekly(auth.actor)]);
  const { subscription, balance } = await teacherOverview(teacher.id);
  const [posts, students, toConfirm] = await db((tx) => Promise.all([
    tx.marketPost.count({ where: { teacherId: teacher.id, status: "PUBLISHED" } }),
    tx.postEnrollment.count({ where: { teacherId: teacher.id, status: { in: ["DUE", "PAID"] } } }),
    tx.postEnrollment.count({ where: { teacherId: teacher.id, status: "DUE", proofSubmittedAt: { not: null } } }),
  ]));
  const sub = subscription.sub;
  const gaps = profileGaps(teacher, (await teacherSlots(teacher.id)).length);
  return (
    <>
      <PageHeader title={`Welcome, ${teacher.displayName.split(" ")[0]}`} description="Post classes, manage your students and track what you've earned." actions={<PostEditor hasQr={!!teacher.paymentQrUrl} />} />
      {sub.status === "DUE" && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${sub.proofSubmittedAt ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"}`}>
          <span>{sub.proofSubmittedAt
            ? "Your subscription payment is waiting for approval by the Nexora Tutors team."
            : `Start your ${formatMoney(sub.amount)} ${sub.interval === "YEARLY" ? "yearly" : "monthly"} subscription: pay by UPI QR and upload the screenshot.`}
            {!subscription.active && <strong className="block">Students can&apos;t see you or book demos with you until your subscription is paid{sub.proofSubmittedAt ? " and approved" : ""}.</strong>}</span>
          {!sub.proofSubmittedAt && <Link href="/t/earnings" className="font-medium underline">Pay now →</Link>}
        </div>
      )}
      {toConfirm > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-300 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
          <span>{toConfirm} student payment{toConfirm === 1 ? "" : "s"} to confirm — students paid your QR and uploaded a screenshot.</span>
          <Link href="/t/posts" className="font-medium underline">Open My posts → Students</Link>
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
          <span><b>Required:</b> add your UPI payment QR. You can&apos;t publish classes or take students until you do — students pay their class fee to it.</span>
          <Link href="/t/earnings" className="font-medium underline">Add payment QR →</Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Subscription" value={<StatusBadge status={sub.status} />} hint={`${sub.interval === "YEARLY" ? "Yearly" : "Monthly"} · ${formatMoney(sub.amount)} for ${fmtDate(sub.periodStart, undefined, "d MMM")} – ${fmtDate(sub.periodEnd, undefined, "d MMM yy")}`} href="/t/earnings" />
        <StatCard label="Available balance" value={formatMoney(balance.balance)} hint={`${formatMoney(balance.pending)} pending from unpaid fees`} icon={<Wallet />} tone="green" href="/t/earnings" />
        <StatCard label="Students joined" value={students} hint={`${posts} live class${posts === 1 ? "" : "es"}`} icon={<Users />} />
      </div>
      <Section title={`Demo classes booked with you${demos.upcoming.length ? ` (${demos.upcoming.length} coming up)` : ""}`} description={`Students who booked a free 1-hour demo in your time slots. You can join from 1 hour before, or cancel before it starts (the student is told).${teacher.meetingUrl ? " Join opens your Zoom link." : " Add your Zoom link in Profile to use it for all your classes."}`} className="mt-6" flush>
        {demos.upcoming.length === 0 && demos.past.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">No demos yet. Students who choose your subject, board and one of your time slots can book one.</p>
        ) : (
          <Table>
            <THead><TR><TH>Student</TH><TH>When (IST)</TH><TH /></TR></THead>
            <TBody>
              {demos.upcoming.map((d) => (
                <TR key={d.id}><TD><div className="font-medium">{d.student.name}</div><div className="text-xs text-muted-foreground">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></TD><TD>{demoWhen(d.startsAt)}</TD>
                  <TD><div className="flex justify-end gap-2"><Button asChild size="sm"><a href={`/meet/demo/${d.id}`} target="_blank" rel="noreferrer">Join</a></Button><CancelDemoButton id={d.id} who="teacher" /></div></TD></TR>
              ))}
              {demos.past.map((d) => (
                <TR key={d.id} className="text-muted-foreground"><TD>{d.student.name}<div className="text-xs">{d.subject}{d.grade ? ` · Class ${d.grade}` : ""} · {d.board}</div></TD><TD>{demoWhen(d.startsAt)}</TD>
                  <TD className="text-right">{d.status === "CANCELLED" ? <Badge tone="red">Cancelled{d.cancelledBy === "STUDENT" ? " by student" : ""}</Badge> : <Badge>Done</Badge>}</TD></TR>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
      {weekly.links.length > 0 && (
        <Section title="Weekly classes" description={`Your students: ${weekly.links.map((l) => `${l.student.name} (${l.grade ? `Class ${l.grade}, ` : ""}${slotName(l.weekday, l.startHour)})`).join(", ")}. Each class is ${formatMoney(MARKET.classPrice)}, paid to your QR before the class.`} className="mt-6" flush>
          {weekly.classes.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No upcoming classes.</p> : (
            <Table>
              <TBody>{weekly.classes.map((c) => (
                <TR key={c.id} data-testid="teacher-weekly-class"><TD><div className="font-medium">{c.studentName}</div><div className="text-xs text-muted-foreground">{c.subject}</div></TD><TD>{demoWhen(c.startsAt)}</TD>
                  <TD>{c.status === "PAID" ? <Badge tone="green">Paid</Badge> : c.proofSubmittedAt ? <ConfirmFeeButtons weekly id={c.id} name={c.studentName} amountLabel={formatMoney(c.price)} proofUrl={c.proofUrl} /> : <div className="flex items-center justify-end gap-1.5"><Badge tone="amber">Not paid yet</Badge><ConfirmFeeButtons weekly id={c.id} name={c.studentName} amountLabel={formatMoney(c.price)} /></div>}</TD>
                  <TD><div className="flex justify-end gap-2"><Button asChild size="sm" variant="outline"><a href={`/meet/class/${c.id}`} target="_blank" rel="noreferrer">Join</a></Button>{c.status === "DUE" && !c.proofSubmittedAt && <CancelClassButton id={c.id} />}</div></TD></TR>
              ))}</TBody>
            </Table>
          )}
        </Section>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="How it works">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-2"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" /><span>Post a class with full details. Students find it on the <Link href="/classes" className="text-primary hover:underline">marketplace</Link>.</span></li>
            <li className="flex gap-2"><Wallet className="mt-0.5 size-4 shrink-0 text-primary" />Each student pays you {formatMoney(MARKET.classPrice)} per class. You keep all of it.</li>
          </ul>
        </Section>
      </div>
    </>
  );
}
