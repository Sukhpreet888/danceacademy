import { z } from "zod";
import { audit } from "../audit";
import { assertWrite, can, type OrgCtx } from "../context";
import { conflict, forbidden, notFound } from "../errors";
import { canManageSession } from "./schedule";

export const attendanceSchema = z.object({
  records: z.array(z.object({ studentId: z.string().uuid(), status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]), note: z.string().max(200).optional() })).min(1),
  markCompleted: z.boolean().default(true),
});

export async function markAttendance(ctx: OrgCtx, sessionId: string, raw: unknown) {
  assertWrite(ctx);
  const i = attendanceSchema.parse(raw);
  return ctx.db(async (tx) => {
    const s = await tx.classSession.findFirst({ where: { id: sessionId }, include: { batch: { include: { staff: true } } } });
    if (!s) throw notFound("Class");
    const allowed = can(ctx, "attendance.view_all") || (can(ctx, "attendance.mark") && canManageSession({ ...ctx, perms: new Set([...ctx.perms, "sessions.manage_own"]) }, s));
    if (!allowed) throw forbidden("You can only mark attendance for your own classes.");
    if (s.status === "CANCELLED" || s.status === "RESCHEDULED") throw conflict(`This class was ${s.status.toLowerCase()}.`);
    if (s.startsAt.getTime() > Date.now() + 15 * 60_000) throw conflict("Attendance opens 15 minutes before the class starts.");
    const enrolments = await tx.enrolment.findMany({ where: { batchId: s.batchId, studentId: { in: i.records.map((r) => r.studentId) }, status: { in: ["ACTIVE", "ON_HOLD", "COMPLETED"] } } });
    const byStudent = new Map(enrolments.map((e) => [e.studentId, e.id]));
    let count = 0;
    for (const r of i.records) {
      if (!byStudent.has(r.studentId)) continue;
      await tx.attendance.upsert({
        where: { sessionId_studentId: { sessionId, studentId: r.studentId } },
        update: { status: r.status, note: r.note ?? null, markedById: ctx.actor.userId, markedAt: new Date() },
        create: { organisationId: ctx.org.id, sessionId, studentId: r.studentId, enrolmentId: byStudent.get(r.studentId), status: r.status, note: r.note ?? null, markedById: ctx.actor.userId },
      });
      count++;
    }
    if (i.markCompleted && s.status === "SCHEDULED" && s.startsAt < new Date()) {
      await tx.classSession.update({ where: { id: sessionId }, data: { status: "COMPLETED", completedAt: new Date() } });
    }
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "attendance.mark", entityType: "class_session", entityId: sessionId, summary: `Marked attendance for ${count} student(s) in ${s.batch.name}` });
    return { count };
  });
}
