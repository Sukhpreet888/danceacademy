import { asPlatform, withScope } from "../db";
import { batchAudience, notify } from "../notify/enqueue";
import { addDaysStr, dateOnly, dayStr, diffDays, localTimeStr, todayStr } from "../tz";
import { fmtDate, fmtDay, fmtTime, formatMoney } from "@/lib/utils";

function whenLabel(minutes: number) {
  if (minutes >= 1440 && minutes % 1440 === 0) return minutes === 1440 ? "tomorrow" : `in ${minutes / 1440} days`;
  if (minutes >= 60) return `in ${Math.round(minutes / 60)} hour${minutes >= 120 ? "s" : ""}`;
  return `in ${minutes} minutes`;
}

async function activeOrgs() {
  return asPlatform((tx) => tx.organisation.findMany({ where: { status: "ACTIVE", deletedAt: null }, include: { settings: true } }));
}

/**
 * Class reminders. For each configured offset (e.g. 1440, 120, 30 minutes) a reminder is due once
 * `startsAt - offset <= now`, and stays due until the next smaller offset takes over — so after downtime
 * students get one relevant reminder, not a burst. Only SCHEDULED sessions qualify (never cancelled ones),
 * and dedupe keys make the job idempotent.
 */
export async function runClassReminders(now = new Date()) {
  let queued = 0;
  for (const org of await activeOrgs()) {
    const offsets = [...(org.settings?.classReminderOffsets ?? [])].sort((a, b) => b - a);
    if (!offsets.length) continue;
    await withScope({ orgId: org.id }, async (tx) => {
      for (let k = 0; k < offsets.length; k++) {
        const o = offsets[k]!;
        const next = offsets[k + 1] ?? 0;
        const sessions = await tx.classSession.findMany({
          where: {
            status: "SCHEDULED",
            startsAt: { gt: new Date(now.getTime() + next * 60_000), lte: new Date(now.getTime() + o * 60_000) },
            batch: { status: { in: ["ACTIVE", "UPCOMING"] }, deletedAt: null },
          },
          include: { batch: true },
        });
        for (const s of sessions) {
          const recipients = await batchAudience(tx, s.batchId, { guardians: org.settings?.notifyGuardians ?? true });
          if (!recipients.length) continue;
          const where = s.meetingUrl ? `Join: ${s.meetingUrl}` : s.location ? `Venue: ${s.location}` : "";
          queued += await notify(tx, {
            orgId: org.id, templateKey: "class.reminder", dedupeKey: `class-reminder:${s.id}:${o}`,
            vars: { batch: s.batch.name, date: fmtDate(s.startsAt, org.timezone, "EEE, d MMM"), time: fmtTime(s.startsAt, org.timezone), when: whenLabel(o), where, org: org.name },
            recipients, related: { type: "class_session", id: s.id },
          });
        }
      }
    });
  }
  return queued;
}

/**
 * Fee reminders (upcoming, due today, overdue every N days). Partial payments mention the remaining balance.
 * Runs at most once per local day per invoice/kind (dedupe), and only after 9:00 local time.
 */
export async function runFeeReminders(now = new Date(), opts: { ignoreHour?: boolean } = {}) {
  let queued = 0;
  for (const org of await activeOrgs()) {
    const s = org.settings;
    if (!s) continue;
    const today = todayStr(org.timezone, now);
    if (!opts.ignoreHour && localTimeStr(now, org.timezone) < "09:00") continue;
    await withScope({ orgId: org.id }, async (tx) => {
      const horizon = addDaysStr(today, Math.max(0, ...s.feeReminderDaysBefore));
      const invoices = await tx.feeInvoice.findMany({
        where: { voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lte: dateOnly(horizon) }, enrolment: { status: { in: ["ACTIVE", "ON_HOLD"] } } },
        include: { enrolment: { include: { batch: true } }, student: { include: { guardians: true } } },
      });
      for (const inv of invoices) {
        const outstanding = inv.total - inv.amountPaid;
        if (outstanding <= 0 || inv.student.deletedAt) continue;
        const due = dayStr(inv.dueDate);
        const daysUntil = diffDays(due, today);
        let key: string | null = null, tpl = "";
        if (daysUntil > 0 && s.feeReminderDaysBefore.includes(daysUntil)) { key = `fee-upcoming:${inv.id}:${daysUntil}`; tpl = "fee.reminder.upcoming"; }
        else if (daysUntil === 0 && s.feeDueTodayReminder) { key = `fee-due:${inv.id}`; tpl = "fee.reminder.due_today"; }
        else if (daysUntil < 0 && s.overdueReminderIntervalDays > 0 && (-daysUntil) % s.overdueReminderIntervalDays === 0) { key = `fee-overdue:${inv.id}:${today}`; tpl = "fee.reminder.overdue"; }
        if (!key) continue;
        const label = inv.enrolment.planType === "MONTHLY" ? "monthly fee" : inv.enrolment.planType === "QUARTERLY" ? "quarterly fee" : inv.enrolment.planType === "ONE_TIME" ? "course fee" : `instalment ${inv.instalmentNo}`;
        const partial = inv.amountPaid > 0 ? `You have paid ${formatMoney(inv.amountPaid)} of ${formatMoney(inv.total)}; ${formatMoney(outstanding)} remains. ` : "";
        const st = inv.student;
        const recipients = [
          { type: "STUDENT" as const, key: st.id, name: st.fullName, email: st.email, phone: st.phone, userId: st.userId, studentId: st.id },
          ...(s.notifyGuardians ? st.guardians.filter((g) => g.receivesNotifications).map((g) => ({ type: "GUARDIAN" as const, key: g.id, name: g.name, email: g.email, phone: g.phone, studentId: st.id })) : []),
        ];
        queued += await notify(tx, {
          orgId: org.id, templateKey: tpl, dedupeKey: key,
          vars: { amount: formatMoney(outstanding), label, batch: inv.enrolment.batch.name, dueDate: fmtDay(inv.dueDate, "d MMMM"), partial, org: org.name },
          recipients, related: { type: "fee_invoice", id: inv.id },
        });
      }
    });
  }
  return queued;
}

export { runClassReminders as classReminders };
