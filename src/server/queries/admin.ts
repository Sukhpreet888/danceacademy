import { asPlatform } from "../db";

export async function platformStats() {
  return asPlatform(async (tx) => {
    const [orgs, byStatus, students, staff, services, batches, revenue, refunds, monthRev, demos, overdue, recentOrgs, topOrgs, monthly] = await Promise.all([
      tx.organisation.count({ where: { deletedAt: null } }),
      tx.organisation.groupBy({ by: ["status"], where: { deletedAt: null }, _count: true }),
      tx.student.count({ where: { deletedAt: null, status: { notIn: ["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED"] } } }),
      tx.organisationMember.count({ where: { status: "ACTIVE" } }),
      tx.service.count({ where: { deletedAt: null, status: "ACTIVE" } }),
      tx.batch.count({ where: { deletedAt: null, status: { in: ["ACTIVE", "UPCOMING"] } } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED" } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { type: "REFUND", status: "COMPLETED" } }),
      tx.payment.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED", paidAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
      tx.demoBooking.groupBy({ by: ["status"], _count: true }),
      tx.feeInvoice.aggregate({ _sum: { total: true, amountPaid: true }, where: { status: "OVERDUE", voidedAt: null } }),
      tx.organisation.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 6, include: { plan: true } }),
      tx.$queryRaw<{ name: string; slug: string; id: string; students: bigint; revenue: bigint }[]>`
        SELECT o.id, o.name, o.slug,
          (SELECT count(*) FROM students s WHERE s."organisationId" = o.id AND s."deletedAt" IS NULL AND s.status IN ('ACTIVE','ENROLLED')) students,
          (SELECT coalesce(sum(CASE WHEN p.type='PAYMENT' THEN p.amount ELSE -p.amount END),0) FROM payments p WHERE p."organisationId" = o.id AND p.status='COMPLETED')::bigint revenue
        FROM organisations o WHERE o."deletedAt" IS NULL AND o.status = 'ACTIVE' ORDER BY revenue DESC LIMIT 8`,
      tx.$queryRaw<{ m: string; amount: bigint }[]>`
        SELECT to_char(date_trunc('month', "paidAt"), 'YYYY-MM') m, sum(CASE WHEN type='PAYMENT' THEN amount ELSE -amount END)::bigint amount
        FROM payments WHERE status='COMPLETED' AND "paidAt" >= (now() AT TIME ZONE 'UTC') - interval '6 months' GROUP BY 1 ORDER BY 1`,
    ]);
    return {
      orgs, byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])), students, staff, services, batches,
      revenue: (revenue._sum.amount ?? 0) - (refunds._sum.amount ?? 0), monthRev: monthRev._sum.amount ?? 0,
      demos: Object.fromEntries(demos.map((d) => [d.status, d._count])), overdue: (overdue._sum.total ?? 0) - (overdue._sum.amountPaid ?? 0),
      recentOrgs, topOrgs: topOrgs.map((o) => ({ ...o, students: Number(o.students), revenue: Number(o.revenue) })), monthly: monthly.map((m) => ({ month: m.m, amount: Number(m.amount) })),
    };
  });
}
