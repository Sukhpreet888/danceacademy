/* Teacher marketplace: end-to-end business rules through the service layer and RLS.
 * Uses a deterministic stand-in for the Claude assistant (no API calls, no cost).
 * Run: npm run test:market */
import { asPlatform, prisma, withScope } from "../src/server/db";
import type { Actor } from "../src/server/context";
import * as M from "../src/server/marketplace/service";
import { setAssistantForTests, type AssistantInput } from "../src/server/marketplace/ai";
import * as AF from "../src/server/affiliates/service";
import * as SE from "../src/server/marketplace/sessions";
import { occurrences } from "../src/lib/schedule";
import * as RQ from "../src/server/marketplace/requests";
import * as PAY from "../src/server/marketplace/payments";
import { randomBytes } from "node:crypto";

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
const fakeAssistant = async (input: AssistantInput) => {
  calls.push(input);
  if (failNext) { failNext = false; throw new Error("simulated API outage"); }
  const q = input.history.at(-1)?.body ?? "";
  return { text: `Answer about "${input.post.title}": ${q.slice(0, 40)}`, inputTokens: 100, outputTokens: 20 };
};
setAssistantForTests(fakeAssistant);

async function main() {
  console.log("\nNexora Tutors — teacher marketplace\n");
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
    await rejects(M.setPostStatus(t, postId, "PUBLISHED"), /payment QR/, "QR is mandatory to publish");
    await rejects(M.upsertPost(t, null, { title: "Another class", body: "x".repeat(40), publish: true }), /payment QR/, "QR is mandatory to publish a new class");
    await rejects(M.joinPost(actor(s1), postId), /not found/i, "drafts can't be joined");
    await rejects(PAY.setTeacherQr(t, { paymentQrUrl: "", paymentUpi: "" }), /required/, "QR can't be blank");
    await PAY.setTeacherQr(t, { paymentQrUrl: "/api/files/img/2026/12/abcdef.png" });
    teacher.teacher = await asPlatform((tx) => tx.teacherProfile.findUniqueOrThrow({ where: { id: teacher.teacher.id } }));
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

  await step("Quick questions: teacher's Q&A + standard ones answer instantly, no AI key needed", async () => {
    const t = actor(teacher.user);
    const base = { title: "Kathak for beginners", subject: "Dance", body: "Eight Saturday sessions covering footwork, hastas and a short composition. No experience needed.", schedule: "Saturdays 10–11am from 6 Dec", mode: "IN_PERSON", location: "Studio 2, Indiranagar" };
    await rejects(M.upsertPost(t, postId, { ...base, faqs: "Do I need shoes?" }), /Q:/, "bad format refused");
    await rejects(M.upsertPost(t, postId, { ...base, faqs: "Q: Do I need shoes?" }), /Add an answer/, "answer required");
    await M.upsertPost(t, postId, { ...base, faqs: "Q: Do I need shoes?\nA: No, bare feet are fine.\nSocks are OK too.\n\nq: Is there a trial class?\na: Yes, the first class is a free trial." });
    const post = await asPlatform((tx) => tx.marketPost.findUniqueOrThrow({ where: { id: postId } }));
    const qs = M.quickQuestions(post);
    eq(qs.map((q) => q.id).join(","), "t0,t1,fee,when,mode", "teacher questions first, then standard");
    eq(qs[0]!.a, "No, bare feet are fine.\nSocks are OK too.", "multi-line answer");
    ok(qs.find((q) => q.id === "fee")!.a.includes("₹100"), "fee answer");
    ok(qs.find((q) => q.id === "mode")!.a.includes("Studio 2"), "location answer");

    setAssistantForTests(null);
    const key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    try {
      const before = calls.length;
      const s3 = (await M.registerLearner({ name: "Quinn Quick", email: `quinn-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
      const c = (await M.openChat(actor(s3), postId)).chat;
      await M.askQuickQuestion(actor(s3), c.id, "t1");
      await M.askQuickQuestion(actor(s3), c.id, "fee");
      await rejects(M.askQuickQuestion(actor(s3), c.id, "nope"), /not found/, "unknown question");
      await rejects(M.askQuickQuestion(actor(teacher.user), c.id, "t0"), /Only the student/, "teacher can't tap");
      const notesBefore = await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: teacher.user.id } }));
      const r = await M.sendStudentMessage(actor(s3), c.id, { body: "Can my sister join too?" });
      eq(r.ai, false, "typed question goes to the teacher");
      eq(calls.length, before, "no AI calls");
      const notesAfter = await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: teacher.user.id } }));
      ok(notesAfter > notesBefore, "teacher notified of typed question");
      const { messages } = await M.chatMessages(actor(s3), c.id);
      eq(messages.map((m) => m.role).join(","), "SYSTEM,STUDENT,AI,STUDENT,AI,STUDENT");
      eq(messages[2]!.body, "Yes, the first class is a free trial.");
      ok(/Tap a question/.test(messages[0]!.body), "intro mentions quick questions");
      await asPlatform((tx) => tx.postChat.delete({ where: { id: c.id } })); // keep later quota counts simple
    } finally {
      if (key) process.env.ANTHROPIC_API_KEY = key;
      setAssistantForTests(fakeAssistant);
    }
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

  await step("Live classes: teacher schedules weekly sessions; only joined students see and join them", async () => {
    const t = actor(teacher.user);
    const inTwoHours = new Date(Date.now() + 2 * 3600_000).toISOString();
    const weekly = [0, 1, 2].map((n) => new Date(Date.parse(inTwoHours) + n * 7 * 86_400_000).toISOString());
    await rejects(SE.scheduleSessions(actor(s1), { postId, starts: [inTwoHours], durationMin: 60 }), /Teacher account required/, "students can't schedule");
    await rejects(SE.scheduleSessions(t, { postId, starts: [new Date(Date.now() - 3600_000).toISOString()], durationMin: 60 }), /past/, "past time refused");
    await rejects(SE.scheduleSessions(t, { postId, starts: [inTwoHours], durationMin: 60, meetingUrl: "http://zoom.us/j/1" }), /https/, "https links only");
    await rejects(SE.scheduleSessions(t, { postId, starts: [], durationMin: 60 }), /at least one/, "needs a date");
    const notesBefore = await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: s1.id } }));
    eq((await SE.scheduleSessions(t, { postId, starts: [...weekly, weekly[1]!], durationMin: 60, notes: "Bring water" })).count, 3, "3 weekly sessions (duplicates dropped)");
    ok((await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: s1.id } }))) > notesBefore, "joined student notified");

    const range = [new Date(Date.now() - 86_400_000), new Date(Date.now() + 30 * 86_400_000)] as const;
    const mine = await SE.calendarFor(actor(s1), "STUDENT", ...range);
    eq(mine.length, 3, "joined student sees all 3");
    eq(mine[1]!.startsAt, new Date(Date.parse(inTwoHours) + 7 * 86_400_000).toISOString(), "one week apart");
    eq(mine[0]!.meetingUrl, null, "room details aren't sent to the calendar");
    eq((await SE.calendarFor(actor(s2), "STUDENT", ...range)).length, 0, "student who didn't join sees nothing (RLS)");
    eq((await SE.calendarFor(t, "TEACHER", ...range)).length, 3, "teacher sees own sessions");
    await rejects(SE.joinSession(actor(s2), mine[0]!.id), /not found/, "outsider can't join");

    const id = mine[0]!.id;
    const early = await SE.joinSession(actor(s1), id);
    ok(!early.ok && early.reason === "early", "too early for the student");
    await asPlatform((tx) => tx.classSession.update({ where: { id }, data: { startsAt: new Date(Date.now() + 10 * 60_000) } }));
    const go = await SE.joinSession({ ...actor(s1), name: "Sam Student" }, id);
    ok(go.ok && go.url.startsWith("https://meet.jit.si/NexoraTutors-") && go.url.includes("Sam%20Student"), "student joins the built-in room 10 min early");
    const tj = await SE.joinSession({ ...actor(teacher.user), name: "Tara" }, id);
    ok(tj.ok && tj.url.split("#")[0] === (go.ok && go.url.split("#")[0]), "teacher joins the same room");

    await SE.updateSession(t, id, { startsAt: new Date(Date.now() + 10 * 60_000).toISOString(), durationMin: 45, meetingUrl: "https://meet.google.com/abc-defg-hij" });
    const ext = await SE.joinSession(actor(s1), id);
    ok(ext.ok && ext.url === "https://meet.google.com/abc-defg-hij", "teacher's own meeting link used");
    await rejects(SE.cancelSession(actor(s1), id), /Teacher account required/, "students can't cancel");
    await SE.cancelSession(t, id);
    const c = await SE.joinSession(actor(s1), id);
    ok(!c.ok && c.reason === "cancelled", "cancelled session can't be joined");
    const up = await SE.upcomingFor(actor(s1), "STUDENT");
    eq(up.length, 2, "upcoming skips the cancelled session");
    await rejects(withScope({ userId: teacher.user.id }, (tx) => tx.classSession.update({ where: { id }, data: { status: "SCHEDULED" } })), /No record was found|Record to update not found|row-level security/, "direct writes blocked (RLS)");

    await asPlatform((tx) => tx.postEnrollment.update({ where: { id: enrollmentId }, data: { status: "REFUNDED" } }));
    eq((await SE.calendarFor(actor(s1), "STUDENT", ...range)).length, 0, "refunded student loses access");
    await asPlatform((tx) => tx.postEnrollment.update({ where: { id: enrollmentId }, data: { status: "DUE" } }));
  });

  await step("Weekly timetable: chosen weekdays from a start date; teacher adds and removes students", async () => {
    // 7 Dec 2026 is a Monday: Mon/Wed/Fri for 2 weeks = 6 classes, all at 7 pm.
    const list = occurrences("2026-12-07", "19:00", [1, 3, 5], 2);
    eq(list.length, 6, "6 classes");
    eq(list.map((d) => d.getDay()).join(","), "1,3,5,1,3,5", "on the chosen weekdays");
    ok(list.every((d) => d.getHours() === 19 && d.getMinutes() === 0), "at the chosen time");
    eq(occurrences("2026-12-07", "19:00", [], 8).length, 1, "no weekdays → one class");
    eq(occurrences("2026-12-07", "19:00", [0], 1).length, 1, "Sunday falls inside the first week");

    const t = actor(teacher.user);
    const p = await M.upsertPost(t, null, { title: "Evening yoga", body: "Gentle evening yoga for all levels, three times a week.", publish: true });
    const future = occurrences(new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), "18:30", [1, 3, 5], 4).map((d) => d.toISOString());
    eq((await SE.scheduleSessions(t, { postId: p.id, starts: future, durationMin: 45 })).count, future.length, "whole timetable scheduled");

    const range = [new Date(), new Date(Date.now() + 40 * 86_400_000)] as const;
    eq((await SE.calendarFor(actor(s2), "STUDENT", ...range)).filter((x) => x.postId === p.id).length, 0, "not in the class yet");
    await rejects(M.enrollStudent(actor(s1), p.id, { email: "x@example.com" }), /Teacher account required/, "students can't enrol others");
    await rejects(M.enrollStudent(t, p.id, { email: `nobody-${k}@example.com` }), /No Nexora Tutors account/, "unknown email");
    await rejects(M.enrollStudent(t, p.id, { email: teacher.user.email }), /own account/, "not yourself");
    const s2email = (await asPlatform((tx) => tx.user.findUniqueOrThrow({ where: { id: s2.id } }))).email;
    eq((await M.enrollStudent(t, p.id, { email: s2email.toUpperCase() })).name, "Nia Student", "added by email (any case)");
    await rejects(M.enrollStudent(t, p.id, { email: s2email }), /already in this class/, "no duplicates");
    eq((await SE.calendarFor(actor(s2), "STUDENT", ...range)).filter((x) => x.postId === p.id).length, future.length, "added student sees every session");
    const roster = await M.classRoster(t, p.id);
    eq(roster.students.length, 1); eq(roster.students[0]!.status, "WAIVED", "teacher-added students join free");
    ok(roster.students[0]!.addedFree, "marked as added free by the teacher");
    const balBefore = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    await rejects(M.classRoster(actor(s2), p.id), /Teacher account required/, "students can't see the roster");
    const cands = roster.candidates.map((c) => c.userId);
    ok(cands.includes(s1.id) && !cands.includes(s2.id), "dropdown: students not already in the class");
    eq(roster.candidates.find((c) => c.userId === s1.id)!.from, "Kathak for beginners", "own students marked with their class");
    eq(roster.candidates[0]!.from !== null, true, "own students listed first");
    ok(!cands.includes(teacher.user.id) && !cands.includes(admin.id), "no teachers or admins in the list");
    const stranger = (await M.registerLearner({ name: "Zed Stranger", email: `zed-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const z = (await M.classRoster(t, p.id)).candidates.find((c) => c.userId === stranger.id);
    ok(!!z && z.from === null && z.hint === "ze•••@realschool.test", "every student on the platform is listed, email masked");
    await rejects(M.enrollStudent(t, p.id, { userId: admin.id }), /not found/, "can't add a Super Admin");
    await rejects(M.enrollStudent(t, p.id, { userId: teacher.user.id }), /not found/, "can't add a teacher");
    eq((await M.enrollStudent(t, p.id, { userId: s1.id })).name, "Sam Student", "added from the dropdown");
    eq((await M.classRoster(t, p.id)).candidates.some((c) => c.userId === s1.id), false, "no longer offered once added");
    const bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.pending, balBefore.pending, "free adds create no pending fee"); eq(bal.platformFeeOwed, balBefore.platformFeeOwed, "and no platform share");
    await M.removeStudent(t, (await M.classRoster(t, p.id)).students.find((x) => x.name === "Sam Student")!.id);

    const other = await M.registerTeacher({ name: "Other Teacher", email: `other-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
    await rejects(M.enrollStudent(actor(other.user), p.id, { email: s2email }), /not found/, "other teachers can't add to my class");
    await rejects(M.removeStudent(actor(other.user), roster.students[0]!.id), /not found/, "or remove");

    await M.removeStudent(t, roster.students[0]!.id);
    eq((await SE.calendarFor(actor(s2), "STUDENT", ...range)).filter((x) => x.postId === p.id).length, 0, "removed student loses the sessions");
    const again = await M.enrollStudent(t, p.id, { email: s2email });
    const e = (await M.classRoster(t, p.id)).students[0]!;
    eq(e.status, "WAIVED", "re-added free");
    await M.setEnrollmentStatus(actor(admin, true), e.id, "PAID");
    await rejects(M.removeStudent(t, e.id), /already paid/, "paid students can't be removed by the teacher");
    await M.setEnrollmentStatus(actor(admin, true), e.id, "WAIVED");
    await rejects(M.removeStudent(t, e.id), /already paid/, "nor students the Super Admin waived");
    // A student who joins by themselves still owes the usual fee.
    const selfJoin = (await M.registerLearner({ name: "Sid Self", email: `sid-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const sj = (await M.joinPost(actor(selfJoin), p.id)).enrollment;
    eq(sj.status, "DUE", "self-join still owes the fee");
    await M.removeStudent(t, sj.id);
    ok(!!again.name, "re-added");
    await M.setPostStatus(t, p.id, "ARCHIVED");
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

  await step("Yearly plan: ₹2,000 for 12 months, 200 AI chats every month", async () => {
    const y = await M.registerTeacher({ name: `Yash Yearly ${k}`, email: `yash-${k}@realschool.test`, password: "Password1", plan: "YEARLY" }, { ip: ip() });
    const q = await M.quotaFor(y.teacher.id);
    eq(q.sub.interval, "YEARLY"); eq(q.sub.amount, 200000, "₹2,000"); eq(q.sub.chatQuota, 200);
    const months = Math.round((q.sub.periodEnd.getTime() - q.sub.periodStart.getTime()) / (30.4 * 86_400_000));
    eq(months, 12, "12-month period");
    await PAY.setTeacherQr(actor(y.user), { paymentQrUrl: "/api/files/img/2026/12/abcdef.png" });
    const p = await M.upsertPost(actor(y.user), null, { title: "Yearly class", body: "A class for checking the yearly quota window.", publish: true });
    const c = await M.openChat(actor(s2), p.id);
    eq((await M.quotaFor(y.teacher.id)).used, 1, "chat counted this month");
    // 40 days into the year: last month's chat no longer counts, a fresh 200 is available
    const back = (d: number) => new Date(Date.now() - d * 86_400_000);
    await asPlatform(async (tx) => {
      await tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { periodStart: back(40), periodEnd: new Date(back(40).getTime() + 365 * 86_400_000) } });
      await tx.postChat.update({ where: { id: c.chat.id }, data: { createdAt: back(35) } });
    });
    const q2 = await M.quotaFor(y.teacher.id);
    eq(q2.sub.id, q.sub.id, "same yearly period"); eq(q2.used, 0, "new month, quota reset"); eq(q2.remaining, 200);
    ok(q2.resetsAt > new Date() && q2.resetsAt < new Date(Date.now() + 32 * 86_400_000), "resets within a month");
  });

  await step("Teacher switches plan: unpaid period switches now, paid period at renewal", async () => {
    const r1 = await M.setBillingInterval(actor(teacher.user), "YEARLY");
    let q = await M.quotaFor(teacher.teacher.id);
    ok(r1.switchedNow, "switched now"); eq(q.sub.interval, "YEARLY"); eq(q.sub.amount, 200000);
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    const r2 = await M.setBillingInterval(actor(teacher.user), "MONTHLY");
    q = await M.quotaFor(teacher.teacher.id);
    ok(!r2.switchedNow, "paid period kept"); eq(q.sub.interval, "YEARLY");
    eq((await M.teacherForUser(teacher.user.id))!.billingInterval, "MONTHLY", "monthly from next renewal");
  });

  let affUser!: { id: string; name: string }, aff!: Awaited<ReturnType<typeof AF.applyAffiliate>>;
  await step("Affiliate applies; the link doesn't work until Super Admin approves", async () => {
    const u = await M.registerLearner({ name: `Ari Affiliate ${k}`, email: `ari-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
    affUser = u.user;
    await rejects(AF.applyAffiliate(actor(affUser), { pitch: "hi", payoutDetails: "x@upi" }), /how you'll find teachers/, "pitch required");
    aff = await AF.applyAffiliate(actor(affUser), { pitch: "I know lots of tutors in my city.", payoutDetails: "ari@upi" });
    eq(aff.status, "PENDING"); ok(/^[a-z0-9]{8}$/.test(aff.code), "referral code");
    const early = await M.registerTeacher({ name: `Early ${k}`, email: `early-${k}@realschool.test`, password: "Password1" }, { ip: ip(), ref: aff.code });
    eq(early.teacher.affiliateId, null, "pending affiliate earns nothing");
    await rejects(AF.setAffiliateStatus(actor(affUser), aff.id, "APPROVED"), /Super Admin/, "can't approve self");
    await AF.setAffiliateStatus(actor(admin, true), aff.id, "APPROVED");
    const note = await withScope({ userId: affUser.id }, (tx) => tx.notification.count({ where: { recipientUserId: affUser.id, relatedId: aff.id } }));
    ok(note >= 1, "affiliate notified");
  });

  let referred!: Awaited<ReturnType<typeof M.registerTeacher>>;
  await step("Approved link attributes a new teacher; 20% commission when their subscription is paid", async () => {
    referred = await M.registerTeacher({ name: `Ref Teacher ${k}`, email: `ref-${k}@realschool.test`, password: "Password1" }, { ip: ip(), ref: aff.code.toUpperCase() });
    eq(referred.teacher.affiliateId, aff.id, "attributed"); ok(referred.teacher.referredAt, "referral date");
    const q = await M.quotaFor(referred.teacher.id);
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    let bal = await asPlatform((tx) => AF.affiliateBalance(tx, aff.id));
    eq(bal.earned, 4000, "20% of ₹200");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    eq((await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned, 4000, "idempotent");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "DUE");
    eq((await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned, 0, "reversed when unpaid");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    await rejects(AF.recordAffiliatePayout(actor(admin, true), aff.id, { amount: 50 }), /more than/, "over balance");
    await AF.recordAffiliatePayout(actor(admin, true), aff.id, { amount: 25, method: "UPI" });
    bal = await asPlatform((tx) => AF.affiliateBalance(tx, aff.id));
    eq(bal.balance, 1500, "₹40 − ₹25");
  });

  await step("Commission on every purchase with no time limit, only while approved, never for self-referral", async () => {
    // a teacher referred long ago still earns the affiliate 20% on each purchase, including a yearly one
    await asPlatform((tx) => tx.teacherProfile.update({ where: { id: referred.teacher.id }, data: { referredAt: new Date(Date.now() - 800 * 86_400_000) } }));
    await M.setBillingInterval(actor(referred.user), "YEARLY");
    const old = await M.quotaFor(referred.teacher.id);
    const start = new Date(Date.now() - 40 * 86_400_000), end = new Date(Date.now() - 9 * 86_400_000);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: old.sub.id }, data: { periodStart: start, periodEnd: end } }));
    const q = await M.quotaFor(referred.teacher.id);
    ok(q.sub.id !== old.sub.id && q.sub.interval === "YEARLY", "renewed on the yearly plan");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    eq((await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned, 4000 + 40000, "20% of ₹200 + 20% of ₹2,000, years after referral");
    await AF.setAffiliateStatus(actor(admin, true), aff.id, "SUSPENDED");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "DUE");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    eq((await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned, 4000, "suspended affiliate earns nothing new");
    await AF.setAffiliateStatus(actor(admin, true), aff.id, "APPROVED");
    const self = await M.becomeTeacher(actor(affUser), aff.code);
    eq(self.affiliateId, null, "no self-referral");
  });

  await step("SECURITY: affiliate data is private to its owner", async () => {
    eq(await withScope({ userId: s1.id }, (tx) => tx.affiliate.count({ where: { id: aff.id } })), 0, "others can't see the affiliate");
    eq(await withScope({ userId: s1.id }, (tx) => tx.affiliatePayout.count({ where: { affiliateId: aff.id } })), 0, "others can't see payouts");
    eq(await withScope({ userId: affUser.id }, (tx) => tx.affiliatePayout.count({ where: { affiliateId: aff.id } })), 1, "owner sees own payouts");
    await rejects(withScope({ userId: affUser.id }, (tx) => tx.affiliate.update({ where: { id: aff.id }, data: { status: "APPROVED" } })), /./, "owner can't change status directly");
    await rejects(withScope({ userId: affUser.id }, (tx) => tx.affiliateCommission.create({ data: { affiliateId: aff.id, affiliateUserId: affUser.id, teacherId: referred.teacher.id, subscriptionId: referred.teacher.id, baseAmount: 1, rateBps: 1, amount: 1 } })), /row-level security|violates/, "can't mint commission");
  });

  await step("Posts by students: students post requirements; teachers see open ones and reply with a class", async () => {
    await rejects(RQ.createRequest(actor(s1), { title: "Kathak", details: "short" }), /few words|details/i, "validated");
    const r = await RQ.createRequest(actor(s1), { title: "Kathak teacher for weekend mornings", subject: "Kathak", mode: "EITHER", details: "Complete beginner, adult, want to learn basics and perform a short piece.", schedule: "Sat & Sun mornings" });
    const t = actor(teacher.user);
    const seen = await RQ.openRequests(t);
    const mine = seen.find((x) => x.id === r.id)!;
    ok(!!mine, "teacher sees the open requirement");
    eq(mine.student, "Sam S.", "first name + last initial only");
    ok(!("studentUserId" in mine), "no student id/email exposed");
    eq((await RQ.openRequests(t, "weekend")).some((x) => x.id === r.id), true, "search works");
    eq((await RQ.openRequests(t, "violin")).some((x) => x.id === r.id), false, "search filters");
    await rejects(RQ.openRequests(actor(s2)), /Teacher account required/, "students can't browse others' requirements");
    eq(await withScope({ userId: s2.id }, (tx) => tx.studentRequest.count({ where: { id: r.id } })), 0, "RLS hides it from other students");
    eq(await withScope({ userId: teacher.user.id }, (tx) => tx.studentRequest.count({ where: { id: r.id } })), 1, "RLS lets active teachers read it");

    await rejects(RQ.respondToRequest(actor(s2), r.id, { postId, message: "I can teach you!" }), /Teacher account required/, "students can't reply");
    const notesBefore = await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: s1.id } }));
    eq((await RQ.respondToRequest(t, r.id, { postId, message: "My beginner Kathak batch is a great fit." })).updated, false);
    ok((await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: s1.id } }))) > notesBefore, "student notified");
    eq((await RQ.respondToRequest(t, r.id, { postId, message: "Updated: weekend batch starts soon." })).updated, true, "second reply updates the first");
    const other = await M.registerTeacher({ name: "Rival Teacher", email: `rival-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
    await rejects(RQ.respondToRequest(actor(other.user), r.id, { postId, message: "Try this class of someone else" }), /published classes/, "can only suggest own classes");
    eq(await withScope({ userId: other.user.id }, (tx) => tx.requestResponse.count({ where: { requestId: r.id } })), 0, "teachers can't read others' replies (RLS)");

    const list = await RQ.myRequests(actor(s1));
    const got = list.find((x) => x.id === r.id)!;
    eq(got.responses.length, 1); eq(got.responses[0]!.message, "Updated: weekend batch starts soon.");
    eq(got.responses[0]!.post.id, postId, "links to the suggested class");
    eq((await RQ.myRequests(actor(s2))).length, 0, "only your own requirements");

    await rejects(RQ.setRequestStatus(actor(s2), r.id, "CLOSED"), /not found/, "others can't close it");
    await RQ.setRequestStatus(actor(s1), r.id, "CLOSED");
    eq((await RQ.openRequests(t)).some((x) => x.id === r.id), false, "closed requirements disappear for teachers");
    await rejects(RQ.respondToRequest(t, r.id, { postId, message: "Still interested?" }), /not found/, "can't reply to closed");
    await RQ.setRequestStatus(actor(s1), r.id, "OPEN");
    eq((await RQ.openRequests(t)).some((x) => x.id === r.id), true, "reopened");
  });

  await step("QR payments: teacher pays the platform QR, uploads a screenshot, Super Admin approves; affiliate earns 20%", async () => {
    const proof = async (userId: string) => {
      const key = `proof/2026/12/${randomBytes(12).toString("hex")}.png`;
      await prisma.storedFile.create({ data: { key, contentType: "image/png", size: 4, data: new Uint8Array([1, 2, 3, 4]), uploadedById: userId } });
      return `/api/files/${key}`;
    };
    await asPlatform((tx) => tx.affiliate.update({ where: { id: aff.id }, data: { status: "APPROVED" } }));
    const t2 = await M.registerTeacher({ name: `QR Teacher ${k}`, email: `qr-${k}@realschool.test`, password: "Password1" }, { ip: ip(), ref: aff.code });
    const ta = actor(t2.user);
    const before = (await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned;
    eq((await PAY.platformPayTo()).upiId.length > 0, true, "platform UPI configured");

    await rejects(PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: "https://evil.test/x.png" }), /screenshot/i, "only our uploaded screenshots");
    await rejects(PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: await proof(s1.id) }), /your own/, "someone else's upload");
    const r = await PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: await proof(t2.user.id), proofRef: "123456789012" });
    eq(r.amount, 200000, "switched to the yearly price");
    let sub = (await M.quotaFor(t2.teacher.id)).sub;
    eq(sub.status, "DUE", "not active until approved"); ok(sub.proofSubmittedAt, "awaiting approval"); eq(sub.interval, "YEARLY");

    await rejects(PAY.reviewSubscriptionProof(ta, sub.id, true), /Super Admin/, "teacher can't approve");
    await rejects(PAY.reviewSubscriptionProof(actor(admin, true), sub.id, false, ""), /why/, "rejecting needs a reason");
    await PAY.reviewSubscriptionProof(actor(admin, true), sub.id, false, "Amount didn't match");
    sub = (await M.quotaFor(t2.teacher.id)).sub;
    eq(sub.status, "DUE"); eq(sub.proofSubmittedAt, null); eq(sub.reviewNote, "Amount didn't match");
    await rejects(PAY.reviewSubscriptionProof(actor(admin, true), sub.id, true), /no payment waiting/, "nothing to approve");

    await PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: await proof(t2.user.id) });
    const ok1 = await PAY.reviewSubscriptionProof(actor(admin, true), sub.id, true);
    eq(ok1.commission, 40000, "affiliate earns 20% of ₹2,000");
    sub = (await M.quotaFor(t2.teacher.id)).sub;
    eq(sub.status, "PAID", "active after approval"); eq(sub.reviewNote, null);
    eq((await asPlatform((tx) => AF.affiliateBalance(tx, aff.id))).earned - before, 40000, "commission recorded");
    await rejects(PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: await proof(t2.user.id) }), /already paid/, "no double payment");
    const v = await PAY.subscriptionPayView(t2.teacher.id);
    eq(v.due, null); ok(v.paidUntil, "paid until shown");
  });

  await step("Teacher's own QR: student pays the teacher, uploads a screenshot, teacher confirms; platform share is netted", async () => {
    const proofFor = async (userId: string) => {
      const key = `proof/2026/12/${randomBytes(12).toString("hex")}.png`;
      await prisma.storedFile.create({ data: { key, contentType: "image/png", size: 4, data: new Uint8Array([1, 2, 3, 4]), uploadedById: userId } });
      return `/api/files/${key}`;
    };
    const t = actor(teacher.user);
    const s4 = (await M.registerLearner({ name: "Pia Payer", email: `pia-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const { enrollment } = await M.joinPost(actor(s4), postId);
    await rejects(PAY.setTeacherQr(t, { paymentQrUrl: "javascript:alert(1)" }), /QR/, "bad QR url");
    await rejects(PAY.setTeacherQr(t, { paymentQrUrl: "/api/files/img/2026/12/abcdef.png", paymentUpi: "not a upi" }), /UPI/, "bad UPI id");
    await PAY.setTeacherQr(t, { paymentQrUrl: "/api/files/img/2026/12/abcdef.png", paymentUpi: "teacher@okbank" });

    const bal0 = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    await rejects(PAY.submitFeeProof(actor(s2), enrollment.id, { proofUrl: await proofFor(s2.id) }), /not found/, "only the student who joined");
    await PAY.submitFeeProof(actor(s4), enrollment.id, { proofUrl: await proofFor(s4.id), proofRef: "998877" });
    const roster = await M.classRoster(t, postId);
    const row = roster.students.find((x) => x.id === enrollment.id)!;
    ok(row.proofUrl, "teacher sees the screenshot"); eq(roster.hasQr, true);

    await PAY.confirmFeePayment(t, enrollment.id, false);
    eq((await asPlatform((tx) => tx.postEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } }))).proofSubmittedAt, null, "sent back");
    await rejects(PAY.confirmFeePayment(t, enrollment.id, false), /no screenshot/, "nothing to reject");
    await PAY.submitFeeProof(actor(s4), enrollment.id, { proofUrl: await proofFor(s4.id) });
    await rejects(PAY.confirmFeePayment(actor(s4), enrollment.id, true), /Teacher account/, "students can't confirm");
    await PAY.confirmFeePayment(t, enrollment.id, true);
    const e = await asPlatform((tx) => tx.postEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } }));
    eq(e.status, "PAID"); eq(e.paidVia, "TEACHER");
    await rejects(PAY.submitFeeProof(actor(s4), enrollment.id, { proofUrl: await proofFor(s4.id) }), /already settled/, "paid fees are closed");

    const bal1 = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal1.collectedDirect - bal0.collectedDirect, 10000, "₹100 paid to the teacher");
    eq(bal1.earned, bal0.earned, "not counted as platform-collected");
    eq(bal0.balance - bal1.balance, 3000, "₹30 platform share deducted from the balance");
    await rejects(PAY.setTeacherQr(t, { paymentQrUrl: "", paymentUpi: "" }), /required/, "QR can't be removed");
  });

  await step("Teachers without a QR can't publish or take students; existing classes can't be joined until they add one", async () => {
    const t3 = await M.registerTeacher({ name: `NoQr ${k}`, email: `noqr-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
    const a3 = actor(t3.user);
    const draft = await M.upsertPost(a3, null, { title: "Tabla for kids", body: "Weekly tabla basics for children aged 8 to 12, small group." });
    eq(draft.status, "DRAFT", "drafts are fine without a QR");
    await rejects(M.setPostStatus(a3, draft.id, "PUBLISHED"), /payment QR/, "can't publish");
    await rejects(M.enrollStudent(a3, draft.id, { userId: s2.id }), /payment QR/, "can't add students");
    // A class published before the rule (no QR on file) can't be joined.
    await asPlatform((tx) => tx.marketPost.update({ where: { id: draft.id }, data: { status: "PUBLISHED", publishedAt: new Date() } }));
    await rejects(M.joinPost(actor(s2), draft.id), /setting up payments/, "students can't join until the teacher adds a QR");
    await PAY.setTeacherQr(a3, { paymentQrUrl: "/api/files/img/2026/12/abcdef.png" });
    const j = await M.joinPost(actor(s2), draft.id);
    ok(j.created, "joinable once the QR is added");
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
