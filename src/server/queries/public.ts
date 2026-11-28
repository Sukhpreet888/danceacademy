import { asPlatform, withScope } from "../db";
import { demoSlotsTx } from "../services/demos";

/** Public, non-sensitive organisation profile. */
export async function getPublicOrg(slug: string) {
  const org = await asPlatform((tx) => tx.organisation.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null }, include: { settings: true } }));
  if (!org || !org.settings?.publicProfileEnabled) return null;
  const services = await withScope({ orgId: org.id }, (tx) =>
    tx.service.findMany({
      where: { status: "ACTIVE", deletedAt: null },
      orderBy: { name: "asc" },
      include: {
        batches: {
          where: { deletedAt: null, status: { in: ["UPCOMING", "ACTIVE"] } },
          orderBy: { startDate: "asc" },
          include: {
            schedules: { where: { isActive: true } },
            staff: { where: { isPrimary: true }, include: { member: { include: { user: { select: { name: true } } } } } },
            _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } },
          },
        },
      },
    }),
  );
  const o = org;
  return {
    org: { id: o.id, name: o.name, slug: o.slug, tagline: o.tagline, description: o.description, logoUrl: o.logoUrl, coverUrl: o.coverUrl, email: o.email, phone: o.phone, website: o.website, address: [o.addressLine1, o.addressLine2, o.city, o.state, o.postalCode].filter(Boolean).join(", "), city: o.city, timezone: o.timezone, offersOnline: o.offersOnline, offersOffline: o.offersOffline, demoEnabled: o.settings!.demoBookingEnabled },
    services: services.map((s) => ({
      id: s.id, name: s.name, description: s.description, category: s.category, imageUrl: s.imageUrl, priceFrom: s.priceFrom, pricingNote: s.pricingNote, durationValue: s.durationValue, durationUnit: s.durationUnit, demoAvailable: s.demoAvailable,
      batches: s.batches.map((b) => ({
        id: b.id, name: b.name, startDate: b.startDate, endDate: b.endDate, fee: b.fee, deliveryMode: b.deliveryMode, location: b.deliveryMode === "ONLINE" ? null : b.location, status: b.status,
        demoAvailable: b.demoAvailable && s.demoAvailable, seatsLeft: Math.max(0, b.capacity - b._count.enrolments), capacity: b.capacity,
        instructor: b.staff[0]?.member.user.name ?? null,
        schedules: b.schedules.map((x) => ({ daysOfWeek: x.daysOfWeek, startTime: x.startTime, endTime: x.endTime })),
      })),
    })),
  };
}

export async function getPublicSlots(slug: string, batchId: string) {
  const org = await asPlatform((tx) => tx.organisation.findFirst({ where: { slug, status: "ACTIVE", deletedAt: null }, select: { id: true, timezone: true } }));
  if (!org) return [];
  return withScope({ orgId: org.id }, (tx) => demoSlotsTx(tx, org, batchId));
}
