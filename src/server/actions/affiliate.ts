"use server";
import { run } from "../web/action";
import { actionAuth } from "../web/session";
import * as AF from "../affiliates/service";

type In = Record<string, unknown>;

export async function applyAffiliateAction(input: In) {
  return run(async () => { const a = await actionAuth(); await AF.applyAffiliate(a.actor, input); }, "Application saved");
}
export async function setAffiliateStatusAction(id: string, status: "APPROVED" | "REJECTED" | "SUSPENDED", input?: { note?: string }) {
  return run(async () => { const a = await actionAuth(); await AF.setAffiliateStatus(a.actor, id, status, input?.note); }, status === "APPROVED" ? "Affiliate approved" : status === "REJECTED" ? "Application rejected" : "Affiliate suspended");
}
export async function recordAffiliatePayoutAction(affiliateId: string, input: In) {
  return run(async () => { const a = await actionAuth(); await AF.recordAffiliatePayout(a.actor, affiliateId, input); }, "Payout recorded");
}
