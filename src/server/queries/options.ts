import type { OrgCtx } from "../context";
import { dayStr } from "../tz";

/** Dropdown options shared by many org pages. */
export async function orgOptions(ctx: OrgCtx) {
  return ctx.db(async (tx) => {
    const [services, members, feePlans, batches, roles] = await Promise.all([
      tx.service.findMany({ where: { deletedAt: null, status: { not: "ARCHIVED" } }, orderBy: { name: "asc" } }),
      tx.organisationMember.findMany({ where: { status: "ACTIVE" }, include: { user: true, role: true }, orderBy: { user: { name: "asc" } } }),
      tx.feePlan.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      tx.batch.findMany({ where: { deletedAt: null, status: { in: ["UPCOMING", "ACTIVE"] } }, include: { feePlan: true, service: true }, orderBy: { name: "asc" } }),
      tx.role.findMany({ orderBy: { name: "asc" } }),
    ]);
    return {
      services: services.map((s) => ({ value: s.id, label: s.name })),
      staff: members.map((m) => ({ value: m.id, label: `${m.user.name}${m.title ? ` — ${m.title}` : ""}` })),
      instructors: members.filter((m) => ["INSTRUCTOR", "ORG_ADMIN", "MANAGER"].includes(m.role.key) || m.role.key.startsWith("CUSTOM")).map((m) => ({ value: m.id, label: m.user.name })),
      feePlans: feePlans.map((p) => ({ value: p.id, label: p.name })),
      roles: roles.map((r) => ({ value: r.id, label: r.name })),
      batchOpts: batches.map((b) => ({
        value: b.id, label: `${b.name} (${b.service.name})`, fee: b.fee, startDate: dayStr(b.startDate),
        feePlan: b.feePlan ? { type: b.feePlan.type, instalmentCount: b.feePlan.instalmentCount, registrationFee: b.feePlan.registrationFee } : null,
      })),
    };
  });
}
