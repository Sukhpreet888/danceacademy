/* Teacher marketplace: end-to-end business rules through the service layer and RLS.
 * Uses a deterministic stand-in for the Claude assistant (no API calls, no cost).
 * Run: npm run test:market */
import { asPlatform, prisma, withScope } from "../src/server/db";
import type { Actor } from "../src/server/context";
import * as M from "../src/server/marketplace/service";
import { setAssistantForTests, type AssistantInput } from "../src/server/marketplace/ai";

let passed = 0, failed = 0;
async function step(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
  catch (e) { failed++; console.log(`  \x1b[31m✗ ${name}\x1b[0m\n      ${(e as Error).message.split("\n").slice(-6).join("\n      ")}`); }
}
function eq<T>(a: T, b: T, msg = "") { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(c: unknown, msg: string) { if (!c) throw new Error(msg); }
async function rejects(p: Promise<unknown>, re: RegExp, msg: string) {
  try { await p; } catch (e) { if (re.test((e as Error).message)) return; throw new Error(`${msg}: wrong error "${(e as Error).message}"`); }
  throw new Error(`${msg}: expected rejection`);
}
const actor = (u: { id: string; name: string }, sa = false): Actor => ({ userId: u.id, name: u.name, isSuperAdmin: sa });

const calls: AssistantInput[] = [];
let failNext = false;
setAssistantForTests(async (input) => {
  calls.push(input);
  if (failNext) { failNext = false; throw new Error("simulated API outage"); }
  const q = input.history.at(-1)?.body ?? "";
  return { text: `Answer about "${input.post.title}": ${q.slice(0, 40)}`, inputTokens: 100, outputTokens: 20 };
});

async function main() {
  console.log("\nBatchwise — teacher marketplace\n");
  const k = Date.now().toString(36);
  const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const admin = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true } });
  let teacher!: Awaited<ReturnType<typeof M.registerTeacher>>;
  let s1!: { id: string; name: string }, s2!: { id: string; name: string };
  let postId = "", chatId = "", enrollmentId = "";

  await step("Teacher signs up → profile + first month (₹200, 200 AI chats) with grace period", async () => {
    teacher = await M.registerTeacher({ name: `Tara Teacher ${k}`, email: `tara-${k}@realschool.test`, password: "Password1", headline: "Kathak & Bollywood", subjects: "Dance, Kathak" }, { ip: ip() });
    eq(teacher.teacher.subjects.join(), "Dance,Kathak");
    const q = await M.quotaFor(teacher.teacher.id);
    eq(q.sub.amount, 20000, "₹200"); eq(q.sub.chatQuota, 200); eq(q.sub.status, "DUE"); eq(q.used, 0); ok(q.active, "active during grace");
  });

  await step("Students sign up; duplicate email is refused", async () => {
    s1 = (await M.registerLearner({ name: "Sam Student", email: `sam-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    s2 = (await M.registerLearner({ name: "Nia Student", email: `nia-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    await rejects(M.registerLearner({ name: "Dup", email: `sam-${k}@realschool.test`, password: "Password1" }, { ip: ip() }), /already exists/, "dup");
  });

  await step("Draft posts are private; published posts are public (RLS)", async () => {
    const t = actor(teacher.user);
    const p = await M.upsertPost(t, null, { title: "Kathak for beginners", subject: "Dance", body: "Eight Saturday sessions covering footwork, hastas and a short composition. No experience needed.", schedule: "Saturdays 10–11am from 6 Dec", mode: "IN_PERSON", location: "Studio 2, Indiranagar" });
    postId = p.id;
    eq(p.status, "DRAFT"); eq(p.price, 10000, "₹100 fixed");
    eq(await withScope({ userId: s1.id }, (tx) => tx.marketPost.count({ where: { id: postId } })), 0, "student can't see draft");
    await M.setPostStatus(t, postId, "PUBLISHED");
    eq(await withScope({ userId: s1.id }, (tx) => tx.marketPost.count({ where: { id: postId } })), 1, "visible once published");
    await rejects(M.upsertPost(actor(s1), null, { title: "Nope", body: "x".repeat(30) }), /Teacher account required/, "students can't post");
  });

  await step("Student opens a chat → uses 1 of 200; reopening doesn't use another", async () => {
    const r = await M.openChat(actor(s1), postId);
    chatId = r.chat.id;
    ok(r.created && r.chat.aiEnabled && r.chat.countsTowardQuota, "AI chat created");
    const again = await M.openChat(actor(s1), postId);
    eq(again.chat.id, chatId); ok(!again.created, "same chat");
    eq((await M.quotaFor(teacher.teacher.id)).used, 1, "quota used once");
  });

  await step("Student asks → assistant answers from the post; teacher replies; assistant sees teacher's message", async () => {
    await M.sendStudentMessage(actor(s1), chatId, { body: "Do I need dance shoes?" });
    const call = calls.at(-1)!;
    ok(call.post.body.includes("footwork") && call.post.priceLabel === "₹100" && call.teacherName.startsWith("Tara"), "post context passed");
    await M.sendTeacherMessage(actor(teacher.user), chatId, { body: "Bare feet are fine!" });
    await M.sendStudentMessage(actor(s1), chatId, { body: "Great, and is parking available?" });
    const hist = calls.at(-1)!.history.map((h) => h.role).join(",");
    ok(hist.includes("TEACHER"), `teacher message in history (${hist})`);
    const { messages } = await M.chatMessages(actor(s1), chatId);
    eq(messages.map((m) => m.role).join(","), "SYSTEM,STUDENT,AI,TEACHER,STUDENT,AI");
  });

  await step("Privacy: another student can't read or post in the chat (service + RLS)", async () => {
    await rejects(M.chatMessages(actor(s2), chatId), /not found/, "service");
    eq(await withScope({ userId: s2.id }, (tx) => tx.postChatMessage.count({ where: { chatId } })), 0, "RLS hides messages");
    await rejects(withScope({ userId: s2.id }, (tx) => tx.postChatMessage.create({ data: { chatId, teacherUserId: teacher.user.id, studentUserId: s2.id, role: "STUDENT", body: "hi" } })), /row-level security/, "RLS blocks insert");
    await rejects(withScope({ userId: s1.id }, (tx) => tx.postChatMessage.create({ data: { chatId, teacherUserId: teacher.user.id, studentUserId: s1.id, role: "TEACHER", body: "fake teacher" } })), /row-level security/, "student can't post as teacher");
  });

  await step("Teacher takes over → assistant stops answering; back on → answers again", async () => {
    const before = calls.length;
    await M.setChatAi(actor(teacher.user), chatId, false);
    await M.sendStudentMessage(actor(s1), chatId, { body: "One more question" });
    eq(calls.length, before, "no AI call while taken over");
    await M.setChatAi(actor(teacher.user), chatId, true);
    await M.sendStudentMessage(actor(s1), chatId, { body: "And another" });
    eq(calls.length, before + 1);
    eq((await M.quotaFor(teacher.teacher.id)).used, 1, "toggling never uses extra quota");
  });

  await step("Assistant outage → student gets a fallback note, nothing crashes", async () => {
    failNext = true;
    const r = await M.sendStudentMessage(actor(s1), chatId, { body: "Outage test" });
    eq(r.ai, false);
    const { messages } = await M.chatMessages(actor(s1), chatId);
    ok(/couldn't answer just now/.test(messages.at(-1)!.body), "fallback system message");
  });

  await step("Quota exhausted → new chats are teacher-only", async () => {
    const q = await M.quotaFor(teacher.teacher.id);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { chatQuota: 1 } }));
    const r = await M.openChat(actor(s2), postId);
    ok(r.created && !r.chat.aiEnabled && !r.chat.countsTowardQuota, "no AI beyond quota");
    const before = calls.length;
    await M.sendStudentMessage(actor(s2), r.chat.id, { body: "Hello?" });
    eq(calls.length, before, "assistant not called");
    await rejects(M.setChatAi(actor(teacher.user), r.chat.id, true), /teacher-only/, "can't switch AI on without quota");
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { chatQuota: 200 } }));
  });

  await step("Unpaid after the 7-day grace → no AI for new chats; marking paid restores it", async () => {
    const q = await M.quotaFor(teacher.teacher.id);
    const old = new Date(Date.now() - 10 * 86_400_000);
    const end = new Date(old); end.setUTCMonth(end.getUTCMonth() + 1);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { periodStart: old, periodEnd: end } }));
    ok(!(await M.quotaFor(teacher.teacher.id)).active, "inactive after grace");
    const s3 = (await M.registerLearner({ name: "Ola", email: `ola-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    ok(!(await M.openChat(actor(s3), postId)).chat.aiEnabled, "teacher-only while unpaid");
    await rejects(M.setSubscriptionStatus(actor(teacher.user), q.sub.id, "PAID"), /Super Admin/, "teacher can't mark own subscription paid");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    ok((await M.quotaFor(teacher.teacher.id)).active, "active once paid");
  });

  await step("Joining a class: ₹100 due, split ₹30 platform / ₹70 teacher; no double charge", async () => {
    const r = await M.joinPost(actor(s1), postId);
    enrollmentId = r.enrollment.id;
    eq(r.enrollment.price, 10000); eq(r.enrollment.platformShare, 3000); eq(r.enrollment.teacherShare, 7000); eq(r.enrollment.status, "DUE");
    const again = await M.joinPost(actor(s1), postId);
    eq(again.enrollment.id, enrollmentId); ok(!again.created, "no second charge");
    await rejects(M.joinPost(actor(teacher.user), postId), /own class/, "teacher can't join own class");
    await rejects(withScope({ userId: s1.id }, (tx) => tx.postEnrollment.update({ where: { id: enrollmentId }, data: { status: "PAID" } })), /No record was found|Record to update not found|row-level security/, "student can't mark own fee paid (RLS)");
    eq((await asPlatform((tx) => tx.postEnrollment.findUniqueOrThrow({ where: { id: enrollmentId } }))).status, "DUE", "still due");
  });

  await step("Earnings count only PAID fees; payouts can't exceed the balance", async () => {
    let bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.earned, 0); eq(bal.pending, 7000);
    await rejects(M.setEnrollmentStatus(actor(s1), enrollmentId, "PAID"), /Super Admin/, "non-admin");
    await M.setEnrollmentStatus(actor(admin, true), enrollmentId, "PAID");
    await M.joinPost(actor(s2), postId).then((r) => M.setEnrollmentStatus(actor(admin, true), r.enrollment.id, "PAID"));
    bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.earned, 14000, "2 × ₹70");
    await rejects(M.recordPayout(actor(admin, true), teacher.teacher.id, { amount: 150 }), /exceeds/, "over balance");
    await M.recordPayout(actor(admin, true), teacher.teacher.id, { amount: 100, method: "UPI", reference: "UTR123" });
    bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.paidOut, 10000); eq(bal.balance, 4000, "₹140 − ₹100");
  });

  await step("A new month starts automatically when the period ends", async () => {
    const q = await M.quotaFor(teacher.teacher.id);
    const start = new Date(Date.now() - 40 * 86_400_000), end = new Date(Date.now() - 9 * 86_400_000);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { periodStart: start, periodEnd: end } }));
    const next = await M.quotaFor(teacher.teacher.id);
    ok(next.sub.id !== q.sub.id && next.sub.status === "DUE" && next.used === 0, "fresh period, quota reset");
    ok(next.sub.periodStart <= new Date() && next.sub.periodEnd > new Date(), "covers today");
  });

  await step("Suspending a teacher hides their posts", async () => {
    await M.setTeacherStatus(actor(admin, true), teacher.teacher.id, "SUSPENDED");
    eq(await withScope({ userId: s1.id }, (tx) => tx.marketPost.count({ where: { id: postId } })), 0, "post hidden");
    await rejects(M.upsertPost(actor(teacher.user), null, { title: "New class here", body: "x".repeat(40) }), /suspended/, "can't post");
  });

  setAssistantForTests(null);
  console.log(`\n${passed} passed, ${failed} failed\n`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
