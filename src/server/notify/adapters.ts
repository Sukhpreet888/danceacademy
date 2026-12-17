import type { NotificationChannel } from "@prisma/client";
import { createHmac } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface OutboundMessage {
  channel: NotificationChannel;
  to: string;
  subject?: string | null;
  body: string;
}
export interface SendResult {
  provider: string;
  providerMessageId?: string;
}
/** A delivery provider. Implement this interface to plug in any email/SMS/WhatsApp vendor. */
export interface ChannelAdapter {
  name: string;
  send(msg: OutboundMessage): Promise<SendResult>;
}

/** Development adapter: writes to stdout and storage/outbox.log. Never fails. */
class LogAdapter implements ChannelAdapter {
  name = "log";
  async send(msg: OutboundMessage): Promise<SendResult> {
    const line = `[${new Date().toISOString()}] ${msg.channel} → ${msg.to}${msg.subject ? ` | ${msg.subject}` : ""}\n${msg.body}\n---\n`;
    if (process.env.NODE_ENV !== "test") console.log(`[notify:${msg.channel}] → ${msg.to}: ${msg.subject ?? msg.body.slice(0, 80)}`);
    try {
      const dir = path.join(process.cwd(), "storage");
      await mkdir(dir, { recursive: true });
      await appendFile(path.join(dir, "outbox.log"), line);
    } catch { /* ignore */ }
    return { provider: "log" };
  }
}

class SmtpAdapter implements ChannelAdapter {
  name = "smtp";
  private transporter: import("nodemailer").Transporter | null = null;
  private async t() {
    if (!this.transporter) {
      const nodemailer = await import("nodemailer");
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      });
    }
    return this.transporter;
  }
  async send(msg: OutboundMessage): Promise<SendResult> {
    const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#111">${escapeHtml(msg.body).replace(/\n/g, "<br>")}</div>`;
    const info = await (await this.t()).sendMail({ from: process.env.EMAIL_FROM, to: msg.to, subject: msg.subject ?? "Notification", text: msg.body, html });
    return { provider: "smtp", providerMessageId: info.messageId };
  }
}

class TwilioAdapter implements ChannelAdapter {
  name = "twilio";
  constructor(private kind: "sms" | "whatsapp") {}
  async send(msg: OutboundMessage): Promise<SendResult> {
    const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) throw new Error("Twilio is not configured");
    const from = this.kind === "sms" ? process.env.TWILIO_SMS_FROM! : `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`;
    const to = this.kind === "sms" ? msg.to : `whatsapp:${msg.to}`;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ From: from, To: to, Body: msg.body }),
    });
    const json = (await res.json()) as { sid?: string; message?: string };
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${json.message ?? "error"}`);
    return { provider: `twilio-${this.kind}`, providerMessageId: json.sid };
  }
}

class MetaWhatsAppAdapter implements ChannelAdapter {
  name = "meta";
  async send(msg: OutboundMessage): Promise<SendResult> {
    const token = process.env.META_WA_TOKEN, phoneId = process.env.META_WA_PHONE_NUMBER_ID;
    if (!token || !phoneId) throw new Error("Meta WhatsApp is not configured");
    const res = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: msg.to.replace(/^\+/, ""), type: "text", text: { body: msg.body } }),
    });
    const json = (await res.json()) as { messages?: { id: string }[]; error?: { message: string } };
    if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${json.error?.message ?? "error"}`);
    return { provider: "meta-whatsapp", providerMessageId: json.messages?.[0]?.id };
  }
}

/** Generic HTTPS webhook: lets any provider/bridge receive signed JSON. */
class WebhookAdapter implements ChannelAdapter {
  name = "webhook";
  async send(msg: OutboundMessage): Promise<SendResult> {
    const url = process.env.NOTIFY_WEBHOOK_URL;
    if (!url) throw new Error("NOTIFY_WEBHOOK_URL is not configured");
    const body = JSON.stringify(msg);
    const sig = createHmac("sha256", process.env.NOTIFY_WEBHOOK_SECRET ?? "").update(body).digest("hex");
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Signature": sig }, body });
    if (!res.ok) throw new Error(`Webhook ${res.status}`);
    return { provider: "webhook" };
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const cache = new Map<string, ChannelAdapter>();
export function getAdapter(channel: NotificationChannel): ChannelAdapter {
  const key =
    channel === "EMAIL" ? `email:${process.env.EMAIL_PROVIDER ?? "log"}`
    : channel === "SMS" ? `sms:${process.env.SMS_PROVIDER ?? "log"}`
    : channel === "WHATSAPP" ? `wa:${process.env.WHATSAPP_PROVIDER ?? "log"}`
    : "inapp";
  let a = cache.get(key);
  if (a) return a;
  switch (key) {
    case "email:smtp": case "email:gmail": a = new SmtpAdapter(); break;
    case "sms:twilio": a = new TwilioAdapter("sms"); break;
    case "wa:twilio": a = new TwilioAdapter("whatsapp"); break;
    case "wa:meta": a = new MetaWhatsAppAdapter(); break;
    case "sms:webhook": case "wa:webhook": case "email:webhook": a = new WebhookAdapter(); break;
    default: a = new LogAdapter();
  }
  cache.set(key, a);
  return a;
}

/** Test hook: override an adapter (e.g. to simulate failures). */
export function setAdapterForTests(channel: NotificationChannel, adapter: ChannelAdapter | null) {
  const key = channel === "EMAIL" ? `email:${process.env.EMAIL_PROVIDER ?? "log"}` : channel === "SMS" ? `sms:${process.env.SMS_PROVIDER ?? "log"}` : `wa:${process.env.WHATSAPP_PROVIDER ?? "log"}`;
  if (adapter) cache.set(key, adapter); else cache.delete(key);
}

/** True when emails actually leave the system (not just the development log). */
export function emailDeliveryConfigured() {
  const p = process.env.EMAIL_PROVIDER ?? "log";
  // "gmail" is accepted as another name for smtp (Gmail's SMTP server).
  return ((p === "smtp" || p === "gmail") && !!(process.env.SMTP_HOST || p === "gmail")) || (p === "webhook" && !!process.env.NOTIFY_WEBHOOK_URL);
}
