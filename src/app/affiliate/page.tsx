import { Users, Wallet, Banknote, Link2 } from "lucide-react";
import { requireAuth } from "@/server/web/session";
import { affiliateDashboard } from "@/server/affiliates/service";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { CopyLink } from "@/components/market/post-actions";
import { AffiliateApplyForm } from "@/components/market/affiliate";
import { MARKET, PLANS } from "@/lib/marketplace";
import { fmtDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Affiliate" };

export default async function AffiliatePage() {
  const auth = await requireAuth();
  const d = await affiliateDashboard(auth.user.id);
  const rate = MARKET.affiliateRateBps / 100;
  const terms = `Earn ${rate}% of every subscription payment from every teacher you refer, for as long as they stay subscribed.`;

  if (!d || d.affiliate.status === "REJECTED") {
    return (
      <>
        <PageHeader title="Become an affiliate" description={terms} />
        {d?.affiliate.status === "REJECTED" && (
          <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Your last application wasn&apos;t approved{d.affiliate.reviewNote ? `: ${d.affiliate.reviewNote}` : "."} You can update it and apply again.
          </div>
        )}
        <Section title="Your application" description="The Nexora Tutors team reviews every application, usually within a few days.">
          <AffiliateApplyForm submitLabel={d ? "Apply again" : "Apply"} initial={{ pitch: d?.affiliate.pitch ?? "", website: d?.affiliate.website ?? "", payoutDetails: d?.affiliate.payoutDetails ?? "" }} />
        </Section>
      </>
    );
  }

  const { affiliate: a, teachers, commissions, payouts, balance } = d;
  const link = `/r/${a.code}`;
  return (
    <>
      <PageHeader title="Referrals & earnings" description={terms} actions={<StatusBadge status={a.status} />} />
      {a.status === "PENDING" && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Your application is being reviewed. Your referral link starts working once you&apos;re approved.
        </div>
      )}
      {a.status === "SUSPENDED" && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          Your affiliate account is suspended: your link doesn&apos;t attribute new teachers and new payments don&apos;t earn commission. Contact support.
        </div>
      )}
      {a.status === "APPROVED" && (
        <Section title="Your referral link" description={`Teachers who open this link and sign up within ${MARKET.referralCookieDays} days are credited to you.`}>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
            <Link2 className="size-4 text-muted-foreground" />
            <code className="flex-1 break-all text-sm">{`${process.env.APP_URL ?? ""}${link}`}</code>
            <CopyLink path={link} />
          </div>
        </Section>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Teachers referred" value={teachers.length} icon={<Users />} />
        <StatCard label="Commission earned" value={formatMoney(balance.earned)} tone="green" icon={<Wallet />} />
        <StatCard label="Paid to you" value={formatMoney(balance.paidOut)} icon={<Banknote />} />
        <StatCard label="Owed to you" value={formatMoney(balance.balance)} tone="blue" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Teachers you referred" flush>
          {teachers.length === 0 ? <EmptyState title="No referrals yet" description="Share your link with teachers you know." /> : (
            <Table>
              <THead><TR><TH>Teacher</TH><TH>Plan</TH><TH>Joined</TH><TH>Subscription</TH></TR></THead>
              <TBody>{teachers.map((t) => {
                const s = t.subscriptions[0];
                const now = new Date();
                const label = !s ? "Not paid yet" : s.status === "DUE" ? "Payment awaiting approval" : s.periodEnd > now ? `Active until ${fmtDate(s.periodEnd)}` : "Expired — renewal due";
                return <TR key={t.id}><TD>{t.displayName}</TD><TD>{PLANS[t.billingInterval].label}</TD><TD>{t.referredAt ? fmtDate(t.referredAt) : "—"}</TD><TD className="text-xs">{label}</TD></TR>;
              })}</TBody>
            </Table>
          )}
        </Section>
        <Section title="Commission" flush>
          {commissions.length === 0 ? <EmptyState title="No commission yet" description="You earn when a teacher you referred pays their subscription." /> : (
            <Table>
              <THead><TR><TH>Date</TH><TH>Teacher</TH><TH>Payment</TH><TH className="text-right">You earned</TH></TR></THead>
              <TBody>{commissions.map((c) => <TR key={c.id}><TD>{fmtDate(c.createdAt)}</TD><TD>{c.subscription.teacher.displayName}</TD><TD>{formatMoney(c.baseAmount)} · {PLANS[c.subscription.interval].label.toLowerCase()}</TD><TD className="text-right font-medium">{formatMoney(c.amount)}</TD></TR>)}</TBody>
            </Table>
          )}
        </Section>
      </div>
      <Section title="Payouts" className="mt-6" flush>
        {payouts.length === 0 ? <EmptyState title="No payouts yet" /> : (
          <Table>
            <THead><TR><TH>Date</TH><TH>Method</TH><TH>Reference</TH><TH className="text-right">Amount</TH></TR></THead>
            <TBody>{payouts.map((p) => <TR key={p.id}><TD>{fmtDate(p.paidAt)}</TD><TD>{p.method ?? "—"}</TD><TD>{p.reference ?? "—"}</TD><TD className="text-right">{formatMoney(p.amount)}</TD></TR>)}</TBody>
          </Table>
        )}
      </Section>
      <Section title="Payout details" className="mt-6" description="Where we send your commission. Update it any time.">
        <AffiliateApplyForm submitLabel="Save details" initial={{ pitch: a.pitch ?? "", website: a.website ?? "", payoutDetails: a.payoutDetails ?? "" }} />
      </Section>
    </>
  );
}
