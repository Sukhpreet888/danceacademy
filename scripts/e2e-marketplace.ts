/* Teacher marketplace: end-to-end business rules through the service layer and RLS.
 * Run: npm run test:market */
import { asPlatform, prisma, withScope } from "../src/server/db";
import type { Actor } from "../src/server/context";
import * as M from "../src/server/marketplace/service";
import * as AF from "../src/server/affiliates/service";
import * as SE from "../src/server/marketplace/sessions";
import { occurrences } from "../src/lib/schedule";
import * as PAY from "../src/server/marketplace/payments";
import * as TU from "../src/server/marketplace/tutoring";
import * as SS from "../src/server/marketplace/student-signup";
import { setAdapterForTests } from "../src/server/notify/adapters";

// Old class-post sessions, as the given user is allowed to see them (RLS).
const postSessions = (userId: string, postId: string, from: Date, to: Date) =>
  withScope({ userId }, (tx) => tx.classSession.findMany({ where: { postId, startsAt: { gte: from, lt: to } }, orderBy: { startsAt: "asc" } }));
import { normalizeIndianPhone, nextSlotStart } from "../src/lib/tutoring";
import * as DM from "../src/server/marketplace/demos";
import * as MT from "../src/server/marketplace/my-teacher";
import * as VD from "../src/server/video/daily";
import * as REC from "../src/server/video/recordings";
import { randomBytes } from "node:crypto";
import { readFaqs } from "../src/lib/faq";
import * as AUTH from "../src/server/services/auth";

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

async function main() {
  console.log("\nNexora Tutors — teacher marketplace\n");
  const k = Date.now().toString(36);
  const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const admin = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true } });
  let teacher!: Awaited<ReturnType<typeof M.registerTeacher>>;
  let s1!: { id: string; name: string }, s2!: { id: string; name: string };
  let postId = "", enrollmentId = "";

  await step("Teacher signs up → profile + first month (₹200) with grace period", async () => {
    teacher = await M.registerTeacher({ name: `Tara Teacher ${k}`, email: `tara-${k}@realschool.test`, password: "Password1", headline: "Kathak & Bollywood", subjects: "Dance, Kathak" }, { ip: ip() });
    eq(teacher.teacher.subjects.join(), "Dance,Kathak");
    const q = await M.subscriptionFor(teacher.teacher.id);
    eq(q.sub.amount, 20000, "₹200"); eq(q.sub.status, "DUE"); ok(q.active, "active during grace");
  });

  await step("Students sign up; duplicate email is refused", async () => {
    s1 = (await M.registerLearner({ name: "Sam Student", email: `sam-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    s2 = (await M.registerLearner({ name: "Nia Student", email: `nia-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    await rejects(M.registerLearner({ name: "Dup", email: `sam-${k}@realschool.test`, password: "Password1" }, { ip: ip() }), /already exists/, "dup");
  });

  await step("Super Admin signs in only on /superadminlogin; everyone else only on the normal sign-in", async () => {
    const boss = (await M.registerLearner({ name: "Boss Admin", email: `boss-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    await asPlatform((tx) => tx.user.update({ where: { id: boss.id }, data: { isSuperAdmin: true } }));
    await rejects(AUTH.login(boss.email, "Password1", { ip: ip() }), /Invalid email or password/, "Super Admin refused on the normal sign-in");
    ok((await AUTH.login(boss.email, "Password1", { ip: ip() }, "superadmin")).user.isSuperAdmin, "Super Admin signs in on the Super Admin page");
    await rejects(AUTH.login(`sam-${k}@realschool.test`, "Password1", { ip: ip() }, "superadmin"), /Invalid email or password/, "student refused on the Super Admin page");
    ok((await AUTH.login(`sam-${k}@realschool.test`, "Password1", { ip: ip() })).user.id === s1.id, "student signs in normally");
    await rejects(AUTH.login(boss.email, "Wrong1234", { ip: ip() }, "superadmin"), /Invalid email or password/, "wrong password refused");
    await asPlatform((tx) => tx.user.update({ where: { id: boss.id }, data: { isSuperAdmin: false, status: "DISABLED" } }));
  });

  await step("Student sign-up: phone + parent's phone; with email set up, a 6-digit code must be confirmed", async () => {
    eq(normalizeIndianPhone("+91 98765-43210"), "+919876543210"); eq(normalizeIndianPhone("09876543210"), "+919876543210");
    eq(normalizeIndianPhone("12345"), null); eq(normalizeIndianPhone("5876543210"), null, "Indian mobiles start 6–9");
    const base = { name: "Oli Otp", email: `oli-${k}@realschool.test`, phone: "98765 43210", parentPhone: "+91 91234 56789", password: "Password1" };
    await rejects(SS.startStudentSignup({ ...base, parentPhone: "123" }, { ip: ip() }), /Indian mobile/, "bad parent phone");
    await rejects(SS.startStudentSignup({ ...base, email: `sam-${k}@realschool.test` }, { ip: ip() }), /already exists/, "taken email");

    // Without real email delivery (today's live setting) the account is created straight away.
    const direct = await SS.startStudentSignup({ ...base, email: `dee-${k}@realschool.test` }, { ip: ip() });
    ok(!direct.needsCode && direct.user.parentPhone === "+919123456789" && direct.user.phone === "+919876543210" && !direct.user.emailVerifiedAt, "direct sign-up stores both phones");

    // With Gmail SMTP set up: a code is emailed and the account only exists once it's confirmed.
    const env = { p: process.env.EMAIL_PROVIDER, h: process.env.SMTP_HOST };
    process.env.EMAIL_PROVIDER = "smtp"; process.env.SMTP_HOST = "smtp.test";
    const sent: { to: string; subject?: string | null; body: string }[] = [];
    setAdapterForTests("EMAIL", { name: "capture", send: async (m) => { sent.push(m); return { provider: "capture" }; } });
    const codeIn = () => /code is (\d{6})/.exec(sent[sent.length - 1].body)![1];
    try {
      const r = await SS.startStudentSignup(base, { ip: ip() });
      ok(r.needsCode, "code needed"); eq(sent.length, 1); eq(sent[0].to, base.email);
      eq(await prisma.user.count({ where: { email: base.email } }), 0, "no account before the code");
      eq(await withScope({ userId: s1.id }, (tx) => tx.signupCode.count()), 0, "pending sign-ups hidden from users (RLS)");
      const first = codeIn();
      const wrong = first === "000000" ? "111111" : "000000";
      await rejects(SS.verifyStudentSignup({ email: base.email, code: wrong }, { ip: ip() }), /4 tries left/, "wrong code counted");
      await SS.resendStudentCode(base.email, { ip: ip() });
      eq(sent.length, 2, "new code sent");
      const second = codeIn();
      if (second !== first) await rejects(SS.verifyStudentSignup({ email: base.email, code: first }, { ip: ip() }), /isn't right/, "old code stops working");
      for (let n = 0; n < 4; n++) await SS.verifyStudentSignup({ email: base.email, code: wrong }, { ip: ip() }).catch(() => {});
      await rejects(SS.verifyStudentSignup({ email: base.email, code: second }, { ip: ip() }), /Too many wrong tries/, "locked after 5 wrong tries");
      await SS.resendStudentCode(base.email, { ip: ip() });
      await asPlatform((tx) => tx.signupCode.update({ where: { email: base.email }, data: { expiresAt: new Date(Date.now() - 1000) } }));
      await rejects(SS.verifyStudentSignup({ email: base.email, code: codeIn() }, { ip: ip() }), /expired/, "expired code");
      await SS.resendStudentCode(base.email, { ip: ip() });
      const u = await SS.verifyStudentSignup({ email: base.email, code: codeIn() }, { ip: ip() });
      ok(u.emailVerifiedAt, "email confirmed"); eq(u.phone, "+919876543210"); eq(u.parentPhone, "+919123456789");
      eq(await asPlatform((tx) => tx.signupCode.count({ where: { email: base.email } })), 0, "pending row removed");
      await rejects(SS.verifyStudentSignup({ email: base.email, code: codeIn() }, { ip: ip() }), /sign-up form again/, "code can't be reused");
    } finally {
      setAdapterForTests("EMAIL", null);
      if (env.p === undefined) delete process.env.EMAIL_PROVIDER; else process.env.EMAIL_PROVIDER = env.p;
      if (env.h === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = env.h;
    }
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

  await step("Common questions: teacher's Q&A is checked and saved on the post", async () => {
    const t = actor(teacher.user);
    const base = { title: "Kathak for beginners", subject: "Dance", body: "Eight Saturday sessions covering footwork, hastas and a short composition. No experience needed.", schedule: "Saturdays 10–11am from 6 Dec", mode: "IN_PERSON", location: "Studio 2, Indiranagar" };
    await rejects(M.upsertPost(t, postId, { ...base, faqs: "Do I need shoes?" }), /Q:/, "bad format refused");
    await rejects(M.upsertPost(t, postId, { ...base, faqs: "Q: Do I need shoes?" }), /Add an answer/, "answer required");
    await M.upsertPost(t, postId, { ...base, faqs: "Q: Do I need shoes?\nA: No, bare feet are fine.\nSocks are OK too.\n\nq: Is there a trial class?\na: Yes, the first class is a free trial." });
    const post = await asPlatform((tx) => tx.marketPost.findUniqueOrThrow({ where: { id: postId } }));
    const qs = readFaqs(post.faqs);
    eq(qs.length, 2, "two questions saved");
    eq(qs[0]!.a, "No, bare feet are fine.\nSocks are OK too.", "multi-line answer");
  });


  await step("Unpaid after the 7-day grace → subscription inactive; marking paid restores it", async () => {
    const q = await M.subscriptionFor(teacher.teacher.id);
    const old = new Date(Date.now() - 10 * 86_400_000);
    const end = new Date(old); end.setUTCMonth(end.getUTCMonth() + 1);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { periodStart: old, periodEnd: end } }));
    ok(!(await M.subscriptionFor(teacher.teacher.id)).active, "inactive after grace");
    await rejects(M.setSubscriptionStatus(actor(teacher.user), q.sub.id, "PAID"), /Super Admin/, "teacher can't mark own subscription paid");
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    ok((await M.subscriptionFor(teacher.teacher.id)).active, "active once paid");
  });

  await step("Joining a class: ₹100 due, all of it to the teacher (no platform share); no double charge", async () => {
    const r = await M.joinPost(actor(s1), postId);
    enrollmentId = r.enrollment.id;
    eq(r.enrollment.price, 10000); eq(r.enrollment.platformShare, 0); eq(r.enrollment.teacherShare, 10000); eq(r.enrollment.status, "DUE");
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
    const mine = await postSessions(s1.id, postId, ...range);
    eq(mine.length, 3, "joined student sees all 3");
    eq(mine[1]!.startsAt.toISOString(), new Date(Date.parse(inTwoHours) + 7 * 86_400_000).toISOString(), "one week apart");
    eq((await SE.calendarFor(actor(s1), "STUDENT", ...range)).filter((x) => x.postId === postId).length, 0, "old class sessions no longer shown in the calendar");
    eq((await postSessions(s2.id, postId, ...range)).length, 0, "student who didn't join sees nothing (RLS)");
    eq((await postSessions(teacher.user.id, postId, ...range)).length, 3, "teacher sees own sessions");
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
    eq((await postSessions(s1.id, postId, ...range)).filter((x) => x.status === "SCHEDULED").length, 2, "cancelled session marked as cancelled");
    await rejects(withScope({ userId: teacher.user.id }, (tx) => tx.classSession.update({ where: { id }, data: { status: "SCHEDULED" } })), /No record was found|Record to update not found|row-level security/, "direct writes blocked (RLS)");

    await asPlatform((tx) => tx.postEnrollment.update({ where: { id: enrollmentId }, data: { status: "REFUNDED" } }));
    eq((await postSessions(s1.id, postId, ...range)).length, 0, "refunded student loses access");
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
    eq((await postSessions(s2.id, p.id, ...range)).length, 0, "not in the class yet");
    await rejects(M.enrollStudent(actor(s1), p.id, { email: "x@example.com" }), /Teacher account required/, "students can't enrol others");
    await rejects(M.enrollStudent(t, p.id, { email: `nobody-${k}@example.com` }), /No Nexora Tutors account/, "unknown email");
    await rejects(M.enrollStudent(t, p.id, { email: teacher.user.email }), /own account/, "not yourself");
    const s2email = (await asPlatform((tx) => tx.user.findUniqueOrThrow({ where: { id: s2.id } }))).email;
    eq((await M.enrollStudent(t, p.id, { email: s2email.toUpperCase() })).name, "Nia Student", "added by email (any case)");
    await rejects(M.enrollStudent(t, p.id, { email: s2email }), /already in this class/, "no duplicates");
    eq((await postSessions(s2.id, p.id, ...range)).length, future.length, "added student sees every session");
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
    eq((await postSessions(s2.id, p.id, ...range)).length, 0, "removed student loses the sessions");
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
    eq(bal.earned, 0); eq(bal.pending, 10000);
    await rejects(M.setEnrollmentStatus(actor(s1), enrollmentId, "PAID"), /Super Admin/, "non-admin");
    await M.setEnrollmentStatus(actor(admin, true), enrollmentId, "PAID");
    await M.joinPost(actor(s2), postId).then((r) => M.setEnrollmentStatus(actor(admin, true), r.enrollment.id, "PAID"));
    bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.earned, 20000, "2 × ₹100");
    await rejects(M.recordPayout(actor(admin, true), teacher.teacher.id, { amount: 250 }), /exceeds/, "over balance");
    await M.recordPayout(actor(admin, true), teacher.teacher.id, { amount: 100, method: "UPI", reference: "UTR123" });
    bal = await asPlatform((tx) => M.teacherBalance(tx, teacher.teacher.id));
    eq(bal.paidOut, 10000); eq(bal.balance, 10000, "₹200 − ₹100");
  });

  await step("A new month starts automatically when the period ends", async () => {
    const q = await M.subscriptionFor(teacher.teacher.id);
    const start = new Date(Date.now() - 40 * 86_400_000), end = new Date(Date.now() - 9 * 86_400_000);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: q.sub.id }, data: { periodStart: start, periodEnd: end } }));
    const next = await M.subscriptionFor(teacher.teacher.id);
    ok(next.sub.id !== q.sub.id && next.sub.status === "DUE", "fresh period");
    ok(next.sub.periodStart <= new Date() && next.sub.periodEnd > new Date(), "covers today");
  });

  await step("Yearly plan: ₹2,000 for 12 months", async () => {
    const y = await M.registerTeacher({ name: `Yash Yearly ${k}`, email: `yash-${k}@realschool.test`, password: "Password1", plan: "YEARLY" }, { ip: ip() });
    const q = await M.subscriptionFor(y.teacher.id);
    eq(q.sub.interval, "YEARLY"); eq(q.sub.amount, 200000, "₹2,000");
    const months = Math.round((q.sub.periodEnd.getTime() - q.sub.periodStart.getTime()) / (30.4 * 86_400_000));
    eq(months, 12, "12-month period");
    await PAY.setTeacherQr(actor(y.user), { paymentQrUrl: "/api/files/img/2026/12/abcdef.png" });
  });

  await step("Teacher switches plan: unpaid period switches now, paid period at renewal", async () => {
    const r1 = await M.setBillingInterval(actor(teacher.user), "YEARLY");
    let q = await M.subscriptionFor(teacher.teacher.id);
    ok(r1.switchedNow, "switched now"); eq(q.sub.interval, "YEARLY"); eq(q.sub.amount, 200000);
    await M.setSubscriptionStatus(actor(admin, true), q.sub.id, "PAID");
    const r2 = await M.setBillingInterval(actor(teacher.user), "MONTHLY");
    q = await M.subscriptionFor(teacher.teacher.id);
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
    const q = await M.subscriptionFor(referred.teacher.id);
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
    const old = await M.subscriptionFor(referred.teacher.id);
    const start = new Date(Date.now() - 40 * 86_400_000), end = new Date(Date.now() - 9 * 86_400_000);
    await asPlatform((tx) => tx.teacherSubscription.update({ where: { id: old.sub.id }, data: { periodStart: start, periodEnd: end } }));
    const q = await M.subscriptionFor(referred.teacher.id);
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
    let sub = (await M.subscriptionFor(t2.teacher.id)).sub;
    eq(sub.status, "DUE", "not active until approved"); ok(sub.proofSubmittedAt, "awaiting approval"); eq(sub.interval, "YEARLY");

    await rejects(PAY.reviewSubscriptionProof(ta, sub.id, true), /Super Admin/, "teacher can't approve");
    await rejects(PAY.reviewSubscriptionProof(actor(admin, true), sub.id, false, ""), /why/, "rejecting needs a reason");
    await PAY.reviewSubscriptionProof(actor(admin, true), sub.id, false, "Amount didn't match");
    sub = (await M.subscriptionFor(t2.teacher.id)).sub;
    eq(sub.status, "DUE"); eq(sub.proofSubmittedAt, null); eq(sub.reviewNote, "Amount didn't match");
    await rejects(PAY.reviewSubscriptionProof(actor(admin, true), sub.id, true), /no payment waiting/, "nothing to approve");

    await PAY.submitSubscriptionProof(ta, { plan: "YEARLY", proofUrl: await proof(t2.user.id) });
    const ok1 = await PAY.reviewSubscriptionProof(actor(admin, true), sub.id, true);
    eq(ok1.commission, 40000, "affiliate earns 20% of ₹2,000");
    sub = (await M.subscriptionFor(t2.teacher.id)).sub;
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
    eq(bal0.balance - bal1.balance, 0, "no platform share to deduct");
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

  await step("Teacher profile: subjects, boards, batch size and weekly slots — public, and only the teacher can change them", async () => {
    const t = actor(teacher.user);
    eq(TU.profileGaps({ subjects: [], boards: [], grades: [], batchSize: null }, 0).join(","), "subjects,classes,boards,batch size,time slots", "gaps listed");
    await rejects(TU.updateTeaching(t, { subjects: ["Maths"], boards: ["CBSE"], grades: ["13"] }), /classes from 1 to 12/, "class must be 1–12");
    await rejects(TU.updateTeaching(actor(s1), { subjects: ["Maths"] }), /Teacher account required/, "students can't");
    await rejects(TU.updateTeaching(t, { subjects: ["Astrology"], boards: [] }), /from the list/, "subject must be on the list");
    await rejects(TU.updateTeaching(t, { subjects: ["Maths"], boards: ["Oxford"] }), /from the list/, "board must be on the list");
    await rejects(TU.updateTeaching(t, { subjects: ["Maths"], boards: ["CBSE"], batchSize: 0 }), /1 to 100/, "batch size at least 1");
    await rejects(TU.updateTeaching(t, { subjects: ["Maths"], boards: ["CBSE"], batchSize: 101 }), /1 to 100/, "batch size at most 100");
    const saved = await TU.updateTeaching(t, { subjects: ["Maths", "Science", "Dance"], boards: ["CBSE", "ICSE"], grades: ["9", "8", "8"], batchSize: "8" });
    eq(saved.grades.join(), "8,9", "classes saved, sorted, no duplicates");
    eq(saved.subjects.join(), "Maths,Science,Dance", "list subjects + the teacher's older subject kept");
    eq(saved.boards.join(), "CBSE,ICSE"); eq(saved.batchSize, 8);
    eq((await TU.updateTeaching(t, { subjects: ["Maths"], boards: ["CBSE"], batchSize: "" })).batchSize, null, "batch size can be cleared");
    await rejects(TU.updateTeaching(t, { subjects: ["Maths", "Dance"], boards: [] }), /from the list/, "an older subject can't be re-added once removed");
    await TU.updateTeaching(t, { subjects: ["Maths", "Science"], boards: ["CBSE", "ICSE"], grades: [8, 9], batchSize: 8 });

    await rejects(TU.setTeacherSlots(actor(s1), { slots: [] }), /Teacher account required/, "students can't set slots");
    await rejects(TU.setTeacherSlots(t, { slots: [{ weekday: 1, startHour: 5 }] }), /between 6 am and midnight/, "outside the allowed hours");
    await rejects(TU.setTeacherSlots(t, { slots: [{ weekday: 7, startHour: 17 }] }), /aren't valid/, "bad weekday");
    eq((await TU.setTeacherSlots(t, { slots: [{ weekday: 1, startHour: 17 }, { weekday: 1, startHour: 17 }, { weekday: 3, startHour: 17 }, { weekday: 6, startHour: 10 }] })).count, 3, "duplicates ignored");
    eq((await TU.setTeacherSlots(t, { slots: [{ weekday: 1, startHour: 17 }, { weekday: 3, startHour: 17 }] })).count, 2, "saving replaces the old slots");
    eq((await TU.teacherSlots(teacher.teacher.id)).map((x) => `${x.weekday}-${x.startHour}`).join(), "1-17,3-17");
    eq(await withScope({ userId: s1.id }, (tx) => tx.teacherSlot.count({ where: { teacherId: teacher.teacher.id } })), 2, "students can read availability (RLS)");
    await rejects(withScope({ userId: teacher.user.id }, (tx) => tx.teacherSlot.create({ data: { teacherId: teacher.teacher.id, teacherUserId: teacher.user.id, weekday: 2, startHour: 9 } })), /row-level security/, "direct writes blocked (RLS)");
    const pub = await TU.publicTeacher(teacher.teacher.slug);
    eq(pub.boards.join(), "CBSE,ICSE"); eq(pub.batchSize, 8); eq(pub.slots.length, 2, "public page shows slots");
    eq(TU.profileGaps(pub, pub.slots.length).length, 0, "profile complete");

    await rejects(TU.setSubjectList(t, { subjects: "Maths" }), /Super Admin/, "only the Super Admin edits the subject list");
    await rejects(TU.setSubjectList(actor(admin, true), { subjects: " \n , " }), /at least one/, "list can't be empty");
    eq((await TU.setSubjectList(actor(admin, true), { subjects: "Maths\nmaths\nSanskrit, Music" })).join(), "Maths,Sanskrit,Music", "de-duplicated");
    eq((await TU.updateTeaching(t, { subjects: ["Sanskrit"], boards: ["CBSE"], batchSize: 8 })).subjects.join(), "Sanskrit", "new subject usable");
    await asPlatform((tx) => tx.platformSetting.delete({ where: { key: "subjects" } }));
    eq((await TU.subjectList()).length, 11, "default list when not set");
  });

  await step("Demos: student picks one subject, board and time; sees up to 5 matching teachers; 3 demos counted after they happen", async () => {
    // Weekly IST slot maths (Thu 17 Dec 2026, 3:30 pm IST).
    const thu = new Date("2026-12-17T10:00:00Z");
    eq(nextSlotStart(4, 18, thu).toISOString(), "2026-12-17T12:30:00.000Z", "today 6 pm IST");
    eq(nextSlotStart(4, 17, thu).toISOString(), "2026-12-17T11:30:00.000Z", "today 5 pm IST (no minimum notice)");
    eq(nextSlotStart(4, 15, thu).toISOString(), "2026-12-17T09:30:00.000Z", "today's 3 pm class started 30 min ago → still bookable");
    eq(nextSlotStart(4, 14, thu).toISOString(), "2026-12-24T08:30:00.000Z", "today's 2 pm class nearly over → next week");
    eq(nextSlotStart(5, 6, thu).toISOString(), "2026-12-18T00:30:00.000Z", "Fri 6 am IST");
    eq(nextSlotStart(4, 23, thu).toISOString(), "2026-12-17T17:30:00.000Z", "11 pm–12 am slot today");
    eq((await TU.setTeacherSlots(actor((await M.registerTeacher({ name: "Night Owl", email: `owl-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user), { slots: [{ weekday: 4, startHour: 22 }, { weekday: 4, startHour: 23 }] })).count, 2, "10–11 pm and 11 pm–12 am slots can be offered");

    // Earlier test runs leave matching teachers behind in the local database: take them out of the search.
    const oldIds = (await prisma.user.findMany({ where: { email: { contains: "-demo-" }, NOT: { email: { contains: `-demo-${k}@` } } }, select: { id: true } })).map((u) => u.id);
    await asPlatform((tx) => tx.teacherSlot.deleteMany({ where: { teacherUserId: { in: oldIds } } }));
    const mk = async (n: string, opts: { subjects?: string[]; boards?: string[]; grades?: number[]; batchSize?: number; slots?: { weekday: number; startHour: number }[] } = {}) => {
      const r = await M.registerTeacher({ name: `${n} Demo ${k}`, email: `${n.toLowerCase()}-demo-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
      await TU.updateTeaching(actor(r.user), { subjects: opts.subjects ?? ["Physics"], boards: opts.boards ?? ["CBSE", "ICSE"], grades: opts.grades ?? [8, 9, 10], batchSize: opts.batchSize ?? 5 });
      await TU.setTeacherSlots(actor(r.user), { slots: opts.slots ?? [{ weekday: 1, startHour: 17 }, { weekday: 3, startHour: 17 }] });
      return r;
    };
    const tA = await mk("Asha"), tB = await mk("Bela", { batchSize: 1 }), tC = await mk("Chet"), tD = await mk("Dev"), tE = await mk("Esha"), tF = await mk("Farah");
    const wrongBoard = await mk("Gita", { boards: ["IB"] }), wrongTime = await mk("Hari", { slots: [{ weekday: 1, startHour: 18 }] }), wrongSubject = await mk("Isha", { subjects: ["Chemistry"] }), wrongGrade = await mk("Jai", { grades: [11, 12] });
    const stu = (await M.registerLearner({ name: "Dia Demo", email: `dia-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const stu2 = (await M.registerLearner({ name: "Eli Demo", email: `eli-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const me = actor(stu);

    eq((await DM.matchingTeachers(stu.id)).pref, null, "nothing chosen yet");
    await rejects(DM.bookDemo(me, { teacherId: tA.teacher.id }), /Choose your subject/, "must choose first");
    await rejects(DM.setStudentPreference(me, { subject: "Physics", board: "CBSE", weekday: 1, startHour: 17 }), /class/, "class required");
    await rejects(DM.setStudentPreference(me, { subject: "Physics", board: "CBSE", grade: 13, weekday: 1, startHour: 17 }), /class/, "class 1–12");
    await rejects(DM.setStudentPreference(me, { subject: "Physics", board: "Oxford", grade: 8, weekday: 1, startHour: 17 }), /board/, "board from the list");
    await rejects(DM.setStudentPreference(me, { subject: "Astrology", board: "CBSE", grade: 8, weekday: 1, startHour: 17 }), /subject from the list/, "subject from the list");
    await rejects(DM.setStudentPreference(me, { subject: "Physics", board: "CBSE", grade: 8, weekday: 1, startHour: 5 }), /6 am and midnight/, "time range");
    const phys = await DM.setStudentPreference(me, { subject: "physics", board: "CBSE", grade: 8, weekday: 1, startHour: 17 });
    eq(phys.subject, "Physics"); eq(phys.feeStatus, "DUE", "new subject starts unpaid"); eq(phys.feeAmount, 9900, "₹99 for its demos");
    await rejects(DM.setStudentPreference(me, { id: phys.id, subject: "Maths", board: "CBSE", grade: 8, weekday: 1, startHour: 17 }), /can't be changed/, "subject of a request is fixed");
    await rejects(DM.setStudentPreference(me, { subject: "Physics", board: "CBSE", grade: 8, weekday: 2, startHour: 17 }), /already added Physics/, "same subject twice");
    await rejects(DM.setStudentPreference(me, { subject: "Maths", board: "CBSE", grade: 8, weekday: 1, startHour: 17 }), /Physics is already at/, "each subject needs its own time");
    await rejects(DM.setStudentPreference(me, { subject: "Maths", board: "CBSE", grade: 8, weekday: 2, startHour: 17 }), /Monday to Friday/, "same hour on another day also clashes (classes run Mon–Fri)");
    const maths = await DM.setStudentPreference(me, { subject: "Maths", board: "CBSE", grade: 8, weekday: 2, startHour: 18 });
    eq((await DM.studentRequests(stu.id)).map((r) => r.subject).join(), "Physics,Maths", "a new subject is a new request");
    eq((await DM.setStudentPreference(me, { id: phys.id, subject: "Physics", board: "ICSE", grade: 9, weekday: 3, startHour: 17 })).board, "ICSE", "board and time can change");
    await DM.setStudentPreference(me, { id: phys.id, subject: "Physics", board: "CBSE", grade: 8, weekday: 1, startHour: 17 });
    await rejects(withScope({ userId: stu.id }, (tx) => tx.studentPreference.update({ where: { id: phys.id }, data: { subject: "Maths" } })), /not found|row-level security/, "direct writes blocked (RLS)");

    // ₹99 per subject, paid to the platform QR; Super Admin approves before demos can be booked.
    await rejects(DM.bookDemo(me, { teacherId: tA.teacher.id, requestId: phys.id }), /Pay ₹99/, "demos need the ₹99 first");
    const shot = async (userId: string) => {
      const key = `proof/2026/12/${randomBytes(12).toString("hex")}.png`;
      await prisma.storedFile.create({ data: { key, contentType: "image/png", size: 4, data: new Uint8Array([1, 2, 3, 4]), uploadedById: userId } });
      return `/api/files/${key}`;
    };
    await rejects(DM.submitDemoFeeProof(me, phys.id, { proofUrl: await shot(stu2.id) }), /your own screenshot/i, "own screenshot only");
    await rejects(DM.submitDemoFeeProof(actor(stu2), phys.id, { proofUrl: await shot(stu2.id) }), /not found/, "other students can't pay for it");
    await DM.submitDemoFeeProof(me, phys.id, { proofUrl: await shot(stu.id), proofRef: "123456789012" });
    ok(await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: admin.id, subject: { contains: "Demo payment to approve" } } })) > 0, "admin told");
    await rejects(DM.bookDemo(me, { teacherId: tA.teacher.id, requestId: phys.id }), /waiting for approval/, "still waiting");
    await rejects(DM.reviewDemoFee(me, phys.id, true), /Super Admin/, "student can't approve");
    await rejects(DM.reviewDemoFee(actor(admin, true), phys.id, false, ""), /why/, "rejecting needs a reason");
    await DM.reviewDemoFee(actor(admin, true), phys.id, false, "No payment found");
    eq((await DM.studentPreference(stu.id, phys.id))?.feeReviewNote, "No payment found", "reason shown to the student");
    await DM.submitDemoFeeProof(me, phys.id, { proofUrl: await shot(stu.id) });
    await DM.reviewDemoFee(actor(admin, true), phys.id, true);
    eq((await DM.studentPreference(stu.id, phys.id))?.feeStatus, "PAID", "approved");
    await rejects(DM.submitDemoFeeProof(me, phys.id, { proofUrl: await shot(stu.id) }), /already paid/, "can't pay twice");
    eq((await DM.studentPreference(stu.id, maths.id))?.feeStatus, "DUE", "each subject is paid separately");

    const m1 = await DM.matchingTeachers(stu.id);
    const ours = new Set([tA, tB, tC, tD, tE, tF].map((t) => t.teacher.id));
    eq(m1.teachers.length, 5, "up to 5 shown");
    ok(m1.teachers.every((t) => ours.has(t.id)), "only matching teachers (board, time, subject)");
    ok(![wrongBoard, wrongTime, wrongSubject, wrongGrade].some((t) => m1.teachers.some((x) => x.id === t.teacher.id)), "non-matching excluded");
    eq((await DM.matchingTeachers(stu.id)).teachers.map((t) => t.id).join(), m1.teachers.map((t) => t.id).join(), "same order all day");
    const first = nextSlotStart(1, 17);
    ok(m1.teachers.every((t) => t.nextStart?.getTime() === first.getTime()), "next demo time is the student's slot");

    // Booking: each demo lands in a different week; batch size is respected.
    const p2 = await DM.setStudentPreference(actor(stu2), { subject: "Physics", board: "CBSE", grade: 8, weekday: 1, startHour: 17 });
    await asPlatform((tx) => tx.studentPreference.update({ where: { id: p2.id }, data: { feeStatus: "PAID" } }));
    await DM.bookDemo(actor(stu2), { teacherId: tB.teacher.id }); // fills Bela's 1 place this week
    const m2 = await DM.matchingTeachers(stu.id);
    ok(!m2.teachers.some((t) => t.id === tB.teacher.id), "teacher booked on that day and time is replaced…");
    eq(m2.teachers.length, 5, "…by the next teacher free then");
    ok(m2.teachers.every((t) => t.nextStart?.getTime() === first.getTime()), "all shown teachers are free on the student's day");
    const b1 = await DM.bookDemo(me, { teacherId: tA.teacher.id });
    eq(b1.startsAt.getTime(), first.getTime(), "first demo this week");
    const m3 = await DM.matchingTeachers(stu.id);
    ok(m3.teachers[0]?.id === tA.teacher.id && m3.teachers[0]?.demo === "upcoming", "booked teacher stays listed first");
    eq(m3.teachers.filter((t) => t.demo === "none").length, 5, "…and 5 new teachers are still shown for the demos left");
    await rejects(DM.bookDemo(me, { teacherId: tA.teacher.id }), /already have a demo with this teacher/, "one demo per teacher");
    await rejects(DM.bookDemo(me, { teacherId: wrongBoard.teacher.id }), /isn't available/, "non-matching teacher");
    const b2 = await DM.bookDemo(me, { teacherId: tB.teacher.id });
    eq(b2.startsAt.getTime(), first.getTime() + 7 * 86_400_000, "Bela full this week + no clash → next week");
    const b3 = await DM.bookDemo(me, { teacherId: tC.teacher.id });
    eq(b3.startsAt.getTime(), first.getTime() + 14 * 86_400_000, "third demo two weeks on");
    let sum = await DM.demoSummary(stu.id);
    eq(sum.left, 3, "nothing counted before it happens"); eq(sum.upcoming.length, 3); eq(sum.canBook, false);
    await rejects(DM.bookDemo(me, { teacherId: tD.teacher.id }), /3 demos booked/, "max 3");

    // Cancelling before the start gives the demo back; the teacher can cancel too.
    await rejects(DM.cancelDemo(actor(stu2), b3.id), /not found/, "other students can't cancel");
    await DM.cancelDemo(me, b3.id);
    const b4 = await DM.bookDemo(me, { teacherId: tD.teacher.id });
    eq(b4.startsAt.getTime(), first.getTime() + 14 * 86_400_000, "freed week reused");
    await DM.cancelDemo(actor(tD.user), b4.id);
    eq((await DM.teacherDemos(actor(tD.user))).past[0]?.cancelledBy, "TEACHER");
    eq(await asPlatform((tx) => tx.notification.count({ where: { recipientUserId: stu.id, channel: "IN_APP", subject: "Demo class cancelled" } })), 1, "student told");
    const b5 = await DM.bookDemo(me, { teacherId: tE.teacher.id });

    // RLS: the student and the teacher see the booking; others don't; nobody writes directly.
    eq(await withScope({ userId: stu2.id }, (tx) => tx.demoBooking.count({ where: { id: b1.id } })), 0, "hidden from other students");
    eq(await withScope({ userId: tA.user.id }, (tx) => tx.demoBooking.count({ where: { id: b1.id } })), 1, "teacher sees it");
    eq(await withScope({ userId: tB.user.id }, (tx) => tx.demoBooking.count({ where: { id: b1.id } })), 0, "other teachers don't");
    await rejects(withScope({ userId: stu.id }, (tx) => tx.demoBooking.create({ data: { studentUserId: stu.id, teacherId: tF.teacher.id, teacherUserId: tF.user.id, subject: "Physics", board: "CBSE", startsAt: new Date(), roomCode: `x${k}` } })), /row-level security/, "direct booking blocked (RLS)");
    eq((await DM.teacherDemos(actor(tA.user))).upcoming.length, 1, "on the teacher's dashboard");

    // Joining: from 5 min before, for the student and the teacher.
    const j0 = await DM.joinDemo(me, b1.id, new Date(first.getTime() - 30 * 60_000));
    ok(!j0.ok && j0.reason === "early", "student too early");
    ok(!(await DM.joinDemo(actor(tA.user), b1.id, new Date(first.getTime() - 10 * 60_000))).ok, "teacher: not 10 min before either");
    const jt = await DM.joinDemo(actor(tA.user), b1.id, new Date(first.getTime() - 5 * 60_000));
    ok(jt.ok && jt.url.includes("NexoraTutors-demo-"), "teacher: from 5 min before");
    ok(!(await DM.joinDemo(me, b1.id, new Date(first.getTime() - 10 * 60_000))).ok, "student: not 10 min before");
    ok((await DM.joinDemo(me, b1.id, new Date(first.getTime() - 5 * 60_000))).ok, "student: from 5 min before");
    ok((await DM.joinDemo(me, b1.id, first)).ok, "student joins at the start");
    // Same-day booking after the class has started: lands in today's slot and can be joined straight away.
    const late = new Date(first.getTime() + 20 * 60_000);
    const stu3 = (await M.registerLearner({ name: "Fay Demo", email: `fay-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
    const p3 = await DM.setStudentPreference(actor(stu3), { subject: "Physics", board: "CBSE", grade: 8, weekday: 1, startHour: 17 });
    await asPlatform((tx) => tx.studentPreference.update({ where: { id: p3.id }, data: { feeStatus: "PAID" } }));
    const bl = await DM.bookDemo(actor(stu3), { teacherId: tC.teacher.id }, late);
    eq(bl.startsAt.getTime(), first.getTime(), "booked 20 min after the start → today's class");
    ok((await DM.joinDemo(actor(stu3), bl.id, late)).ok, "and can join it at once");
    await DM.cancelDemo(actor(stu3), bl.id);
    await rejects(DM.joinDemo(actor(stu2), b1.id, first), /not found/, "strangers can't join");

    // Nexora class room (Daily.co): private room per demo, ends at 45 min, recorded once a student joins.
    ok(!(await DM.joinDemo(me, b1.id, new Date(first.getTime() + 45 * 60_000))).ok, "demo closed at 45 minutes");
    ok((await DM.joinDemo(me, b1.id, new Date(first.getTime() + 44 * 60_000))).ok, "still open at 44 minutes");
    const calls: { path: string; body: any }[] = [];
    const recs: { id: string; room_name: string; start_ts: number; duration: number; status: string }[] = [];
    VD.setDailyForTests(async (url, init) => {
      const path = String(url).replace("https://api.daily.co/v1", "");
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ path, body });
      const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
      if (path === "/rooms" && init?.method === "POST") return calls.filter((c) => c.path === "/rooms" && c.body?.name === body.name).length > 1 ? json({ info: "a room named that already exists" }, 400) : json({ url: `https://nexora.daily.co/${body.name}` });
      if (path.startsWith("/rooms/")) return json({ url: `https://nexora.daily.co/${path.slice(7)}` });
      if (path === "/meeting-tokens") return json({ token: `tok-${body.properties.user_name}` });
      if (path.startsWith("/recordings?")) return json({ data: recs });
      if (/^\/recordings\/[^/]+$/.test(path)) { const r = recs.find((x) => x.id === path.slice(12)); return r ? json(r) : json({ error: "not-found" }, 404); }
      if (path.endsWith("/access-link")) return json({ download_link: `https://dl.example/${path.split("/")[2]}` });
      return json({}, 404);
    });
    const vs = await DM.joinDemo({ ...me, name: "Dia Demo" }, b1.id, first);
    ok(vs.ok && "room" in vs && !!vs.room && vs.room.url.endsWith(VD.demoRoomName(b1.id)) && vs.room.token === "tok-Dia Demo", "student gets the Nexora room and a pass");
    const room = calls.find((c) => c.path === "/rooms")!.body;
    eq(room.privacy, "private", "private room");
    eq(room.properties.exp * 1000, first.getTime() + 45 * 60_000, "room closes itself at 45 minutes");
    ok(room.properties.eject_at_room_exp && room.properties.enable_recording === "cloud", "everyone removed at the end; cloud recording on");
    const stuTok = calls.find((c) => c.path === "/meeting-tokens")!.body.properties;
    ok(stuTok.start_cloud_recording === true && stuTok.is_owner === false && stuTok.exp * 1000 === first.getTime() + 45 * 60_000, "student pass starts the recording and ends with the demo");
    const vt = await DM.joinDemo({ ...actor(tA.user), name: "Asha" }, b1.id, new Date(first.getTime() - 5 * 60_000));
    ok(vt.ok && "room" in vt && !!vt.room, "teacher opens the same room 5 min early (existing room reused)");
    eq(room.properties.nbf * 1000, first.getTime() - 5 * 60_000, "room opens 5 minutes before");
    const tTok = calls.filter((c) => c.path === "/meeting-tokens").at(-1)!.body.properties;
    ok(tTok.is_owner === true && tTok.start_cloud_recording === false && tTok.user_name === "Asha (teacher)", "teacher pass: room owner, doesn't record an empty room");
    recs.push({ id: "rec-demo-1", room_name: VD.demoRoomName(b1.id), start_ts: Math.floor(first.getTime() / 1000), duration: 2700, status: "finished" });
    recs.push({ id: "rec-other", room_name: "nt-demo-someone-else", start_ts: 0, duration: 60, status: "finished" });
    const after = new Date(first.getTime() + 2 * 3_600_000); // recordings list only past classes
    {
      const mineRecs = await REC.recordingsFor({ userId: stu.id, as: "STUDENT" }, after);
      ok(mineRecs.enabled && mineRecs.rows.length === 1 && mineRecs.rows[0]!.id === "rec-demo-1" && mineRecs.rows[0]!.minutes === 45, "student sees only their own recording");
      eq((await REC.recordingsFor({ userId: tA.user.id, as: "TEACHER" }, after)).rows.map((r) => r.id).join(), "rec-demo-1", "teacher sees it");
      eq((await REC.recordingsFor({ userId: tB.user.id, as: "TEACHER" }, after)).rows.length, 0, "other teachers don't");
      eq(await REC.recordingLinkFor({ userId: stu.id, as: "MEMBER" }, "rec-demo-1", after), "https://dl.example/rec-demo-1", "student can watch");
      eq(await REC.recordingLinkFor({ userId: stu2.id, as: "MEMBER" }, "rec-demo-1", after), null, "other students can't");
      eq(await REC.recordingLinkFor({ userId: admin.id, as: "ADMIN" }, "rec-other", after), "https://dl.example/rec-other", "Super Admin can watch any");
    }
    VD.setDailyForTests(null);

    // The teacher's own Zoom link is used for all their classes; empty = built-in room.
    await rejects(TU.updateMeetingLink(actor(tA.user), { meetingUrl: "http://zoom.us/j/1" }), /https/, "https only");
    const zoom = `https://us05web.zoom.us/j/${k.replace(/\D/g, "").padEnd(10, "1")}`;
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: zoom });
    const jz = await DM.joinDemo(me, b1.id, first);
    ok(jz.ok && jz.url === zoom, "demo Join opens the teacher's Zoom link");
    ok(!(await DM.joinDemo(me, b1.id, new Date(first.getTime() - 10 * 60_000))).ok, "Zoom link still hidden before 5 min");
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: "" });
    ok((await DM.joinDemo(me, b1.id, first)).ok && (await DM.joinDemo(me, b1.id, first) as { url: string }).url.includes("NexoraTutors-demo-"), "no link → built-in room");

    // A meeting link for one day and time slot wins over everything else for demos and classes in that slot.
    await rejects(TU.setSlotLink(actor(tA.user), { weekday: 1, startHour: 17, meetingUrl: "http://meet.example/x" }), /https/, "slot link: https only");
    await rejects(TU.setSlotLink(actor(tA.user), { weekday: 2, startHour: 9, meetingUrl: "https://meet.example/x" }), /Tick this time slot/, "only for the teacher's own slots");
    await rejects(TU.setSlotLink(actor(stu), { weekday: 1, startHour: 17, meetingUrl: "https://meet.example/x" }), /Teacher account required/, "students can't set links");
    const monLink = "https://meet.google.com/abc-mond-ayx";
    await TU.setSlotLink(actor(tA.user), { weekday: 1, startHour: 17, meetingUrl: monLink });
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: zoom });
    const js = await DM.joinDemo(me, b1.id, first);
    ok(js.ok && js.url === monLink, "Join opens the Mon 5 pm slot's own link (before the general Zoom link)");
    ok((await SE.calendarFor(me, "STUDENT", new Date(first.getTime() - 3600_000), new Date(first.getTime() + 3600_000))).find((x) => x.id === b1.id)?.external === true, "calendar marks it as an outside link");
    await TU.setTeacherSlots(actor(tA.user), { slots: [{ weekday: 1, startHour: 17 }, { weekday: 3, startHour: 17 }, { weekday: 5, startHour: 17 }] });
    eq((await TU.teacherSlotLinks(tA.teacher.id)).find((x) => x.weekday === 1)?.meetingUrl, monLink, "link kept when the slots are saved again");
    eq((await TU.publicTeacher(tA.teacher.slug)).slots.some((x) => "meetingUrl" in x), false, "links aren't on the public teacher page");
    await TU.setSlotLink(actor(tA.user), { weekday: 1, startHour: 17, meetingUrl: "" });
    ok(((await DM.joinDemo(me, b1.id, first)) as { url: string }).url === zoom, "cleared → back to the general link");
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: "" });
    await TU.setTeacherSlots(actor(tA.user), { slots: [{ weekday: 1, startHour: 17 }, { weekday: 3, startHour: 17 }] });

    // Demos are in both calendars; Start class / Join go through the demo's join page.
    const span = [new Date(first.getTime() - 86_400_000), new Date(first.getTime() + 86_400_000)] as const;
    const tCal = (await SE.calendarFor(actor(tA.user), "TEACHER", ...span)).find((x) => x.id === b1.id);
    ok(tCal?.kind === "demo" && tCal.joinHref === `/meet/demo/${b1.id}` && tCal.earlyMin === 5 && tCal.classTitle.includes(stu.name), "demo in the teacher's calendar with the student's name, Start class 5 min before");
    const sCal = (await SE.calendarFor(me, "STUDENT", ...span)).find((x) => x.id === b1.id);
    ok(sCal?.kind === "demo" && sCal.earlyMin === 5, "demo in the student's calendar, Join 5 min before");
    eq((await SE.calendarFor(actor(stu2), "STUDENT", ...span)).some((x) => x.id === b1.id), false, "not in other students' calendars");

    // Counted automatically after each demo's hour: 3 → 2 → 1 → none.
    const at = (weeks: number, extraMin: number) => new Date(first.getTime() + weeks * 7 * 86_400_000 + extraMin * 60_000);
    eq((await DM.demoSummary(stu.id, phys.id, at(0, 30))).left, 3, "during the first demo");
    eq((await DM.demoSummary(stu.id, phys.id, at(0, 61))).left, 2, "2 left after the first");
    eq((await DM.demoSummary(stu.id, phys.id, at(1, 61))).left, 1, "1 left after the second");
    sum = await DM.demoSummary(stu.id, phys.id, at(2, 61));
    eq(sum.left, 0, "none left after the third"); eq(sum.done.length, 3); eq(b5.startsAt.getTime(), at(2, 0).getTime());
    await rejects(DM.bookDemo(me, { teacherId: tF.teacher.id }, at(2, 61)), /used all 3/, "no more demos");
    await rejects(DM.cancelDemo(me, b5.id, at(2, 5)), /already started/, "can't cancel once started");
    const listed = await DM.matchingTeachers(stu.id);
    eq(listed.teachers.filter((t) => t.demo === "upcoming").length, 3, "booked teachers marked and listed first");
    ok(listed.teachers.slice(0, 3).every((t) => t.demo === "upcoming"), "booked first");
  });

  await step("After 3 demos the student chooses one teacher for good; weekly ₹100 classes, paid first, all to the teacher", async () => {
    const proofFor = async (userId: string) => {
      const key = `proof/2026/12/${randomBytes(12).toString("hex")}.png`;
      await prisma.storedFile.create({ data: { key, contentType: "image/png", size: 4, data: new Uint8Array([1, 2, 3, 4]), uploadedById: userId } });
      return `/api/files/${key}`;
    };
    const mkT = async (n: string, batchSize: number) => {
      const r = await M.registerTeacher({ name: `${n} Weekly ${k}`, email: `${n.toLowerCase()}-wk-${k}@realschool.test`, password: "Password1" }, { ip: ip() });
      await TU.updateTeaching(actor(r.user), { subjects: ["Biology"], boards: ["CBSE"], grades: [7, 8], batchSize });
      await TU.setTeacherSlots(actor(r.user), { slots: [{ weekday: 2, startHour: 18 }] });
      return r;
    };
    const tA = await mkT("Juhi", 5), tB = await mkT("Kiran", 1), tC = await mkT("Lata", 5), tX = await mkT("Mona", 5);
    const mkS = async (n: string) => {
      const u = (await M.registerLearner({ name: `${n} Weekly`, email: `${n.toLowerCase()}-wk-${k}@realschool.test`, password: "Password1" }, { ip: ip() })).user;
      await DM.setStudentPreference(actor(u), { subject: "Biology", board: "CBSE", grade: 8, weekday: 2, startHour: 18 });
      return u;
    };
    // Demos that already happened (inserted directly: booking always looks ahead).
    const pastDemo = (u: { id: string }, t: typeof tA, weeksAgo: number) => asPlatform((tx) => tx.demoBooking.create({ data: {
      studentUserId: u.id, teacherId: t.teacher.id, teacherUserId: t.user.id, subject: "Biology", board: "CBSE",
      startsAt: new Date(nextSlotStart(2, 18, new Date(), 0).getTime() - weeksAgo * 7 * 86_400_000), roomCode: randomBytes(9).toString("base64url"),
    } }));
    const nia = await mkS("Nina"), omar = await mkS("Omar"), pooja = await mkS("Pooja"), ravi = await mkS("Ravi");

    // Several subjects: each request has its own 3 demos, its own teacher and its own weekly time.
    await pastDemo(ravi, tA, 3); await pastDemo(ravi, tB, 2); await pastDemo(ravi, tC, 1);
    const bio = (await DM.studentPreference(ravi.id))!;
    eq((await MT.myTeacher(ravi.id, bio.id)).choices.length, 3, "3 Biology demos done");
    const rphys = await DM.setStudentPreference(actor(ravi), { subject: "Physics", board: "ICSE", grade: 8, weekday: 4, startHour: 16 });
    await asPlatform((tx) => tx.studentPreference.update({ where: { id: rphys.id }, data: { feeStatus: "PAID" } }));
    eq((await DM.demoSummary(ravi.id, rphys.id)).left, 3, "new subject, 3 new demos");
    eq((await DM.demoSummary(ravi.id, bio.id)).left, 0, "Biology demos still counted");
    eq((await MT.myTeacher(ravi.id, rphys.id)).choices.length, 0, "no teacher choice for the new subject yet");
    await rejects(DM.setStudentPreference(actor(ravi), { id: bio.id, subject: "Biology", board: "ICSE", grade: 8, weekday: 4, startHour: 15 }), /demos for this subject are done/, "finished subject keeps its time");
    const bioLink = await MT.chooseTeacher(actor(ravi), { teacherId: tC.teacher.id, requestId: bio.id });
    eq(bioLink.subject, "Biology");
    await rejects(MT.chooseTeacher(actor(ravi), { teacherId: tX.teacher.id, requestId: rphys.id }), /all 3 demo classes/, "Physics teacher only after its own 3 demos");
    for (const [t, w] of [[tA, 3], [tB, 2], [tX, 1]] as const) await asPlatform((tx) => tx.demoBooking.create({ data: {
      studentUserId: ravi.id, teacherId: t.teacher.id, teacherUserId: t.user.id, subject: "Physics", board: "ICSE",
      startsAt: new Date(nextSlotStart(4, 16, new Date(), 0).getTime() - w * 7 * 86_400_000), roomCode: randomBytes(9).toString("base64url"),
    } }));
    await MT.chooseTeacher(actor(ravi), { teacherId: tX.teacher.id, requestId: rphys.id });
    eq(await asPlatform((tx) => tx.studentTeacher.count({ where: { studentUserId: ravi.id } })), 2, "a teacher for each subject");
    eq((await MT.myTeacher(ravi.id, rphys.id)).link?.teacherId, tX.teacher.id, "Physics teacher shown under Physics");
    eq((await MT.myTeacher(ravi.id, bio.id)).link?.teacherId, tC.teacher.id, "Biology teacher under Biology");

    await pastDemo(nia, tA, 3); await pastDemo(nia, tB, 2);
    eq((await MT.myTeacher(nia.id)).choices.length, 0, "no choice before all 3 demos");
    await rejects(MT.chooseTeacher(actor(nia), { teacherId: tA.teacher.id }), /all 3 demo classes/, "only after all 3");
    await pastDemo(nia, tC, 1);
    const view = await MT.myTeacher(nia.id);
    eq(view.choices.map((c) => c.id).sort().join(), [tA, tB, tC].map((t) => t.teacher.id).sort().join(), "choose from the 3 demo teachers");
    await rejects(MT.chooseTeacher(actor(nia), { teacherId: tX.teacher.id }), /had a demo with/, "not a demo teacher");

    // Kiran's batch (size 1) fills up.
    await pastDemo(omar, tB, 3); await pastDemo(omar, tA, 2); await pastDemo(omar, tC, 1);
    await MT.chooseTeacher(actor(omar), { teacherId: tB.teacher.id });
    ok((await MT.myTeacher(nia.id)).choices.find((c) => c.id === tB.teacher.id)?.full, "shown as full");
    await rejects(MT.chooseTeacher(actor(nia), { teacherId: tB.teacher.id }), /batch at your time is full/, "batch size respected");

    const link = await MT.chooseTeacher(actor(nia), { teacherId: tA.teacher.id });
    await rejects(MT.chooseTeacher(actor(nia), { teacherId: tC.teacher.id }), /final/, "choice is final");
    const niaReq = (await DM.studentPreference(nia.id))!;
    await rejects(DM.setStudentPreference(actor(nia), { id: niaReq.id, subject: "Physics", board: "CBSE", grade: 8, weekday: 2, startHour: 18 }), /can't be changed/, "subject of a request is fixed");
    await rejects(DM.setStudentPreference(actor(nia), { id: niaReq.id, subject: "Biology", board: "CBSE", grade: 7, weekday: 2, startHour: 18 }), /can't be changed now/, "class, board and time fixed after choosing");
    let mine = await MT.myTeacher(nia.id);
    eq(mine.upcoming.length, MT.WEEKLY.weeksAhead * 5, "next 4 weeks of classes ready, 5 a week");
    const c1 = mine.upcoming[0]!;
    eq(c1.startsAt.getTime(), Math.min(...[1, 2, 3, 4, 5].map((d) => nextSlotStart(d, 18, new Date(), 0).getTime())), "first class: the next weekday at the student's time");
    const days = mine.upcoming.slice(0, 10).map((c) => new Date(c.startsAt.getTime() + 330 * 60_000));
    ok(days.every((d) => d.getUTCDay() >= 1 && d.getUTCDay() <= 5 && d.getUTCHours() === 18), "Monday to Friday only, always 6 pm IST");
    eq(new Set(days.map((d) => d.getUTCDay())).size, 5, "every weekday covered");
    eq(c1.price, 10000); eq(c1.teacherShare, 10000); eq(c1.platformShare, 0, "teacher keeps all ₹100");

    // Same batch room for students of the same teacher at the same time.
    await pastDemo(pooja, tA, 3); await pastDemo(pooja, tB, 2); await pastDemo(pooja, tC, 1);
    const link2 = await MT.chooseTeacher(actor(pooja), { teacherId: tA.teacher.id });
    eq(link2.batchCode, link.batchCode, "one batch room");

    // RLS.
    eq(await withScope({ userId: pooja.id }, (tx) => tx.tutorClass.count({ where: { id: c1.id } })), 0, "other students can't see");
    eq(await withScope({ userId: tA.user.id }, (tx) => tx.tutorClass.count({ where: { id: c1.id } })), 1, "teacher sees");
    await rejects(withScope({ userId: nia.id }, (tx) => tx.tutorClass.update({ where: { id: c1.id }, data: { status: "PAID" } })), /not found|row-level security/, "students can't mark paid (RLS)");

    // Pay first: no joining until paid; teacher confirms.
    const atStart = c1.startsAt;
    const j0 = await MT.joinTutorClass(actor(nia), c1.id, atStart);
    ok(!j0.ok && j0.reason === "unpaid", "must pay before joining");
    await rejects(MT.submitClassProof(actor(nia), c1.id, { proofUrl: await proofFor(nia.id) }), /payment QR/, "teacher needs a QR");
    await PAY.setTeacherQr(actor(tA.user), { paymentQrUrl: "/api/files/img/2026/12/abcdef.png" });
    await rejects(MT.submitClassProof(actor(pooja), c1.id, { proofUrl: await proofFor(pooja.id) }), /not found/, "only that student pays");
    await MT.submitClassProof(actor(nia), c1.id, { proofUrl: await proofFor(nia.id) });
    ok((await MT.joinTutorClass(actor(nia), c1.id, atStart)).ok, "can join once paid (screenshot sent)");
    ok(!(await MT.joinTutorClass(actor(nia), c1.id, new Date(c1.startsAt.getTime() - 10 * 60_000))).ok, "weekly class: not 10 min before");
    ok(!(await MT.joinTutorClass(actor(tA.user), c1.id, new Date(c1.startsAt.getTime() - 10 * 60_000))).ok, "teacher: weekly class not 10 min before");
    ok((await MT.joinTutorClass(actor(tA.user), c1.id, new Date(c1.startsAt.getTime() - 5 * 60_000))).ok, "teacher: weekly class from 5 min before");
    ok((await MT.joinTutorClass(actor(nia), c1.id, new Date(c1.startsAt.getTime() - 5 * 60_000))).ok, "weekly class: from 5 min before");
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: "https://zoom.us/j/9998887776" });
    const wspan = [new Date(c1.startsAt.getTime() - 86_400_000), new Date(c1.startsAt.getTime() + 86_400_000)] as const;
    const wCal = (await SE.calendarFor(actor(tA.user), "TEACHER", ...wspan)).find((x) => x.id === c1.id);
    ok(wCal?.kind === "weekly" && wCal.joinHref === `/meet/class/${c1.id}` && wCal.external, "weekly class in the teacher's calendar, Start opens Zoom");
    ok((await SE.calendarFor(actor(nia), "STUDENT", ...wspan)).some((x) => x.id === c1.id && x.kind === "weekly"), "and in the student's calendar");
    const wz = await MT.joinTutorClass(actor(nia), c1.id, atStart);
    ok(wz.ok && wz.url === "https://zoom.us/j/9998887776", "weekly class Join opens the teacher's Zoom link");
    await TU.updateMeetingLink(actor(tA.user), { meetingUrl: "" });
    let bal = await asPlatform((tx) => M.teacherBalance(tx, tA.teacher.id));
    eq(bal.pending, 2 * MT.WEEKLY.weeksAhead * 5 * 10000, "40 unpaid classes pending (2 students × 20)");
    await rejects(MT.confirmClassPayment(actor(tB.user), c1.id, true), /not found/, "other teachers can't confirm");
    await MT.confirmClassPayment(actor(tA.user), c1.id, true);
    bal = await asPlatform((tx) => M.teacherBalance(tx, tA.teacher.id));
    eq(bal.collectedDirect, 10000, "₹100 to the teacher"); eq(bal.platformFeeOwed, 0, "no platform share"); eq(bal.balance, 0);
    await rejects(MT.cancelTutorClass(actor(tA.user), c1.id), /already paid/, "paid classes can't be cancelled");

    // Teacher cancels an unpaid class; an unpaid class that ended is missed (not charged).
    const c2 = mine.upcoming[1]!;
    await MT.cancelTutorClass(actor(tA.user), c2.id);
    ok(!(await MT.joinTutorClass(actor(nia), c2.id, c2.startsAt)).ok, "cancelled class can't be joined");
    const c3 = mine.upcoming[2]!;
    await asPlatform((tx) => MT.ensureClasses(tx, link, new Date(c3.startsAt.getTime() + 61 * 60_000)));
    eq((await asPlatform((tx) => tx.tutorClass.findUniqueOrThrow({ where: { id: c3.id } }))).classStatus, "MISSED", "unpaid + ended → missed");
    mine = await MT.myTeacher(nia.id);
    ok(mine.upcoming.every((c) => c.id !== c2.id), "cancelled class off the list");
    const tw = await MT.teacherWeekly(actor(tA.user));
    eq(tw.links.length, 2, "teacher sees both students");
  });

  await step("Suspending a teacher hides their posts", async () => {
    await M.setTeacherStatus(actor(admin, true), teacher.teacher.id, "SUSPENDED");
    eq(await withScope({ userId: s1.id }, (tx) => tx.marketPost.count({ where: { id: postId } })), 0, "post hidden");
    await rejects(M.upsertPost(actor(teacher.user), null, { title: "New class here", body: "x".repeat(40) }), /suspended/, "can't post");
    await rejects(TU.publicTeacher(teacher.teacher.slug), /not found/, "suspended teacher's page is hidden");
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
