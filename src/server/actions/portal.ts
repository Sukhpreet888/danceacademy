"use server";
import { run } from "../web/action";
import { getPortal } from "../web/session";
import { portalProfileSchema, setPreference } from "../services/students";
import { audit } from "../audit";
import type { NotificationCategory, NotificationChannel } from "@prisma/client";

export async function updatePortalProfileAction(input: Record<string, unknown>) {
  return run(async () => {
    const p = await getPortal();
    const i = portalProfileSchema.parse(input);
    await p.db(async (tx) => {
      await tx.student.update({ where: { id: p.student.id }, data: { phone: i.phone || null, addressLine: i.addressLine || null, city: i.city || null, state: i.state || null, postalCode: i.postalCode || null, photoUrl: i.photoUrl || null } });
      await audit(tx, p.auth.actor, { orgId: p.org.id, action: "student.self_update", entityType: "student", entityId: p.student.id, summary: `${p.student.fullName} updated their profile` });
    });
  }, "Profile updated");
}

export async function setPreferenceAction(channel: NotificationChannel, category: NotificationCategory, optedIn: boolean) {
  return run(async () => {
    const p = await getPortal();
    await p.db(async (tx) => {
      await setPreference(tx, p.org.id, p.student.id, channel, category, optedIn);
      await audit(tx, p.auth.actor, { orgId: p.org.id, action: "student.preference", entityType: "student", entityId: p.student.id, summary: `${optedIn ? "Opted in to" : "Opted out of"} ${category.toLowerCase()} via ${channel}` });
    });
  }, "Preferences saved");
}

export async function markPortalReadAction() {
  return run(async () => {
    const p = await getPortal();
    await p.db((tx) => tx.notification.updateMany({ where: { studentId: p.student.id, channel: "IN_APP", readAt: null }, data: { readAt: new Date() } }));
  });
}
