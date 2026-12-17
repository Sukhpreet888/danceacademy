// Marketplace pricing. Amounts are paise. Each charge row stores its own amounts,
// so changing these later never rewrites history.
export const MARKET = {
  subscriptionPrice: 20000, // ₹200 per month (teacher, monthly plan)
  yearlyPrice: 200000, // ₹2,000 per year (teacher, yearly plan: 2 months free)
  chatQuota: 200, // legacy: stored on subscription rows (chat feature removed 2026-12-17)
  classPrice: 10000, // ₹100 per student per class
  demoFee: 9900, // ₹99 per subject request, for its 3 demo classes (paid to the platform QR, approved by the Super Admin)
  // Since 17 Dec 2026 the teacher keeps the whole class fee (was ₹30 platform / ₹70 teacher; old charge rows keep their split).
  platformShare: 0,
  teacherShare: 10000,
  graceDays: 7, // a new period's subscription counts as active while unpaid for this many days
  affiliateRateBps: 2000, // affiliates earn 20% of every paid subscription from each teacher they referred (no time limit)
  referralCookieDays: 60, // how long a referral link visit is remembered
} as const;

export const PLANS = {
  MONTHLY: { label: "Monthly", price: MARKET.subscriptionPrice, per: "month", note: "Unlimited class posts" },
  YEARLY: { label: "Yearly", price: MARKET.yearlyPrice, per: "year", note: "2 months free" },
} as const;
export type PlanInterval = keyof typeof PLANS;
