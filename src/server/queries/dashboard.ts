import type { Prisma } from "@prisma/client";
import type { OrgCtx } from "../context";
import { addDaysStr, dateOnly, localRangeToUtc, todayStr } from "../tz";

export interface DashFilters { serviceId?: string; batchId?: string; staffId?: string; from?: string; to?: string }

export async function orgDashboard(ctx: OrgCtx, f: DashFilters) {
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const monthStart = today.slice(0, 8) + "01";
  const from = f.from || monthStart;
  const to = f.to || today;
  const range = localRangeToUtc(from, to, tz);
  const todayR = localRangeToUtc(today, today, tz);
  const batchWhere: Prisma.BatchWhereInput = {
    deletedAt: null,
    ...(f.serviceId ? { serviceId: f.serviceId } : {}),
    ...(f.batchId ? { id: f.batchId } : {}),
    ...(f.staffId ? { staff: { some: { memberId: f.staffId } } } : {}),
    ...(ctx.assignedBatchIds ? { id: { in: f.batchId ? ctx.assignedBatchIds.filter((x) => x === f.batchId) : ctx.assignedBatchIds } } : {}),
  };
  const sessionWhere: Prisma.ClassSessionWhereInput = { batch: batchWhere, ...(f.staffId ? { instructorId: f.staffId } : {}) };
  const filtered = !!(f.serviceId || f.batchId || f.staffId);

  return ctx.db(async (tx) => {
    const [
      totalStudents, activeStudents, totalServices, activeBatches, totalStaff, todaysClasses, todaysDemos,
      collected, refunded, outstandingAgg, upcomingDue, todaySchedule, upcoming, recentDemos, recentPayments, overdue, cancelled, activity, months,
    ] = await Promise.all([
      tx.student.count({ where: { deletedAt: null, status: { notIn: ["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED"] }, ...(filtered ? { enrolments: { some: { batch: batchWhere } } } : {}) } }),
      tx.student.count({ where: { deletedAt: null, status: { in: ["ACTIVE", "ENROLLED"] }, ...(filtered ? { enrolments: { some: { batch: batchWhere, status: "ACTIVE" } } } : {}) } }),
      tx.service.count({ where: { deletedAt: null, status: "ACTIVE" } }),
      tx.batch.count({ where: { ...batchWhere, status: "ACTIVE" } }),
      tx.organisationMember.count({ where: { status: "ACTIVE" } }),
      tx.classSession.count({ where: { ...sessionWhere, startsAt: todayR, status: { in: ["SCHEDULED", "COMPLETED"] } } }),
      tx.demoBooking.count({ where: { slotStart: todayR, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED", "COMPLETED"] }, batch: batchWhere } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED", paidAt: range, enrolment: { batch: batchWhere } } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { type: "REFUND", status: "COMPLETED", paidAt: range, enrolment: { batch: batchWhere } } }),
      tx.feeInvoice.aggregate({ _sum: { total: true, amountPaid: true }, where: { voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] }, enrolment: { status: { in: ["ACTIVE", "ON_HOLD"] }, batch: batchWhere } } }),
      tx.feeInvoice.findMany({ where: { voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID"] }, dueDate: { gte: dateOnly(today), lte: dateOnly(addDaysStr(today, 7)) }, enrolment: { batch: batchWhere } }, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: { dueDate: "asc" }, take: 6 }),
      tx.classSession.findMany({ where: { ...sessionWhere, startsAt: todayR }, include: { batch: { include: { service: true } }, instructor: { include: { user: true } }, _count: { select: { attendance: true, demoBookings: true } } }, orderBy: { startsAt: "asc" } }),
      tx.classSession.findMany({ where: { ...sessionWhere, status: "SCHEDULED", startsAt: { gte: todayR.lt, lt: localRangeToUtc(today, addDaysStr(today, 7), tz).lt } }, include: { batch: true, instructor: { include: { user: true } } }, orderBy: { startsAt: "asc" }, take: 8 }),
      tx.demoBooking.findMany({ where: { batch: batchWhere, ...(ctx.assignedBatchIds && ctx.member ? { OR: [{ batchId: { in: ctx.assignedBatchIds } }, { assignedStaffId: ctx.member.id }] } : {}) }, include: { batch: true, service: true }, orderBy: { createdAt: "desc" }, take: 6 }),
      ctx.perms.has("fees.view") ? tx.payment.findMany({ where: { status: "COMPLETED", enrolment: { batch: batchWhere } }, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: { paidAt: "desc" }, take: 6 }) : Promise.resolve([]),
      ctx.perms.has("fees.view") ? tx.feeInvoice.findMany({ where: { voidedAt: null, status: "OVERDUE", enrolment: { status: { in: ["ACTIVE", "ON_HOLD"] }, batch: batchWhere } }, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: { dueDate: "asc" }, take: 6 }) : Promise.resolve([]),
      tx.classSession.findMany({ where: { ...sessionWhere, status: "CANCELLED", cancelledAt: { not: null } }, include: { batch: true }, orderBy: { cancelledAt: "desc" }, take: 5 }),
      ctx.perms.has("audit.view") || ctx.perms.has("staff.view") ? tx.auditLog.findMany({ where: { organisationId: ctx.org.id, actorUserId: { not: null } }, orderBy: { createdAt: "desc" }, take: 8 }) : Promise.resolve([]),
      ctx.perms.has("fees.view")
        ? tx.$queryRaw<{ m: string; amount: bigint }[]>`
            SELECT to_char(date_trunc('month', p."paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${tz}), 'YYYY-MM') AS m,
                   SUM(CASE WHEN p.type = 'PAYMENT' THEN p.amount ELSE -p.amount END)::bigint AS amount
            FROM payments p
            WHERE p.status = 'COMPLETED' AND p."paidAt" >= (now() AT TIME ZONE 'UTC') - interval '6 months'
            GROUP BY 1 ORDER BY 1`
        : Promise.resolve([]),
    ]);
    const outstanding = (outstandingAgg._sum.total ?? 0) - (outstandingAgg._sum.amountPaid ?? 0);
    return {
      range: { from, to },
      cards: {
        totalStudents, activeStudents, totalServices, activeBatches, totalStaff, todaysClasses, todaysDemos,
        collected: (collected._sum.amount ?? 0) - (refunded._sum.amount ?? 0), outstanding,
        upcomingDueCount: upcomingDue.length, upcomingDueAmount: upcomingDue.reduce((a, i) => a + i.total - i.amountPaid, 0),
      },
      todaySchedule, upcoming, recentDemos, recentPayments, overdue, cancelled, activity, upcomingDue,
      months: months.map((r) => ({ month: r.m, amount: Number(r.amount) })),
    };
  });
}

export async function staffDashboard(ctx: OrgCtx) {
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const todayR = localRangeToUtc(today, today, tz);
  const weekR = localRangeToUtc(today, addDaysStr(today, 6), tz);
  const ids = ctx.assignedBatchIds ?? [];
  const memberId = ctx.member?.id;
  return ctx.db(async (tx) => {
    const mine: Prisma.ClassSessionWhereInput = { OR: [{ batchId: { in: ids } }, ...(memberId ? [{ instructorId: memberId }] : [])] };
    const [batches, students, todays, week, pendingAttendance, demos, cancelled] = await Promise.all([
      tx.batch.findMany({ where: { id: { in: ids }, deletedAt: null }, include: { service: true, schedules: { where: { isActive: true } }, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" } }),
      tx.enrolment.count({ where: { batchId: { in: ids }, status: "ACTIVE" } }),
      tx.classSession.findMany({ where: { ...mine, startsAt: todayR }, include: { batch: true, _count: { select: { attendance: true, demoBookings: true } } }, orderBy: { startsAt: "asc" } }),
      tx.classSession.count({ where: { ...mine, startsAt: weekR, status: "SCHEDULED" } }),
      tx.classSession.findMany({ where: { ...mine, status: "SCHEDULED", endsAt: { lt: new Date() }, startsAt: { gt: new Date(Date.now() - 14 * 86_400_000) }, attendance: { none: {} } }, include: { batch: true }, orderBy: { startsAt: "desc" }, take: 6 }),
      tx.demoBooking.findMany({ where: { OR: [{ batchId: { in: ids } }, ...(memberId ? [{ assignedStaffId: memberId }] : [])], status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] }, slotStart: { gte: todayR.gte } }, include: { batch: true }, orderBy: { slotStart: "asc" }, take: 6 }),
      tx.classSession.findMany({ where: { ...mine, status: "CANCELLED", startsAt: { gte: todayR.gte } }, include: { batch: true }, orderBy: { startsAt: "asc" }, take: 5 }),
    ]);
    return { batches, students, todays, week, pendingAttendance, demos, cancelled };
  });
}
