import Link from "next/link";
import { Store } from "lucide-react";
import { getLearnerPage } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";
import { asPlatform } from "@/server/db";
import { upiLink } from "@/server/marketplace/payments";
import { PayFeeButton } from "@/components/market/payments";

export const metadata = { title: "My classes" };

export default async function LearnHome() {
  const { auth, db } = await getLearnerPage();
  const joined = await db((tx) => tx.postEnrollment.findMany({ where: { studentUserId: auth.user.id }, include: { post: { include: { teacher: { select: { displayName: true } } } } }, orderBy: { createdAt: "desc" } }));
  // Teachers' payment QRs (public info shown on their class pages).
  const qrs = new Map((await asPlatform((tx) => tx.teacherProfile.findMany({ where: { id: { in: [...new Set(joined.map((j) => j.teacherId))] } }, select: { id: true, displayName: true, paymentQrUrl: true, paymentUpi: true } }))).map((t) => [t.id, t]));
  const due = joined.filter((j) => j.status === "DUE").reduce((a, j) => a + j.price, 0);
  return (
    <>
      <PageHeader title={`Hi ${auth.user.name.split(" ")[0]} 👋`} description="Your classes and class fees." actions={<Button asChild><Link href="/classes"><Store className="size-4" /> Find classes</Link></Button>} />
      <div className="grid grid-cols-2 gap-3">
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
