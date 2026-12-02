// Marketplace pricing. Amounts are paise. Each charge row stores its own amounts,
// so changing these later never rewrites history.
export const MARKET = {
  subscriptionPrice: 20000, // ₹200 per month (teacher, monthly plan)
  yearlyPrice: 200000, // ₹2,000 per year (teacher, yearly plan: 2 months free)
  chatQuota: 200, // AI chats included per month (on both plans)
  classPrice: 10000, // ₹100 one-off per student per class joined
  platformShare: 3000, // ₹30 of each ₹100 to the platform
  teacherShare: 7000, // ₹70 of each ₹100 to the teacher
  graceDays: 7, // AI stays on while a new period's subscription is unpaid, for this many days
  aiRepliesPerChatPerDay: 40, // cost guard per chat
  affiliateRateBps: 2000, // affiliates earn 20% of each paid subscription…
  affiliateMonths: 12, // …for the first 12 months after the teacher was referred
  referralCookieDays: 60, // how long a referral link visit is remembered
} as const;

export const PLANS = {
  MONTHLY: { label: "Monthly", price: MARKET.subscriptionPrice, per: "month", note: "200 AI chats every month" },
  YEARLY: { label: "Yearly", price: MARKET.yearlyPrice, per: "year", note: "200 AI chats every month · 2 months free" },
} as const;
export type PlanInterval = keyof typeof PLANS;
