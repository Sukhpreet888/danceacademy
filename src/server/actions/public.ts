"use server";
import { run } from "../web/action";
import { getRequestMeta } from "../web/session";
import { createPublicDemoBooking } from "../services/demos";
import { getPublicSlots } from "../queries/public";
import { rateLimit } from "../rate-limit";
import { fmtDate } from "@/lib/utils";

export async function publicSlotsAction(slug: string, batchId: string) {
  return run(async () => {
    const meta = await getRequestMeta();
    await rateLimit(`slots:${meta.ip}`, 120, 600);
    const slots = await getPublicSlots(slug, batchId);
    return slots.map((s) => ({ sessionId: s.sessionId, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString(), seatsLeft: s.seatsLeft }));
  });
}

export async function publicBookAction(slug: string, input: Record<string, unknown>) {
  return run(async () => {
    const meta = await getRequestMeta();
    const { booking, org } = await createPublicDemoBooking(slug, input, meta);
    // Only echo back non-sensitive confirmation details.
    return { reference: booking.reference, when: fmtDate(booking.slotStart, org.timezone, "EEEE, d MMMM yyyy 'at' h:mm a") };
  });
}
