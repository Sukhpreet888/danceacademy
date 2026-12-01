"use server";
import { redirect } from "next/navigation";
import { run } from "../web/action";
import { actionAuth } from "../web/session";
import * as orgs from "../services/orgs";
import { asPlatform } from "../db";
import { AppError } from "../errors";

async function sa() {
  const a = await actionAuth();
  if (!a.user.isSuperAdmin) throw new AppError("Super Admin access required", "FORBIDDEN");
  return a;
}

export async function createOrgAction(input: Record<string, unknown>) {
  return run(async () => {
    const a = await sa();
    const r = await orgs.createOrganisation(a.actor, input);
    return { id: r.org.id, inviteLink: r.inviteLink };
  }, "Organisation created");
}
export async function setOrgStatusAction(orgId: string, status: "ACTIVE" | "SUSPENDED" | "REJECTED", input?: { reason?: string }) {
  return run(async () => { const a = await sa(); await orgs.setOrganisationStatus(a.actor, orgId, status, input?.reason); }, `Organisation ${status === "ACTIVE" ? "activated" : status.toLowerCase()}`);
}
export async function deleteOrgAction(orgId: string) {
  return run(async () => { const a = await sa(); await orgs.deleteOrganisation(a.actor, orgId); }, "Organisation deleted");
}
export async function updateOrgAdminAction(orgId: string, input: Record<string, unknown>) {
  return run(async () => { const a = await sa(); await orgs.adminUpdateOrganisation(a.actor, orgId, input); }, "Saved");
}
export async function upsertPlanAction(id: string | null, input: Record<string, unknown>) {
  return run(async () => { const a = await sa(); await orgs.upsertPlan(a.actor, id, input); }, "Plan saved");
}
export async function startSupportAction(orgId: string, input: { mode: "READ_ONLY" | "SUPPORT"; reason: string }) {
  const r = await run(async () => {
    const a = await sa();
    const org = await orgs.startSupportSession(a.actor, a.session.id, orgId, input.mode, input.reason ?? "");
    return { to: `/o/${org.slug}` };
  });
  return r;
}
export async function endSupportAction() {
  const a = await actionAuth();
  await orgs.endSupportSession(a.actor, a.session.id);
  redirect("/admin/organisations");
}
export async function createAnnouncementAction(input: Record<string, unknown>) {
  return run(async () => { const a = await sa(); await orgs.createPlatformAnnouncement(a.actor, input); }, "Announcement published");
}
export async function deleteAnnouncementAction(id: string) {
  return run(async () => { const a = await sa(); await orgs.deleteAnnouncement(a.actor, id); }, "Announcement removed");
}
export async function upsertPlatformTemplateAction(input: Record<string, unknown>) {
  return run(async () => { const a = await sa(); await asPlatform((tx) => orgs.upsertTemplate(tx, a.actor, null, input)); }, "Template saved");
}
export async function resetPlatformTemplateAction(key: string, channel: string) {
  return run(async () => { const a = await sa(); await asPlatform((tx) => orgs.resetTemplate(tx, a.actor, null, key, channel)); }, "Template reset");
}
export async function setPlatformSettingAction(key: string, value: unknown) {
  return run(async () => { const a = await sa(); await orgs.setPlatformSetting(a.actor, key, value); }, "Settings saved");
}
export async function runJobsNowAction() {
  return run(async () => {
    await sa();
    const { runTick } = await import("../jobs/tick");
    return runTick({ maintenance: true });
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
      const r = await adapter.send({ channel: "EMAIL", to, subject: "Batchwise test email", body: `This is a test email from Batchwise, sent by ${a.user.name}.\n\nIf you received it, email delivery is working.` });
      return { provider: r.provider, delivered: r.provider !== "log" };
    } catch (e) {
      throw new AppError(`Sending failed: ${String((e as Error).message).slice(0, 300)}`, "BAD_REQUEST");
    }
  });
}
