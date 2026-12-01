import type { NotificationCategory, NotificationChannel } from "@prisma/client";

export interface TemplateDef {
  name: string;
  category: NotificationCategory;
  /** subject used for EMAIL and IN_APP title */
  subject: string;
  /** long form (email / in-app) */
  body: string;
  /** short form (SMS / WhatsApp). Falls back to body. */
  short?: string;
  vars: string[];
}

// Placeholders use {{name}}. Organisations can override any template per channel.
export const DEFAULT_TEMPLATES: Record<string, TemplateDef> = {
  "class.cancelled": {
    name: "Class cancelled",
    category: "ESSENTIAL",
    subject: "{{batch}} class on {{date}} cancelled",
    body: "Dear {{name}}, the {{batch}} class scheduled for {{time}} on {{date}} has been cancelled. Reason: {{reason}}. {{replacement}}{{message}}\n\n— {{org}}",
    short: "{{org}}: {{batch}} class at {{time}} on {{date}} is cancelled. Reason: {{reason}}. {{replacement}}",
    vars: ["name", "batch", "service", "date", "time", "reason", "message", "replacement", "org"],
  },
  "class.rescheduled": {
    name: "Class rescheduled",
    category: "ESSENTIAL",
    subject: "{{batch}} class moved to {{newDate}} {{newTime}}",
    body: "Dear {{name}}, the {{batch}} class originally scheduled for {{oldTime}} on {{oldDate}} has been rescheduled to {{newTime}} on {{newDate}}. {{reason}}\n\n— {{org}}",
    short: "{{org}}: {{batch}} class moved from {{oldDate}} {{oldTime}} to {{newDate}} {{newTime}}.",
    vars: ["name", "batch", "oldDate", "oldTime", "newDate", "newTime", "reason", "org"],
  },
  "class.reminder": {
    name: "Class reminder",
    category: "REMINDER",
    subject: "Reminder: {{batch}} class {{when}}",
    body: "Dear {{name}}, this is a reminder that your {{batch}} class is {{when}} — {{date}} at {{time}}. {{where}}\n\n— {{org}}",
    short: "{{org}}: Reminder — {{batch}} class {{when}} ({{date}}, {{time}}). {{where}}",
    vars: ["name", "batch", "date", "time", "when", "where", "org"],
  },
  "fee.reminder.upcoming": {
    name: "Fee due soon",
    category: "REMINDER",
    subject: "Fee of {{amount}} due on {{dueDate}}",
    body: "Dear {{name}}, your {{label}} of {{amount}} for the {{batch}} batch is due on {{dueDate}}. {{partial}}Please contact {{org}} for payment details.\n\n— {{org}}",
    short: "{{org}}: Your {{label}} of {{amount}} for {{batch}} is due on {{dueDate}}.",
    vars: ["name", "amount", "label", "batch", "dueDate", "partial", "org"],
  },
  "fee.reminder.due_today": {
    name: "Fee due today",
    category: "REMINDER",
    subject: "Fee of {{amount}} due today",
    body: "Dear {{name}}, your {{label}} of {{amount}} for the {{batch}} batch is due today ({{dueDate}}). {{partial}}Please contact {{org}} for payment details.\n\n— {{org}}",
    short: "{{org}}: Your {{label}} of {{amount}} for {{batch}} is due today.",
    vars: ["name", "amount", "label", "batch", "dueDate", "partial", "org"],
  },
  "fee.reminder.overdue": {
    name: "Fee overdue",
    category: "REMINDER",
    subject: "Overdue fee: {{amount}}",
    body: "Dear {{name}}, your {{label}} of {{amount}} for the {{batch}} batch was due on {{dueDate}} and is now overdue. {{partial}}Please contact {{org}} to clear the balance.\n\n— {{org}}",
    short: "{{org}}: {{amount}} for {{batch}} was due on {{dueDate}} and is overdue.",
    vars: ["name", "amount", "label", "batch", "dueDate", "partial", "org"],
  },
  "payment.receipt": {
    name: "Payment receipt",
    category: "ESSENTIAL",
    subject: "Payment received — receipt {{receipt}}",
    body: "Dear {{name}}, we have received {{amount}} via {{method}} for {{batch}} on {{date}}. Receipt no. {{receipt}}. Outstanding balance: {{outstanding}}.\n\n— {{org}}",
    short: "{{org}}: Received {{amount}} for {{batch}}. Receipt {{receipt}}. Balance {{outstanding}}.",
    vars: ["name", "amount", "method", "batch", "date", "receipt", "outstanding", "org"],
  },
  "enrolment.welcome": {
    name: "Enrolment confirmation",
    category: "ESSENTIAL",
    subject: "Welcome to {{batch}}",
    body: "Dear {{name}}, you are now enrolled in {{batch}} ({{service}}). Classes: {{schedule}}. Start date: {{startDate}}.\n\n— {{org}}",
    short: "{{org}}: You're enrolled in {{batch}}. Classes {{schedule}} from {{startDate}}.",
    vars: ["name", "batch", "service", "schedule", "startDate", "org"],
  },
  "demo.booking.received": {
    name: "Demo request received",
    category: "ESSENTIAL",
    subject: "Demo request received — {{service}}",
    body: "Hi {{name}}, thanks for booking a demo class for {{service}} ({{batch}}) on {{date}} at {{time}}. Booking ref {{ref}}. {{org}} will confirm shortly.",
    short: "{{org}}: Demo request {{ref}} for {{service}} on {{date}} {{time}} received. We'll confirm shortly.",
    vars: ["name", "service", "batch", "date", "time", "ref", "org"],
  },
  "demo.booking.new": {
    name: "New demo booking (staff)",
    category: "ESSENTIAL",
    subject: "New demo booking: {{student}} — {{batch}}",
    body: "{{student}} ({{phone}}) requested a demo for {{service}} / {{batch}} on {{date}} at {{time}}. Ref {{ref}}.",
    vars: ["student", "phone", "service", "batch", "date", "time", "ref"],
  },
  "demo.confirmed": {
    name: "Demo confirmed",
    category: "ESSENTIAL",
    subject: "Your demo class is confirmed",
    body: "Hi {{name}}, your demo class for {{service}} ({{batch}}) is confirmed for {{date}} at {{time}}. {{where}}\n\n— {{org}}",
    short: "{{org}}: Demo confirmed for {{date}} at {{time}}. {{where}}",
    vars: ["name", "service", "batch", "date", "time", "where", "org"],
  },
  "demo.rescheduled": {
    name: "Demo rescheduled",
    category: "ESSENTIAL",
    subject: "Your demo class has been rescheduled",
    body: "Hi {{name}}, your demo class for {{service}} has been moved to {{date}} at {{time}}. {{where}}\n\n— {{org}}",
    short: "{{org}}: Demo moved to {{date}} at {{time}}.",
    vars: ["name", "service", "date", "time", "where", "org"],
  },
  "demo.cancelled": {
    name: "Demo cancelled",
    category: "ESSENTIAL",
    subject: "Demo class cancelled",
    body: "Hi {{name}}, your demo class for {{service}} on {{date}} at {{time}} has been cancelled. {{reason}}\n\n— {{org}}",
    vars: ["name", "service", "date", "time", "reason", "org"],
  },
  "demo.reminder": {
    name: "Demo reminder",
    category: "REMINDER",
    subject: "Reminder: demo class {{when}}",
    body: "Hi {{name}}, a reminder that your demo class for {{service}} is {{when}} — {{date}} at {{time}}. {{where}}\n\n— {{org}}",
    short: "{{org}}: Demo class {{when}} ({{date}}, {{time}}).",
    vars: ["name", "service", "date", "time", "when", "where", "org"],
  },
  "staff.assigned": {
    name: "Staff — batch / class update",
    category: "ESSENTIAL",
    subject: "{{title}}",
    body: "{{message}}",
    vars: ["title", "message"],
  },
  "staff.invite": {
    name: "Staff invitation",
    category: "ESSENTIAL",
    subject: "You're invited to join {{org}} on Batchwise",
    body: "Hi {{name}}, {{inviter}} has invited you to join {{org}} as {{role}}. Accept your invitation: {{link}}\n\nThis link expires in 7 days.",
    short: "{{org}} invited you to Batchwise: {{link}}",
    vars: ["name", "org", "role", "inviter", "link"],
  },
  "student.login_created": {
    name: "Student portal login details",
    category: "ESSENTIAL",
    subject: "Your {{org}} student portal login",
    body: "Hi {{name}}, your student portal for {{org}} is ready. You can see your classes, cancellations, fees and receipts there.\n\nSign in: {{link}}\nEmail: {{email}}\nPassword: {{password}}\n\nPlease change your password after signing in (Account & security). If you weren't expecting this email, contact {{org}}.",
    vars: ["name", "org", "link", "email", "password"],
  },
  "student.password_changed": {
    name: "Student portal password changed",
    category: "ESSENTIAL",
    subject: "Your {{org}} student portal password was changed",
    body: "Hi {{name}}, {{org}} has set a new password for your student portal.\n\nSign in: {{link}}\nEmail: {{email}}\nPassword: {{password}}\n\nYou've been signed out on other devices. Please change your password after signing in (Account & security). If you didn't ask for this, contact {{org}}.",
    vars: ["name", "org", "link", "email", "password"],
  },
  "student.invite": {
    name: "Student portal invitation",
    category: "ESSENTIAL",
    subject: "Access your {{org}} student portal",
    body: "Hi {{name}}, set up your student portal to view classes, fees and receipts: {{link}}\n\nThis link expires in 7 days.",
    short: "{{org}}: set up your student portal: {{link}}",
    vars: ["name", "org", "link"],
  },
  "auth.password_reset": {
    name: "Password reset",
    category: "ESSENTIAL",
    subject: "Reset your Batchwise password",
    body: "Hi {{name}}, use this link to reset your password: {{link}}\n\nThe link expires in 60 minutes. If you didn't request this, you can ignore this email.",
    vars: ["name", "link"],
  },
  "org.registration": {
    name: "New organisation registration (admin)",
    category: "ESSENTIAL",
    subject: "New organisation awaiting approval: {{org}}",
    body: "{{org}} ({{email}}) registered and is awaiting approval.",
    vars: ["org", "email"],
  },
  "org.approved": {
    name: "Organisation approved",
    category: "ESSENTIAL",
    subject: "{{org}} is approved",
    body: "Hi {{name}}, {{org}} has been approved. Sign in to set up your services and batches: {{link}}",
    vars: ["name", "org", "link"],
  },
  "org.rejected": {
    name: "Organisation registration rejected",
    category: "ESSENTIAL",
    subject: "Update on your {{org}} registration",
    body: "Hi {{name}}, unfortunately we could not approve {{org}}. Reason: {{reason}}",
    vars: ["name", "org", "reason"],
  },
  announcement: {
    name: "Announcement",
    category: "MARKETING",
    subject: "{{title}}",
    body: "{{body}}\n\n— {{org}}",
    short: "{{org}}: {{title}} — {{body}}",
    vars: ["title", "body", "org"],
  },
};

export function renderTemplate(text: string, vars: Record<string, string | number | null | undefined>) {
  return text
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (vars[k] == null ? "" : String(vars[k])))
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function defaultFor(key: string, channel: NotificationChannel) {
  const t = DEFAULT_TEMPLATES[key];
  if (!t) return null;
  const isShort = channel === "SMS" || channel === "WHATSAPP";
  return { subject: t.subject, body: isShort ? (t.short ?? t.body) : t.body, category: t.category };
}
