// Marketplace pricing. Amounts are paise. Each charge row stores its own amounts,
// so changing these later never rewrites history.
export const MARKET = {
  subscriptionPrice: 20000, // ₹200 per month (teacher)
  chatQuota: 200, // AI chats included per subscription period
  classPrice: 10000, // ₹100 one-off per student per class joined
  platformShare: 3000, // ₹30 of each ₹100 to the platform
  teacherShare: 7000, // ₹70 of each ₹100 to the teacher
  graceDays: 7, // AI stays on while a new period's subscription is unpaid, for this many days
  aiRepliesPerChatPerDay: 40, // cost guard per chat
} as const;
