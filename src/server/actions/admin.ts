"use server";
import { run } from "../web/action";
import { actionAuth } from "../web/session";
import { asPlatform } from "../db";
import { AppError } from "../errors";
import { audit } from "../audit";

async function sa() {
  const a = await actionAuth();
  if (!a.user.isSuperAdmin) throw new AppError("Super Admin access required", "FORBIDDEN");
  return a;
}

export async function setPlatformSettingAction(key: string, value: unknown) {
  return run(async () => {
    const a = await sa();
    await asPlatform(async (tx) => {
      await tx.platformSetting.upsert({ where: { key }, update: { value: value as never }, create: { key, value: value as never } });
      await audit(tx, a.actor, { action: "platform.setting", entityType: "platform_setting", entityId: null, summary: `Updated platform setting ${key}`, after: { key, value } });
    });
  }, "Settings saved");
}
export async function runJobsNowAction() {
  return run(async () => {
    await sa();
    const { runTick } = await import("../jobs/tick");
    return runTick();
  }, "Jobs executed");
}

export async function sendTestEmailAction(input: { to: string }) {
  return run(async () => {
    const a = await sa();
    const to = String(input.to ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new AppError("Enter a valid email address", "BAD_REQUEST", { to: "Invalid" });
    const { getAdapter } = await import("../notify/adapters");
    const adapter = getAdapter("EMAIL");
    try {
      const r = await adapter.send({ channel: "EMAIL", to, subject: "Nexora Tutors test email", body: `This is a test email from Nexora Tutors, sent by ${a.user.name}.\n\nIf you received it, email delivery is working.` });
      return { provider: r.provider, delivered: r.provider !== "log" };
    } catch (e) {
      throw new AppError(`Sending failed: ${String((e as Error).message).slice(0, 300)}`, "BAD_REQUEST");
    }
  });
}
