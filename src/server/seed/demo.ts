/* Demo data for the teacher marketplace, created through the real service layer (and therefore RLS).
 * Used by prisma/seed.ts (local) and /api/admin/bootstrap (hosted, first run only). */
import { asPlatform, prisma } from "../db";
import { hashPassword } from "../crypto";
import type { Actor } from "../context";
import * as M from "../marketplace/service";
import { scheduleSessions } from "../marketplace/sessions";
import { createRequest } from "../marketplace/requests";
import { applyAffiliate, setAffiliateStatus } from "../affiliates/service";

const PW = "Password1";

async function user(email: string, name: string, isSuperAdmin = false) {
  const u = await prisma.user.create({ data: { email, name, isSuperAdmin, passwordHash: await hashPassword(isSuperAdmin ? "Admin@123" : PW) } });
  const actor: Actor = { userId: u.id, name: u.name, email: u.email, isSuperAdmin };
  return { u, actor };
}

const POSTS: Record<string, { title: string; subject: string; summary: string; body: string; schedule: string; mode: "ONLINE" | "IN_PERSON" | "HYBRID"; location?: string; faqs?: string }[]> = {
  priya: [
    { title: "Kathak for beginners (adults)", subject: "Kathak", summary: "Footwork, hand movements and your first short piece.", schedule: "Tue & Thu, 7–8 pm", mode: "IN_PERSON", location: "Koregaon Park, Pune",
      body: "An 8-week beginner course in Kathak for adults with no dance background. We cover tatkar (footwork), basic hastas, chakkars and a short composition you can perform at the end. Wear comfortable clothes; ghungroo are optional for the first month. Batch size is capped at 12.",
      faqs: "Q: I've never danced before. Is that OK?\nA: Yes! This course is made for complete beginners.\n\nQ: What should I wear?\nA: Comfortable clothes you can move in. Ghungroo are optional for the first month.\n\nQ: Can I try a class first?\nA: Yes, your first class is a free trial.\n\nQ: What if I miss a class?\nA: Message me here and I'll share a practice video so you can catch up." },
    { title: "Bollywood dance workout", subject: "Dance fitness", summary: "High-energy, beginner-friendly choreography.", schedule: "Saturdays, 9–10 am", mode: "HYBRID", location: "Online + Koregaon Park studio",
      body: "A fun 60-minute workout set to Bollywood hits. No experience needed. Each week we learn one new routine. Join in person at the studio or live on Zoom. Bring water and a towel." },
  ],
  rohan: [
    { title: "Spoken English: confident conversations", subject: "English", summary: "Speak fluently at work and in interviews.", schedule: "Mon/Wed/Fri, 8–9 pm", mode: "ONLINE",
      body: "A 6-week live online course focused on speaking. Small groups of 8, lots of role-play (interviews, meetings, small talk), pronunciation drills and personal feedback every week. Suitable for intermediate learners." },
  ],
};

export async function seedDemo(log: (m: string) => void = console.log) {
  log("Super Admin…");
  const { actor: admin } = await user("admin@batchwise.app", "Platform Admin", true);

  log("Affiliate…");
  const aff = await user("affiliate@example.com", "Meera Affiliate");
  const a = await applyAffiliate(aff.actor, { pitch: "I run a community of 400 music and dance teachers across Pune and Mumbai.", website: "https://instagram.com/example", payoutDetails: "meera@upi" });
  await setAffiliateStatus(admin, a.id, "APPROVED");
  const pending = await user("applicant@example.com", "Kabir Applicant");
  await applyAffiliate(pending.actor, { pitch: "I write a newsletter for home tutors.", payoutDetails: "kabir@upi" });

  log("Teachers & classes…");
  const priya = await M.registerTeacher({ name: "Priya Nair", email: "priya@example.com", password: PW, headline: "Kathak dancer, 12 years on stage", subjects: "Kathak, Bollywood" }, { ip: "seed-1" });
  const rohan = await M.registerTeacher({ name: "Rohan Mehta", email: "rohan@example.com", password: PW, headline: "Communication coach", subjects: "English, Public speaking", plan: "YEARLY" }, { ip: "seed-2", ref: a.code });
  const actors: Record<string, Actor> = {
    priya: { userId: priya.user.id, name: priya.user.name, isSuperAdmin: false },
    rohan: { userId: rohan.user.id, name: rohan.user.name, isSuperAdmin: false },
  };
  // Payment QR is mandatory to publish; demo teachers get a placeholder (not a real payment code).
  await asPlatform((tx) => tx.teacherProfile.updateMany({ where: { id: { in: [priya.teacher.id, rohan.teacher.id] } }, data: { paymentQrUrl: "/pay/demo-qr.svg", paymentUpi: "demo@upi" } }));
  const posts: string[] = [];
  for (const [k, list] of Object.entries(POSTS)) for (const p of list) posts.push((await M.upsertPost(actors[k]!, null, { ...p, publish: true })).id);

  log("Subscriptions (Rohan's yearly plan paid → affiliate commission)…");
  for (const t of [priya.teacher, rohan.teacher]) {
    const q = await M.quotaFor(t.id);
    await M.setSubscriptionStatus(admin, q.sub.id, "PAID");
  }

  log("Students…");
  const s1 = await user("student@example.com", "Ananya Student");
  const s2 = await user("arjun@example.com", "Arjun Kapoor");
  const e1 = await M.joinPost(s1.actor, posts[0]!);
  await M.joinPost(s2.actor, posts[0]!);
  await M.joinPost(s1.actor, posts[2]!);
  await M.setEnrollmentStatus(admin, e1.enrollment.id, "PAID");
  log("Live classes (Tue & Thu, 7 pm IST, 8 weeks)…");
  const starts: string[] = [];
  const day = new Date(); day.setUTCHours(13, 30, 0, 0); // 7 pm IST
  for (let i = 1; starts.length < 16 && i < 70; i++) {
    const d = new Date(day.getTime() + i * 86_400_000);
    if (d.getUTCDay() === 2 || d.getUTCDay() === 4) starts.push(d.toISOString());
  }
  await scheduleSessions(actors.priya!, { postId: posts[0]!, starts, durationMin: 60, notes: "Wear comfortable clothes and keep some space to move." });
  log("Posts by students…");
  await createRequest(s2.actor, { title: "Bollywood dance for my wedding sangeet", subject: "Bollywood", mode: "IN_PERSON", location: "Baner, Pune",
    schedule: "Weekends, Jan–Feb", budget: "Around ₹5,000 total", details: "Group of 6 friends, mostly beginners. We need 2–3 songs choreographed and practised over about 6 weekends before the wedding in February." });
  await createRequest(s1.actor, { title: "Online spoken English coach", subject: "English", mode: "ONLINE", schedule: "Weekday evenings after 7 pm",
    details: "I'm preparing for job interviews and want to speak more fluently and confidently. Intermediate level." });
  log("Done. Password for everyone: Password1 (Super Admin: Admin@123).");
}
