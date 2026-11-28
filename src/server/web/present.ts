import type { SessionLite } from "@/components/org/session-actions";
import { fmtDate, fmtTime } from "@/lib/utils";
import { localDateStr, localTimeStr } from "../tz";
import type { OrgCtx } from "../context";
import { canManageSession } from "../services/schedule";

export function sessionLite(s: { id: string; status: string; startsAt: Date; endsAt: Date; batch: { name: string } }, tz: string): SessionLite {
  return {
    id: s.id, status: s.status, title: s.batch.name,
    when: `${fmtDate(s.startsAt, tz, "EEE d MMM")}, ${fmtTime(s.startsAt, tz)}–${fmtTime(s.endsAt, tz)}`,
    date: localDateStr(s.startsAt, tz), startTime: localTimeStr(s.startsAt, tz), endTime: localTimeStr(s.endsAt, tz), ended: s.endsAt < new Date(),
  };
}

export function canManage(ctx: OrgCtx, s: { instructorId: string | null; batchId: string }) {
  if (ctx.readOnly) return false;
  return canManageSession(ctx, { instructorId: s.instructorId, batch: { staff: ctx.assignedBatchIds?.includes(s.batchId) && ctx.member ? [{ memberId: ctx.member.id }] : [] } });
}

import { notFound } from "next/navigation";
import type { PermissionKey } from "@/lib/permissions";
export function guard(ctx: OrgCtx, ...anyOf: PermissionKey[]) {
  if (!anyOf.some((p) => ctx.perms.has(p))) notFound();
}
export type SP = Promise<Record<string, string | undefined>>;
