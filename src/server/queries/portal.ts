import { getPortal } from "../web/session";
import { summarise } from "../services/fees";
import { todayStr } from "../tz";

export async function portalData() {
  const p = await getPortal();
  const tz = p.org.timezone;
  const data = await p.db(async (tx) => {
    const enrolments = await tx.enrolment.findMany({
      where: { studentId: p.student.id, status: { not: "CANCELLED" } },
      include: {
        batch: { include: { service: true, schedules: { where: { isActive: true } }, staff: { where: { isPrimary: true }, include: { member: { include: { user: { select: { name: true } } } } } } } },
        invoices: { include: { items: true }, orderBy: { dueDate: "asc" } }, payments: { orderBy: { paidAt: "desc" } },
      },
      orderBy: { enrolledOn: "desc" },
    });
    return enrolments;
  });
  const today = todayStr(tz);
  return { ...p, tz, enrolments: data.map((e) => ({ ...e, summary: summarise(e, e.invoices, e.payments, today) })) };
}
