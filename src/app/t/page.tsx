import Link from "next/link";
import { Wallet, Megaphone, Users } from "lucide-react";
import { getTeacherPage, teacherOverview } from "@/server/marketplace/pages";
import { profileGaps, teacherSlots } from "@/server/marketplace/tutoring";
import { PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { PostEditor } from "@/components/market/post-actions";
import { fmtDate, formatMoney } from "@/lib/utils";
import { MARKET } from "@/lib/marketplace";

export const metadata = { title: "Teacher dashboard" };

export default async function TeacherHome() {
  const { teacher, db } = await getTeacherPage();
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
            : `Start your ${formatMoney(sub.amount)} ${sub.interval === "YEARLY" ? "yearly" : "monthly"} subscription: pay by UPI QR and upload the screenshot.`}</span>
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
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="How it works">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-2"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" /><span>Post a class with full details. Students find it on the <Link href="/classes" className="text-primary hover:underline">marketplace</Link>.</span></li>
            <li className="flex gap-2"><Wallet className="mt-0.5 size-4 shrink-0 text-primary" />Each student who joins pays {formatMoney(MARKET.classPrice)}: {formatMoney(MARKET.teacherShare)} is yours and {formatMoney(MARKET.platformShare)} is the platform fee.</li>
          </ul>
        </Section>
      </div>
    </>
  );
}
