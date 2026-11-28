import type { OrgCtx } from "../context";
import { addDaysStr, localRangeToUtc, todayStr } from "../tz";

export type Col = { key: string; label: string; type?: "money" | "pct" | "number" | "text" };
export interface Report { key: string; title: string; description: string; columns: Col[]; rows: Record<string, string | number | null>[]; chart?: { x: string; y: string; format?: "money" | "number" | "pct" } }

export const REPORTS: { key: string; title: string; group: string; fees?: boolean }[] = [
  { key: "enrolments", title: "Student enrolment trends", group: "Students" },
  { key: "occupancy", title: "Batch capacity & occupancy", group: "Students" },
  { key: "services", title: "Service-wise student count", group: "Students" },
  { key: "attendance", title: "Student attendance by batch", group: "Students" },
  { key: "low-attendance", title: "Students with low attendance", group: "Students" },
  { key: "staff-classes", title: "Staff-wise classes", group: "Classes" },
  { key: "cancelled", title: "Cancelled classes", group: "Classes" },
  { key: "rescheduled", title: "Rescheduled classes", group: "Classes" },
  { key: "demos", title: "Demo conversion & attendance", group: "Demos" },
  { key: "collections", title: "Monthly fee collections", group: "Finance", fees: true },
  { key: "by-service", title: "Collection by service", group: "Finance", fees: true },
  { key: "by-batch", title: "Collection by batch", group: "Finance", fees: true },
  { key: "by-staff", title: "Collection by staff (recorded by)", group: "Finance", fees: true },
  { key: "ageing", title: "Outstanding fee ageing", group: "Finance", fees: true },
  { key: "outstanding", title: "Outstanding & overdue fees", group: "Finance", fees: true },
  { key: "payments", title: "Student-wise payment history", group: "Finance", fees: true },
  { key: "students", title: "Student directory", group: "Students" },
];

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

export async function runReport(ctx: OrgCtx, key: string, opts: { from?: string; to?: string } = {}): Promise<Report> {
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const from = opts.from || addDaysStr(today, -365);
  const to = opts.to || today;
  const r = localRangeToUtc(from, to, tz);
  const meta = REPORTS.find((x) => x.key === key);
  if (!meta) throw new Error("Unknown report");
  if (meta.fees && !ctx.perms.has("fees.view")) throw new Error("Not permitted");
  const base = { key, title: meta.title };
  return ctx.db(async (tx) => {
    switch (key) {
      case "enrolments": {
        const rows = await tx.$queryRaw<{ m: string; enrolments: bigint; dropped: bigint }[]>`
          SELECT to_char(date_trunc('month', "enrolledOn"), 'YYYY-MM') m, count(*) enrolments, count(*) FILTER (WHERE status = 'DROPPED') dropped
          FROM enrolments WHERE "enrolledOn" BETWEEN ${new Date(from)} AND ${new Date(to)} GROUP BY 1 ORDER BY 1`;
        return { ...base, description: "New enrolments per month", columns: [{ key: "month", label: "Month" }, { key: "enrolments", label: "New enrolments", type: "number" }, { key: "dropped", label: "Since dropped", type: "number" }], rows: rows.map((x) => ({ month: x.m, enrolments: n(x.enrolments), dropped: n(x.dropped) })), chart: { x: "month", y: "enrolments" } };
      }
      case "occupancy": {
        const bs = await tx.batch.findMany({ where: { deletedAt: null, status: { in: ["ACTIVE", "UPCOMING"] } }, include: { service: true, _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } }, orderBy: { name: "asc" } });
        return { ...base, description: "Seats filled in active and upcoming batches", columns: [{ key: "batch", label: "Batch" }, { key: "service", label: "Service" }, { key: "status", label: "Status" }, { key: "capacity", label: "Capacity", type: "number" }, { key: "enrolled", label: "Enrolled", type: "number" }, { key: "available", label: "Available", type: "number" }, { key: "occupancy", label: "Occupancy", type: "pct" }],
          rows: bs.map((b) => ({ batch: b.name, service: b.service.name, status: b.status, capacity: b.capacity, enrolled: b._count.enrolments, available: b.capacity - b._count.enrolments, occupancy: Math.round((b._count.enrolments / b.capacity) * 100) })), chart: { x: "batch", y: "occupancy", format: "pct" } };
      }
      case "services": {
        const rows = await tx.$queryRaw<{ name: string; batches: bigint; active: bigint; total: bigint }[]>`
          SELECT s.name, count(DISTINCT b.id) batches, count(DISTINCT e."studentId") FILTER (WHERE e.status = 'ACTIVE') active, count(DISTINCT e."studentId") total
          FROM services s LEFT JOIN batches b ON b."serviceId" = s.id AND b."deletedAt" IS NULL LEFT JOIN enrolments e ON e."batchId" = b.id
          WHERE s."deletedAt" IS NULL GROUP BY s.name ORDER BY active DESC`;
        return { ...base, description: "Students per service", columns: [{ key: "service", label: "Service" }, { key: "batches", label: "Batches", type: "number" }, { key: "active", label: "Active students", type: "number" }, { key: "total", label: "All-time students", type: "number" }], rows: rows.map((x) => ({ service: x.name, batches: n(x.batches), active: n(x.active), total: n(x.total) })), chart: { x: "service", y: "active" } };
      }
      case "attendance": {
        const rows = await tx.$queryRaw<{ name: string; classes: bigint; marked: bigint; present: bigint }[]>`
          SELECT b.name, count(DISTINCT cs.id) classes, count(a.id) marked, count(a.id) FILTER (WHERE a.status IN ('PRESENT','LATE')) present
          FROM batches b JOIN class_sessions cs ON cs."batchId" = b.id AND cs.status = 'COMPLETED' AND cs."startsAt" >= ${r.gte} AND cs."startsAt" < ${r.lt}
          LEFT JOIN attendance a ON a."sessionId" = cs.id GROUP BY b.name ORDER BY b.name`;
        return { ...base, description: "Attendance rate in completed classes", columns: [{ key: "batch", label: "Batch" }, { key: "classes", label: "Classes held", type: "number" }, { key: "marked", label: "Records", type: "number" }, { key: "rate", label: "Attendance rate", type: "pct" }], rows: rows.map((x) => ({ batch: x.name, classes: n(x.classes), marked: n(x.marked), rate: n(x.marked) ? Math.round((n(x.present) / n(x.marked)) * 100) : 0 })), chart: { x: "batch", y: "rate", format: "pct" } };
      }
      case "low-attendance": {
        const rows = await tx.$queryRaw<{ name: string; code: string; batch: string; marked: bigint; present: bigint }[]>`
          SELECT s."fullName" name, s."studentCode" code, b.name batch, count(a.id) marked, count(a.id) FILTER (WHERE a.status IN ('PRESENT','LATE')) present
          FROM attendance a JOIN students s ON s.id = a."studentId" JOIN class_sessions cs ON cs.id = a."sessionId" JOIN batches b ON b.id = cs."batchId"
          WHERE cs."startsAt" >= ${r.gte} AND cs."startsAt" < ${r.lt} GROUP BY 1,2,3 HAVING count(a.id) >= 3 ORDER BY (count(a.id) FILTER (WHERE a.status IN ('PRESENT','LATE')))::float / count(a.id) ASC LIMIT 100`;
        return { ...base, description: "Students below 85% attendance (min. 3 classes)", columns: [{ key: "student", label: "Student" }, { key: "code", label: "ID" }, { key: "batch", label: "Batch" }, { key: "classes", label: "Classes", type: "number" }, { key: "rate", label: "Attendance", type: "pct" }],
          rows: rows.map((x) => ({ student: x.name, code: x.code, batch: x.batch, classes: n(x.marked), rate: Math.round((n(x.present) / n(x.marked)) * 100) })).filter((x) => x.rate < 85) };
      }
      case "staff-classes": {
        const rows = await tx.$queryRaw<{ name: string; scheduled: bigint; completed: bigint; cancelled: bigint; rescheduled: bigint; hours: number }[]>`
          SELECT u.name, count(*) FILTER (WHERE cs.status = 'SCHEDULED') scheduled, count(*) FILTER (WHERE cs.status = 'COMPLETED') completed,
                 count(*) FILTER (WHERE cs.status = 'CANCELLED') cancelled, count(*) FILTER (WHERE cs.status = 'RESCHEDULED') rescheduled,
                 coalesce(round(sum(EXTRACT(EPOCH FROM cs."endsAt" - cs."startsAt")/3600) FILTER (WHERE cs.status = 'COMPLETED')::numeric, 1), 0)::float hours
          FROM class_sessions cs JOIN organisation_members m ON m.id = cs."instructorId" JOIN users u ON u.id = m."userId"
          WHERE cs."startsAt" >= ${r.gte} AND cs."startsAt" < ${r.lt} GROUP BY u.name ORDER BY completed DESC`;
        return { ...base, description: "Classes per instructor in the period", columns: [{ key: "staff", label: "Instructor" }, { key: "completed", label: "Completed", type: "number" }, { key: "scheduled", label: "Upcoming", type: "number" }, { key: "cancelled", label: "Cancelled", type: "number" }, { key: "rescheduled", label: "Rescheduled", type: "number" }, { key: "hours", label: "Hours taught", type: "number" }], rows: rows.map((x) => ({ staff: x.name, completed: n(x.completed), scheduled: n(x.scheduled), cancelled: n(x.cancelled), rescheduled: n(x.rescheduled), hours: x.hours })), chart: { x: "staff", y: "completed" } };
      }
      case "cancelled":
      case "rescheduled": {
        const status = key === "cancelled" ? "CANCELLED" : "RESCHEDULED";
        const ss = await tx.classSession.findMany({ where: { status, startsAt: r }, include: { batch: true, instructor: { include: { user: true } }, rescheduledTo: true }, orderBy: { startsAt: "desc" }, take: 500 });
        const fmt = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(d);
        return key === "cancelled"
          ? { ...base, description: "Individual classes cancelled (schedules unaffected)", columns: [{ key: "when", label: "Class time" }, { key: "batch", label: "Batch" }, { key: "instructor", label: "Instructor" }, { key: "reason", label: "Reason" }, { key: "cancelledAt", label: "Cancelled at" }, { key: "replacement", label: "Replacement" }], rows: ss.map((s) => ({ when: fmt(s.startsAt), batch: s.batch.name, instructor: s.instructor?.user.name ?? "—", reason: s.cancellationReason ?? "", cancelledAt: s.cancelledAt ? fmt(s.cancelledAt) : "", replacement: s.rescheduledTo ? fmt(s.rescheduledTo.startsAt) : s.replacementPlanned ? "Planned" : "No" })) }
          : { ...base, description: "Original and new time for each rescheduled class", columns: [{ key: "original", label: "Original time" }, { key: "moved", label: "New time" }, { key: "batch", label: "Batch" }, { key: "instructor", label: "Instructor" }, { key: "reason", label: "Reason" }], rows: ss.map((s) => ({ original: fmt(s.startsAt), moved: s.rescheduledTo ? fmt(s.rescheduledTo.startsAt) : "", batch: s.batch.name, instructor: s.instructor?.user.name ?? "—", reason: s.rescheduleReason ?? "" })) };
      }
      case "demos": {
        const rows = await tx.$queryRaw<{ name: string; total: bigint; attended: bigint; noshow: bigint; converted: bigint }[]>`
          SELECT s.name, count(*) total, count(*) FILTER (WHERE d.status = 'COMPLETED') attended, count(*) FILTER (WHERE d.status = 'NO_SHOW') noshow, count(*) FILTER (WHERE d."convertedEnrolmentId" IS NOT NULL) converted
          FROM demo_bookings d JOIN services s ON s.id = d."serviceId" WHERE d."createdAt" >= ${r.gte} AND d."createdAt" < ${r.lt} GROUP BY s.name ORDER BY total DESC`;
        return { ...base, description: "Demo attendance and conversion per service", columns: [{ key: "service", label: "Service" }, { key: "total", label: "Bookings", type: "number" }, { key: "attended", label: "Attended", type: "number" }, { key: "noshow", label: "No-show", type: "number" }, { key: "attendanceRate", label: "Attendance rate", type: "pct" }, { key: "converted", label: "Enrolled", type: "number" }, { key: "conversion", label: "Conversion rate", type: "pct" }],
          rows: rows.map((x) => ({ service: x.name, total: n(x.total), attended: n(x.attended), noshow: n(x.noshow), attendanceRate: n(x.attended) + n(x.noshow) ? Math.round((n(x.attended) / (n(x.attended) + n(x.noshow))) * 100) : 0, converted: n(x.converted), conversion: n(x.total) ? Math.round((n(x.converted) / n(x.total)) * 100) : 0 })), chart: { x: "service", y: "conversion", format: "pct" } };
      }
      case "collections": {
        const rows = await tx.$queryRaw<{ m: string; gross: bigint; refunds: bigint; count: bigint }[]>`
          SELECT to_char(date_trunc('month', "paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${tz}), 'YYYY-MM') m,
            coalesce(sum(amount) FILTER (WHERE type='PAYMENT'),0)::bigint gross, coalesce(sum(amount) FILTER (WHERE type='REFUND'),0)::bigint refunds, count(*) FILTER (WHERE type='PAYMENT') count
          FROM payments WHERE status = 'COMPLETED' AND "paidAt" >= ${r.gte} AND "paidAt" < ${r.lt} GROUP BY 1 ORDER BY 1`;
        return { ...base, description: "Monthly revenue (net of refunds)", columns: [{ key: "month", label: "Month" }, { key: "payments", label: "Payments", type: "number" }, { key: "gross", label: "Collected", type: "money" }, { key: "refunds", label: "Refunds", type: "money" }, { key: "net", label: "Net revenue", type: "money" }],
          rows: rows.map((x) => ({ month: x.m, payments: n(x.count), gross: n(x.gross), refunds: n(x.refunds), net: n(x.gross) - n(x.refunds) })), chart: { x: "month", y: "net", format: "money" } };
      }
      case "by-service":
      case "by-batch":
      case "by-staff": {
        const rows = key === "by-service"
          ? await tx.$queryRaw<{ label: string; net: bigint; count: bigint }[]>`SELECT s.name label, sum(CASE WHEN p.type='PAYMENT' THEN p.amount ELSE -p.amount END)::bigint net, count(*) FILTER (WHERE p.type='PAYMENT') count FROM payments p JOIN enrolments e ON e.id = p."enrolmentId" JOIN batches b ON b.id = e."batchId" JOIN services s ON s.id = b."serviceId" WHERE p.status='COMPLETED' AND p."paidAt" >= ${r.gte} AND p."paidAt" < ${r.lt} GROUP BY 1 ORDER BY 2 DESC`
          : key === "by-batch"
            ? await tx.$queryRaw<{ label: string; net: bigint; count: bigint }[]>`SELECT b.name label, sum(CASE WHEN p.type='PAYMENT' THEN p.amount ELSE -p.amount END)::bigint net, count(*) FILTER (WHERE p.type='PAYMENT') count FROM payments p JOIN enrolments e ON e.id = p."enrolmentId" JOIN batches b ON b.id = e."batchId" WHERE p.status='COMPLETED' AND p."paidAt" >= ${r.gte} AND p."paidAt" < ${r.lt} GROUP BY 1 ORDER BY 2 DESC`
            : await tx.$queryRaw<{ label: string; net: bigint; count: bigint }[]>`SELECT coalesce(p."recordedByName", 'System') label, sum(CASE WHEN p.type='PAYMENT' THEN p.amount ELSE -p.amount END)::bigint net, count(*) FILTER (WHERE p.type='PAYMENT') count FROM payments p WHERE p.status='COMPLETED' AND p."paidAt" >= ${r.gte} AND p."paidAt" < ${r.lt} GROUP BY 1 ORDER BY 2 DESC`;
        const label = key === "by-service" ? "Service" : key === "by-batch" ? "Batch" : "Recorded by";
        return { ...base, description: "Net collections in the period", columns: [{ key: "label", label }, { key: "count", label: "Payments", type: "number" }, { key: "net", label: "Net collected", type: "money" }], rows: rows.map((x) => ({ label: x.label, count: n(x.count), net: n(x.net) })), chart: { x: "label", y: "net", format: "money" } };
      }
      case "ageing": {
        const rows = await tx.$queryRaw<{ bucket: string; ord: number; count: bigint; amount: bigint }[]>`
          SELECT bucket, ord, count(*) count, sum(total - "amountPaid")::bigint amount FROM (
            SELECT total, "amountPaid", CASE WHEN "dueDate" >= ${new Date(today)}::date THEN 'Not yet due' WHEN ${new Date(today)}::date - "dueDate" <= 30 THEN '1–30 days' WHEN ${new Date(today)}::date - "dueDate" <= 60 THEN '31–60 days' WHEN ${new Date(today)}::date - "dueDate" <= 90 THEN '61–90 days' ELSE '90+ days' END bucket,
                   CASE WHEN "dueDate" >= ${new Date(today)}::date THEN 0 WHEN ${new Date(today)}::date - "dueDate" <= 30 THEN 1 WHEN ${new Date(today)}::date - "dueDate" <= 60 THEN 2 WHEN ${new Date(today)}::date - "dueDate" <= 90 THEN 3 ELSE 4 END ord
            FROM fee_invoices WHERE "voidedAt" IS NULL AND status IN ('PENDING','PARTIALLY_PAID','OVERDUE') AND total > "amountPaid") t
          GROUP BY bucket, ord ORDER BY ord`;
        return { ...base, description: "Unpaid balances by days past due", columns: [{ key: "bucket", label: "Age" }, { key: "count", label: "Invoices", type: "number" }, { key: "amount", label: "Outstanding", type: "money" }], rows: rows.map((x) => ({ bucket: x.bucket, count: n(x.count), amount: n(x.amount) })), chart: { x: "bucket", y: "amount", format: "money" } };
      }
      case "outstanding": {
        const inv = await tx.feeInvoice.findMany({ where: { voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] } }, include: { student: { include: { guardians: { take: 1 } } }, enrolment: { include: { batch: true } } }, orderBy: { dueDate: "asc" } });
        return { ...base, description: "Every unpaid invoice", columns: [{ key: "invoice", label: "Invoice" }, { key: "student", label: "Student" }, { key: "phone", label: "Phone" }, { key: "batch", label: "Batch" }, { key: "due", label: "Due date" }, { key: "total", label: "Total", type: "money" }, { key: "paid", label: "Paid", type: "money" }, { key: "balance", label: "Balance", type: "money" }, { key: "status", label: "Status" }],
          rows: inv.map((i) => ({ invoice: i.number, student: i.student.fullName, phone: i.student.phone ?? i.student.guardians[0]?.phone ?? "", batch: i.enrolment.batch.name, due: i.dueDate.toISOString().slice(0, 10), total: i.total, paid: i.amountPaid, balance: i.total - i.amountPaid, status: i.status })) };
      }
      case "payments": {
        const ps = await tx.payment.findMany({ where: { paidAt: r }, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: [{ student: { fullName: "asc" } }, { paidAt: "asc" }] });
        return { ...base, description: "All ledger entries per student", columns: [{ key: "student", label: "Student" }, { key: "code", label: "ID" }, { key: "batch", label: "Batch" }, { key: "date", label: "Date" }, { key: "receipt", label: "Receipt" }, { key: "type", label: "Type" }, { key: "method", label: "Method" }, { key: "reference", label: "Reference" }, { key: "amount", label: "Amount", type: "money" }, { key: "status", label: "Status" }, { key: "by", label: "Recorded by" }],
          rows: ps.map((p) => ({ student: p.student.fullName, code: p.student.studentCode, batch: p.enrolment.batch.name, date: new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(p.paidAt), receipt: p.receiptNumber, type: p.type, method: p.method, reference: p.reference ?? "", amount: p.type === "REFUND" ? -p.amount : p.amount, status: p.status, by: p.recordedByName ?? "" })) };
      }
      case "students": {
        const ss = await tx.student.findMany({ where: { deletedAt: null }, include: { guardians: { take: 1 }, enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, include: { batch: true } } }, orderBy: { fullName: "asc" } });
        return { ...base, description: "All students with contacts and active batches", columns: [{ key: "code", label: "ID" }, { key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "guardian", label: "Guardian" }, { key: "guardianPhone", label: "Guardian phone" }, { key: "batches", label: "Batches" }, { key: "status", label: "Status" }],
          rows: ss.map((s) => ({ code: s.studentCode, name: s.fullName, phone: s.phone ?? "", email: s.email ?? "", guardian: s.guardians[0]?.name ?? "", guardianPhone: s.guardians[0]?.phone ?? "", batches: s.enrolments.map((e) => e.batch.name).join("; "), status: s.status })) };
      }
    }
    throw new Error("Unknown report");
  });
}
