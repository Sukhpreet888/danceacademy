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

// Placeholders use {{name}}.
export const DEFAULT_TEMPLATES: Record<string, TemplateDef> = {
  "auth.password_reset": {
    name: "Password reset",
    category: "ESSENTIAL",
    subject: "Reset your Nexora Tutors password",
    body: "Hi {{name}}, use this link to reset your password: {{link}}\n\nThe link expires in 60 minutes. If you didn't request this, you can ignore this email.",
    vars: ["name", "link"],
  },
  message: {
    name: "General message",
    category: "ESSENTIAL",
    subject: "{{title}}",
    body: "{{message}}",
    vars: ["title", "message"],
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
