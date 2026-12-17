import { z } from "zod";
import type { BillingInterval, Prisma, TeacherProfile, TeacherSubscription } from "@prisma/client";
import { asPlatform, isUniqueViolation, prisma, withScope, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, conflict, forbidden, notFound } from "../errors";
import { hashPassword } from "../crypto";
import { passwordSchema } from "../services/auth";
import { rateLimit } from "../rate-limit";
import { notify } from "../notify/enqueue";
import type { Actor } from "../context";
import { MARKET, PLANS } from "@/lib/marketplace";
import { attributeReferral, syncAffiliateCommission } from "../affiliates/service";
import { formatMoney, slugify } from "@/lib/utils";
import { aiConfigured, getAssistant } from "./ai";
import { parseFaqText, readFaqs, type Faq } from "@/lib/faq";

// ───────────────────────── Sign-up ─────────────────────────
const signupBase = {
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: passwordSchema,
};
export const teacherSignupSchema = z.object({
  ...signupBase,
  headline: z.string().trim().max(160).optional().or(z.literal("")),
  subjects: z.string().trim().max(300).optional().or(z.literal("")),
  plan: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
});
export const learnerSignupSchema = z.object(signupBase);

async function createUser(tx: Tx, i: { name: string; email: string; password: string }) {
  if (await tx.user.findUnique({ where: { email: i.email } })) throw badRequest("An account with this email already exists. Sign in instead.", { email: "Already registered" });
  return tx.user.create({ data: { email: i.email, name: i.name, passwordHash: await hashPassword(i.password) } });
}

async function uniqueTeacherSlug(tx: Tx, name: string) {
  const base = slugify(name) || "teacher";
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await tx.teacherProfile.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Teacher sign-up: creates the account, the public profile and the first monthly subscription period. */
export async function registerTeacher(raw: unknown, meta: { ip?: string; ref?: string | null }) {
  await rateLimit(`signup:${meta.ip ?? "unknown"}`, 10, 3600);
  const i = teacherSignupSchema.parse(raw);
  return asPlatform(async (tx) => {
    const user = await createUser(tx, i);
    const teacher = await createTeacherProfile(tx, user, i, meta.ref);
    await audit(tx, { userId: user.id, name: user.name, ip: meta.ip }, { action: "teacher.signup", entityType: "teacher", entityId: teacher.id, summary: `${user.name} signed up as a teacher` });
    return { user, teacher };
  });
}

async function createTeacherProfile(tx: Tx, user: { id: string; name: string }, i: { headline?: string; subjects?: string; plan?: BillingInterval }, ref?: string | null) {
  let teacher = await tx.teacherProfile.create({
    data: {
      userId: user.id, displayName: user.name, slug: await uniqueTeacherSlug(tx, user.name), headline: i.headline || null,
      subjects: (i.subjects ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10), billingInterval: i.plan ?? "MONTHLY",
    },
  });
  teacher = await attributeReferral(tx, teacher, ref);
  await currentSubscription(tx, teacher, new Date());
  return teacher;
}

/** An existing account (e.g. a student) starts teaching. Idempotent. */
export async function becomeTeacher(actor: Actor, ref?: string | null) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const userId = actor.userId;
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"teacher:" + userId}))`;
    const existing = await tx.teacherProfile.findUnique({ where: { userId } });
    if (existing) return existing;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const teacher = await createTeacherProfile(tx, user, {}, ref);
    await audit(tx, actor, { action: "teacher.signup", entityType: "teacher", entityId: teacher.id, summary: `${user.name} started teaching` });
    return teacher;
  });
}

export async function registerLearner(raw: unknown, meta: { ip?: string }) {
  await rateLimit(`signup:${meta.ip ?? "unknown"}`, 10, 3600);
  const i = learnerSignupSchema.parse(raw);
  return asPlatform(async (tx) => {
    const user = await createUser(tx, i);
    await audit(tx, { userId: user.id, name: user.name, ip: meta.ip }, { action: "learner.signup", entityType: "user", entityId: user.id, summary: `${user.name} signed up as a student` });
    return { user };
  });
}

export async function teacherForUser(userId: string) {
  return asPlatform((tx) => tx.teacherProfile.findUnique({ where: { userId } }));
}

export async function requireTeacher(actor: Actor) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const t = await teacherForUser(actor.userId);
  if (!t) throw forbidden("Teacher account required");
  if (t.status !== "ACTIVE") throw forbidden("Your teacher account is suspended. Contact support.");
  return t;
}

/** A payment QR is mandatory: no publishing classes or taking students without one. */
export const QR_REQUIRED = "Add your payment QR first (Earnings & billing → Your payment QR). Students pay their class fee to it.";
export function assertHasQr(t: { paymentQrUrl: string | null }) {
  if (!t.paymentQrUrl) throw badRequest(QR_REQUIRED, { publish: "Add your payment QR first" });
}

export const teacherProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  headline: z.string().trim().max(160).optional().or(z.literal("")),
  bio: z.string().trim().max(3000).optional().or(z.literal("")),
  subjects: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function updateTeacherProfile(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = teacherProfileSchema.parse(raw);
  return withScope({ userId: actor.userId }, (tx) => tx.teacherProfile.update({
    where: { id: t.id },
    data: { displayName: i.displayName, headline: i.headline || null, bio: i.bio || null, subjects: (i.subjects ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10) },
  }));
}

// ───────────────────────── Subscription & quota ─────────────────────────
export function addMonths(d: Date, n = 1) {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
}
export const periodEnd = (start: Date, interval: BillingInterval) => addMonths(start, interval === "YEARLY" ? 12 : 1);

/** Start of the current monthly quota window inside a period (a yearly plan gets a fresh 200 chats each month). */
export function quotaWindowStart(sub: TeacherSubscription, now = new Date()) {
  let start = sub.periodStart;
  while (addMonths(start) <= now && addMonths(start) < sub.periodEnd) start = addMonths(start);
  return start;
}
export async function chatsUsed(tx: Tx, sub: TeacherSubscription, now = new Date()) {
  return tx.postChat.count({ where: { subscriptionId: sub.id, countsTowardQuota: true, createdAt: { gte: quotaWindowStart(sub, now) } } });
}

/**
 * The subscription period covering `now`, creating missing periods on the teacher's plan
 * (monthly ₹200 or yearly ₹2,000; 200 AI chats a month either way, DUE until marked paid) as needed.
 * Must run in platform scope; the teacher row is locked so concurrent calls don't create duplicates.
 */
export async function currentSubscription(tx: Tx, teacher: TeacherProfile, now: Date): Promise<TeacherSubscription> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"sub:" + teacher.id}))`;
  const latest = await tx.teacherSubscription.findFirst({ where: { teacherId: teacher.id }, orderBy: { periodStart: "desc" } });
  if (latest && latest.periodStart <= now && latest.periodEnd > now) return latest;
  const interval = teacher.billingInterval;
  let start = latest ? latest.periodEnd : now;
  // After a long gap, start a fresh period today instead of back-billing idle periods.
  if (latest && periodEnd(start, interval) <= now) start = now;
  const sub = await tx.teacherSubscription.create({
    data: { teacherId: teacher.id, teacherUserId: teacher.userId, interval, periodStart: start, periodEnd: periodEnd(start, interval), amount: PLANS[interval].price, chatQuota: MARKET.chatQuota, status: "DUE" },
  });
  return sub;
}

export function subscriptionActive(sub: TeacherSubscription, now = new Date()) {
  if (sub.status === "PAID" || sub.status === "WAIVED") return true;
  if (sub.status === "DUE") return now.getTime() < sub.periodStart.getTime() + MARKET.graceDays * 86_400_000;
  return false;
}

export async function quotaFor(teacherId: string) {
  return asPlatform(async (tx) => {
    const teacher = await tx.teacherProfile.findUniqueOrThrow({ where: { id: teacherId } });
    const sub = await currentSubscription(tx, teacher, new Date());
    const used = await chatsUsed(tx, sub);
    const windowStart = quotaWindowStart(sub);
    const resetsAt = addMonths(windowStart) < sub.periodEnd ? addMonths(windowStart) : sub.periodEnd;
    return { sub, used, remaining: Math.max(0, sub.chatQuota - used), active: subscriptionActive(sub), resetsAt };
  });
}

/**
 * Teacher picks monthly or yearly. It applies from the next period; if the current period is still
 * unpaid it is switched straight away (same start date, new length and price).
 */
export async function setBillingInterval(actor: Actor, interval: BillingInterval) {
  const t = await requireTeacher(actor);
  if (!(interval in PLANS)) throw badRequest("Choose a plan");
  return asPlatform(async (tx) => {
    const teacher = await tx.teacherProfile.update({ where: { id: t.id }, data: { billingInterval: interval } });
    const sub = await currentSubscription(tx, teacher, new Date());
    let switchedNow = false;
    if (sub.status === "DUE" && sub.interval !== interval) {
      await tx.teacherSubscription.update({ where: { id: sub.id }, data: { interval, amount: PLANS[interval].price, periodEnd: periodEnd(sub.periodStart, interval) } });
      switchedNow = true;
    }
    await audit(tx, actor, { action: "teacher.plan", entityType: "teacher", entityId: t.id, summary: `${t.displayName} chose the ${PLANS[interval].label.toLowerCase()} plan${switchedNow ? "" : " (from next renewal)"}`, after: { interval } });
    return { switchedNow };
  });
}

// ───────────────────────── Posts ─────────────────────────
export const postSchema = z.object({
  title: z.string().trim().min(4, "Give your class a title").max(160),
  subject: z.string().trim().max(80).optional().or(z.literal("")),
  summary: z.string().trim().max(300).optional().or(z.literal("")),
  body: z.string().trim().min(20, "Describe the class in a few sentences (this is what the assistant answers from)").max(20000),
  schedule: z.string().trim().max(300).optional().or(z.literal("")),
  mode: z.enum(["ONLINE", "IN_PERSON", "HYBRID"]).optional().or(z.literal("")),
  location: z.string().trim().max(200).optional().or(z.literal("")),
  faqs: z.string().max(40000).optional().or(z.literal("")),
  publish: z.boolean().default(false),
});

export async function upsertPost(actor: Actor, id: string | null, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = postSchema.parse(raw);
  if (i.publish) assertHasQr(t);
  const parsed = parseFaqText(i.faqs ?? "");
  if (parsed.error) throw badRequest(`Quick questions: ${parsed.error}`);
  const data = {
    title: i.title, subject: i.subject || null, summary: i.summary || null, body: i.body, schedule: i.schedule || null,
    mode: i.mode || null, location: i.location || null, faqs: parsed.faqs as unknown as Prisma.InputJsonValue,
  };
  return withScope({ userId: actor.userId }, async (tx) => {
    let post;
    if (id) {
      const existing = await tx.marketPost.findFirst({ where: { id, teacherId: t.id } });
      if (!existing) throw notFound("Post");
      post = await tx.marketPost.update({
        where: { id },
        data: { ...data, ...(i.publish && existing.status !== "PUBLISHED" ? { status: "PUBLISHED", publishedAt: new Date() } : {}) },
      });
    } else {
      post = await tx.marketPost.create({
        data: { ...data, teacherId: t.id, teacherUserId: t.userId, price: MARKET.classPrice, status: i.publish ? "PUBLISHED" : "DRAFT", publishedAt: i.publish ? new Date() : null },
      });
    }
    await audit(tx, actor, { action: id ? "post.update" : "post.create", entityType: "market_post", entityId: post.id, summary: `${t.displayName}: ${id ? "updated" : "created"} "${post.title}"` });
    return post;
  });
}

export async function setPostStatus(actor: Actor, id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  const t = await requireTeacher(actor);
  if (status === "PUBLISHED") assertHasQr(t);
  return withScope({ userId: actor.userId }, async (tx) => {
    const p = await tx.marketPost.findFirst({ where: { id, teacherId: t.id } });
    if (!p) throw notFound("Post");
    await tx.marketPost.update({ where: { id }, data: { status, ...(status === "PUBLISHED" && !p.publishedAt ? { publishedAt: new Date() } : {}) } });
  });
}

// ───────────────────────── Chats ─────────────────────────
/**
 * A student opens (or reopens) a chat about a post. A new chat uses one of the teacher's monthly AI chats
 * when the subscription is active and quota remains; otherwise the chat is teacher-only.
 */
export async function openChat(actor: Actor, postId: string) {
  if (!actor.userId) throw new AppError("Please sign in to ask a question", "UNAUTHENTICATED");
  const studentUserId = actor.userId;
  return asPlatform(async (tx) => {
    const post = await tx.marketPost.findFirst({ where: { id: postId, status: "PUBLISHED" }, include: { teacher: true } });
    if (!post) throw notFound("Class");
    if (post.teacherUserId === studentUserId) throw badRequest("This is your own class.");
    const existing = await tx.postChat.findUnique({ where: { postId_studentUserId: { postId, studentUserId } } });
    if (existing) return { chat: existing, created: false };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"quota:" + post.teacherId}))`;
    const sub = await currentSubscription(tx, post.teacher, new Date());
    const used = await chatsUsed(tx, sub);
    const ai = post.teacher.status === "ACTIVE" && subscriptionActive(sub) && used < sub.chatQuota;
    let chat;
    try {
      chat = await tx.postChat.create({
        data: { postId, teacherId: post.teacherId, teacherUserId: post.teacherUserId, studentUserId, aiEnabled: ai, countsTowardQuota: ai, subscriptionId: ai ? sub.id : null },
      });
    } catch (e) {
      if (isUniqueViolation(e)) return { chat: (await tx.postChat.findUniqueOrThrow({ where: { postId_studentUserId: { postId, studentUserId } } })), created: false };
      throw e;
    }
    await tx.postChatMessage.create({
      data: {
        chatId: chat.id, teacherUserId: post.teacherUserId, studentUserId, role: "SYSTEM",
        body: ai && aiConfigured()
          ? `Tap a question below for an instant answer, or type your own — the class assistant answers right away, and ${post.teacher.displayName} can see this chat and reply too.`
          : `Tap a question below for an instant answer, or type your own and ${post.teacher.displayName} will reply here.`,
      },
    });
    const student = await tx.user.findUniqueOrThrow({ where: { id: studentUserId } });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `market-chat:${chat.id}`,
      vars: { title: `New chat on "${post.title}"`, message: `${student.name} opened a chat about your class.` },
      recipients: [{ type: "USER", key: post.teacherUserId, name: post.teacher.displayName, userId: post.teacherUserId }],
      related: { type: "post_chat", id: chat.id },
    });
    return { chat, created: true };
  });
}

async function loadChat(tx: Tx, chatId: string, actor: Actor) {
  const chat = await tx.postChat.findFirst({ where: { id: chatId }, include: { post: { include: { teacher: true } } } });
  if (!chat) throw notFound("Chat");
  const role = chat.studentUserId === actor.userId ? "STUDENT" : chat.teacherUserId === actor.userId ? "TEACHER" : actor.isSuperAdmin ? "ADMIN" : null;
  if (!role) throw notFound("Chat");
  return { chat, role };
}

export async function chatMessages(actor: Actor, chatId: string) {
  return asPlatform(async (tx) => {
    const { chat, role } = await loadChat(tx, chatId, actor);
    const messages = await tx.postChatMessage.findMany({ where: { chatId }, orderBy: { createdAt: "asc" }, take: 500 });
    if (role === "STUDENT") await tx.postChat.update({ where: { id: chatId }, data: { studentReadAt: new Date() } });
    if (role === "TEACHER") await tx.postChat.update({ where: { id: chatId }, data: { teacherReadAt: new Date() } });
    return { chat, role, messages };
  });
}

// ───────────────────────── Quick questions (no AI key needed) ─────────────────────────
type PostForQuestions = { faqs: unknown; price: number; schedule: string | null; mode: string | null; location: string | null };
const MODE_LABEL: Record<string, string> = { ONLINE: "online", IN_PERSON: "in person", HYBRID: "hybrid (online and in person)" };

/** The teacher's own questions first, then standard ones answered from the class details. Ids are stable per post content. */
export function quickQuestions(post: PostForQuestions): (Faq & { id: string })[] {
  const own = readFaqs(post.faqs).map((f, i) => ({ id: `t${i}`, ...f }));
  const asked = new Set(own.map((f) => f.q.trim().toLowerCase()));
  const std: (Faq & { id: string })[] = [
    { id: "fee", q: "How much does it cost to join?", a: `${formatMoney(post.price)} per class.` },
  ];
  if (post.schedule) std.push({ id: "when", q: "When are the classes?", a: post.schedule });
  if (post.mode) std.push({ id: "mode", q: post.mode === "ONLINE" ? "Is it online?" : "Where are the classes held?", a: `This class is ${MODE_LABEL[post.mode] ?? post.mode.toLowerCase()}${post.location ? ` — ${post.location}` : ""}.` });
  else if (post.location) std.push({ id: "mode", q: "Where are the classes held?", a: post.location });
  return [...own, ...std.filter((f) => !asked.has(f.q.toLowerCase()))];
}

/** Student taps a quick question: the question and the teacher's prepared answer are added to the chat instantly. */
export async function askQuickQuestion(actor: Actor, chatId: string, questionId: string) {
  await rateLimit(`chat:${actor.userId}`, 30, 60);
  return asPlatform(async (tx) => {
    const { chat, role } = await loadChat(tx, chatId, actor);
    if (role !== "STUDENT") throw forbidden("Only the student can ask here.");
    const f = quickQuestions(chat.post).find((x) => x.id === questionId);
    if (!f) throw notFound("Question");
    const ids = { chatId, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId };
    const now = Date.now();
    await tx.postChatMessage.create({ data: { ...ids, role: "STUDENT", body: f.q, createdAt: new Date(now) } });
    await tx.postChatMessage.create({ data: { ...ids, role: "AI", body: f.a, createdAt: new Date(now + 1) } });
    await tx.postChat.update({ where: { id: chatId }, data: { lastMessageAt: new Date(now + 1), studentReadAt: new Date(now + 1) } });
  });
}

const messageSchema = z.object({ body: z.string().trim().min(1, "Type a message").max(4000, "Keep messages under 4,000 characters") });

/** Student asks a question; the assistant answers when the chat has AI enabled. */
export async function sendStudentMessage(actor: Actor, chatId: string, raw: unknown) {
  const { body } = messageSchema.parse(raw);
  await rateLimit(`chat:${actor.userId}`, 20, 60);
  const state = await asPlatform(async (tx) => {
    const { chat, role } = await loadChat(tx, chatId, actor);
    if (role !== "STUDENT") throw forbidden("Only the student can post here as the student.");
    await tx.postChatMessage.create({ data: { chatId, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId, role: "STUDENT", body } });
    const now = new Date();
    await tx.postChat.update({ where: { id: chatId }, data: { lastMessageAt: now, studentReadAt: now } });
    const since = new Date(Date.now() - 86_400_000);
    const aiToday = await tx.postChatMessage.count({ where: { chatId, role: "AI", createdAt: { gte: since } } });
    const history = await tx.postChatMessage.findMany({ where: { chatId }, orderBy: { createdAt: "asc" }, take: 200 });
    if (!chat.aiEnabled || !aiConfigured()) {
      // No assistant for typed questions: they go straight to the teacher.
      const student = await tx.user.findUnique({ where: { id: chat.studentUserId }, select: { name: true } });
      await notify(tx, {
        templateKey: "message", channels: ["IN_APP"], dedupeKey: `market-ask:${chatId}:${now.getTime()}`,
        vars: { title: `${student?.name ?? "A student"} asked a question`, message: `About "${chat.post.title}": ${body.slice(0, 140)}` },
        recipients: [{ type: "USER", key: chat.teacherUserId, name: chat.post.teacher.displayName, userId: chat.teacherUserId }],
        related: { type: "post_chat", id: chatId },
      });
    }
    return { chat, aiToday, history };
  });
  const { chat } = state;
  if (!chat.aiEnabled || !aiConfigured()) return { ai: false as const };
  if (state.aiToday >= MARKET.aiRepliesPerChatPerDay) {
    await addSystem(chat, "The assistant has answered a lot of questions in this chat today — the teacher will pick up from here.");
    return { ai: false as const };
  }
  try {
    const reply = await getAssistant()({
      teacherName: chat.post.teacher.displayName,
      post: { title: chat.post.title, subject: chat.post.subject, summary: chat.post.summary, body: chat.post.body, schedule: chat.post.schedule, mode: chat.post.mode, location: chat.post.location, priceLabel: formatMoney(chat.post.price) },
      history: state.history.map((m) => ({ role: m.role, body: m.body })),
    });
    await asPlatform(async (tx) => {
      await tx.postChatMessage.create({ data: { chatId, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId, role: "AI", body: reply.text.slice(0, 8000), inputTokens: reply.inputTokens, outputTokens: reply.outputTokens } });
      await tx.postChat.update({ where: { id: chatId }, data: { lastMessageAt: new Date() } });
    });
    return { ai: true as const };
  } catch (e) {
    console.error("[assistant] failed", e);
    await addSystem(chat, "The assistant couldn't answer just now — the teacher can see your question and will reply.");
    return { ai: false as const };
  }
}

async function addSystem(chat: { id: string; teacherUserId: string; studentUserId: string }, body: string) {
  await asPlatform((tx) => tx.postChatMessage.create({ data: { chatId: chat.id, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId, role: "SYSTEM", body } }));
}

export async function sendTeacherMessage(actor: Actor, chatId: string, raw: unknown) {
  const { body } = messageSchema.parse(raw);
  await rateLimit(`chat:${actor.userId}`, 40, 60);
  return asPlatform(async (tx) => {
    const { chat, role } = await loadChat(tx, chatId, actor);
    if (role !== "TEACHER") throw forbidden("Only the teacher can reply as the teacher.");
    await tx.postChatMessage.create({ data: { chatId, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId, role: "TEACHER", body } });
    const now = new Date();
    await tx.postChat.update({ where: { id: chatId }, data: { lastMessageAt: now, teacherReadAt: now } });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `market-reply:${chatId}:${Date.now()}`,
      vars: { title: `${chat.post.teacher.displayName} replied`, message: `New reply about "${chat.post.title}".` },
      recipients: [{ type: "USER", key: chat.studentUserId, name: "Student", userId: chat.studentUserId }],
      related: { type: "post_chat", id: chatId },
    });
  });
}

/** Teacher turns the assistant off (takes over) or back on for one chat. Re-enabling never consumes extra quota. */
export async function setChatAi(actor: Actor, chatId: string, enabled: boolean) {
  return asPlatform(async (tx) => {
    const { chat, role } = await loadChat(tx, chatId, actor);
    if (role !== "TEACHER") throw forbidden();
    if (enabled && !chat.countsTowardQuota) throw conflict("This chat started without the assistant (quota or subscription), so it stays teacher-only.");
    await tx.postChat.update({ where: { id: chatId }, data: { aiEnabled: enabled } });
    await tx.postChatMessage.create({ data: { chatId, teacherUserId: chat.teacherUserId, studentUserId: chat.studentUserId, role: "SYSTEM", body: enabled ? "The class assistant is back on." : `${chat.post.teacher.displayName} has taken over this chat.` } });
  });
}

// ───────────────────────── Joining a class (₹100) ─────────────────────────
/** One-off charge per student per class, split platform/teacher. Tracked, not collected. */
export async function joinPost(actor: Actor, postId: string) {
  if (!actor.userId) throw new AppError("Please sign in to join", "UNAUTHENTICATED");
  const studentUserId = actor.userId;
  return withScope({ userId: studentUserId }, async (tx) => {
    const post = await tx.marketPost.findFirst({ where: { id: postId, status: "PUBLISHED" } });
    if (!post) throw notFound("Class");
    if (post.teacherUserId === studentUserId) throw badRequest("You can't join your own class.");
    const payee = await tx.teacherProfile.findUnique({ where: { id: post.teacherId }, select: { paymentQrUrl: true } });
    if (!payee?.paymentQrUrl) throw badRequest("This teacher is still setting up payments. Ask them a question meanwhile, and try joining again soon.");
    const existing = await tx.postEnrollment.findUnique({ where: { postId_studentUserId: { postId, studentUserId } } });
    if (existing) return { enrollment: existing, created: false };
    const platformShare = Math.round((post.price * MARKET.platformShare) / MARKET.classPrice);
    const e = await tx.postEnrollment.create({
      data: { postId, teacherId: post.teacherId, teacherUserId: post.teacherUserId, studentUserId, price: post.price, platformShare, teacherShare: post.price - platformShare, status: "DUE" },
    });
    await audit(tx, actor, { action: "post.join", entityType: "post_enrollment", entityId: e.id, summary: `Joined "${post.title}" — ${formatMoney(post.price)} due` });
    return { enrollment: e, created: true };
  });
}

// ───────────────────────── Teacher manages a class roster ─────────────────────────
async function ownPost(tx: Tx, teacherId: string, postId: string) {
  const post = await tx.marketPost.findFirst({ where: { id: postId, teacherId } });
  if (!post) throw notFound("Class");
  return post;
}

/** Students on one of the teacher's classes (names only — no contact details for students who joined themselves). */
export async function classRoster(actor: Actor, postId: string) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const post = await ownPost(tx, t.id, postId);
    const rows = await tx.postEnrollment.findMany({ where: { postId, status: { not: "REFUNDED" } }, orderBy: { createdAt: "asc" } });
    const inClass = new Set(rows.map((r) => r.studentUserId));
    const [known, everyone, inRoster] = await Promise.all([
      teacherStudents(tx, t.id),
      platformStudents(tx, t.userId),
      tx.user.findMany({ where: { id: { in: [...inClass] } }, select: { id: true, name: true } }),
    ]);
    const names = new Map([...everyone, ...inRoster].map((u) => [u.id, u.name]));
    return {
      title: post.title,
      hasQr: !!t.paymentQrUrl,
      students: rows.map((r) => ({
        id: r.id, name: names.get(r.studentUserId) ?? "Student", status: r.status, joinedAt: r.createdAt.toISOString(), price: r.price, paidVia: r.paidVia,
        proofUrl: r.status === "DUE" && r.proofSubmittedAt ? r.proofUrl : null,
        addedFree: addedFreeBy(r, t.userId),
      })),
      /** Every student on the platform not yet in this class, for the "add" dropdown (the teacher's own students first). */
      candidates: everyone.filter((u) => !inClass.has(u.id))
        .map((u) => ({ userId: u.id, name: u.name, hint: maskEmail(u.email), from: known.get(u.id) ?? null }))
        .sort((a, b) => Number(!a.from) - Number(!b.from) || a.name.localeCompare(b.name)),
    };
  });
}

/** Students who are (or were) in one of the teacher's classes, or have chatted with them → a class title or "Chat" to tell them apart. */
async function teacherStudents(tx: Tx, teacherId: string) {
  const [enrolments, chats] = await Promise.all([
    tx.postEnrollment.findMany({ where: { teacherId, status: { not: "REFUNDED" } }, select: { studentUserId: true, post: { select: { title: true } } }, orderBy: { createdAt: "desc" }, take: 2000 }),
    tx.postChat.findMany({ where: { teacherId }, select: { studentUserId: true, post: { select: { title: true } } }, orderBy: { createdAt: "desc" }, take: 2000 }),
  ]);
  const out = new Map<string, string>();
  for (const e of enrolments) if (!out.has(e.studentUserId)) out.set(e.studentUserId, e.post.title);
  for (const c of chats) if (!out.has(c.studentUserId)) out.set(c.studentUserId, `Asked about ${c.post.title}`);
  return out;
}

/** Student accounts on the platform: everyone except Super Admins, teachers and the asking teacher. */
async function platformStudents(tx: Tx, teacherUserId: string) {
  const teachers = await tx.teacherProfile.findMany({ select: { userId: true } });
  const exclude = [teacherUserId, ...teachers.map((x) => x.userId)];
  return tx.user.findMany({ where: { isSuperAdmin: false, id: { notIn: exclude } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" }, take: 5000 });
}

/** "ananya@example.com" → "an•••@example.com": enough to tell two people with the same name apart. */
function maskEmail(email: string) {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 2)}•••@${domain}`;
}

const enrolSchema = z.union([
  z.object({ userId: z.string().uuid("Choose a student") }),
  z.object({ email: z.string().trim().toLowerCase().email("Enter the student's email") }),
]);

/** Teacher adds a student — one of their own students (from the dropdown) or any account by email.
 *  Students a teacher adds join free: the enrolment is recorded as WAIVED (no fee, no platform share),
 *  marked by the teacher so the teacher can still remove them. Self-joins still pay the usual fee. */
export async function enrollStudent(actor: Actor, postId: string, raw: unknown) {
  const t = await requireTeacher(actor);
  const input = enrolSchema.parse(raw);
  await rateLimit(`enrol:${actor.userId}`, 60, 3600);
  return asPlatform(async (tx) => {
    const post = await ownPost(tx, t.id, postId);
    assertHasQr(t);
    if (post.status === "ARCHIVED") throw badRequest("This class is archived.");
    let student: { id: string; name: string } | null;
    if ("userId" in input) {
      // Any student account can be picked (not Super Admins or teachers).
      student = await tx.user.findFirst({ where: { id: input.userId, isSuperAdmin: false }, select: { id: true, name: true } });
      if (!student || (await tx.teacherProfile.findUnique({ where: { userId: student.id }, select: { id: true } }))) throw notFound("Student");
    } else student = await tx.user.findUnique({ where: { email: input.email }, select: { id: true, name: true } });
    if (!student) throw badRequest("No Nexora Tutors account uses this email yet. Share your class link so they can sign up and join, then add them here.", { email: "No account with this email" });
    if (student.id === t.userId) throw badRequest("That's your own account.", { email: "Your own account" });
    const existing = await tx.postEnrollment.findUnique({ where: { postId_studentUserId: { postId, studentUserId: student.id } } });
    if (existing && existing.status !== "REFUNDED") throw badRequest(`${student.name} is already in this class.`, { email: "Already in this class" });
    const platformShare = Math.round((post.price * MARKET.platformShare) / MARKET.classPrice);
    const free = { status: "WAIVED" as const, paidAt: null, paidVia: null, markedById: t.userId, proofUrl: null, proofRef: null, proofSubmittedAt: null };
    const e = existing
      ? await tx.postEnrollment.update({ where: { id: existing.id }, data: free })
      : await tx.postEnrollment.create({
        data: { postId, teacherId: post.teacherId, teacherUserId: post.teacherUserId, studentUserId: student.id, price: post.price, platformShare, teacherShare: post.price - platformShare, ...free },
      });
    await audit(tx, actor, { action: "post.enrol", entityType: "post_enrollment", entityId: e.id, summary: `${t.displayName} added ${student.name} to "${post.title}" — free (no class fee)` });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `enrolled:${e.id}:${Date.now()}`,
      vars: { title: `You've been added to "${post.title}"`, message: `${t.displayName} added you to this class. Its live sessions are in your calendar. There's no class fee for you.` },
      recipients: [{ type: "USER", key: student.id, name: student.name, userId: student.id }],
      related: { type: "market_post", id: post.id },
    });
    return { name: student.name };
  });
}

/** Teacher removes a student who hasn't paid yet, or one they added free (paid fees need a refund through the platform). */
export async function removeStudent(actor: Actor, enrollmentId: string) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const e = await tx.postEnrollment.findFirst({ where: { id: enrollmentId, teacherId: t.id } });
    if (!e) throw notFound("Student");
    if (e.status !== "DUE" && !addedFreeBy(e, t.userId)) throw badRequest("This student has already paid (or was waived). Ask the platform admin to refund them instead.");
    await tx.postEnrollment.delete({ where: { id: e.id } });
    await audit(tx, actor, { action: "post.unenrol", entityType: "post_enrollment", entityId: e.id, summary: `${t.displayName} removed a student from a class` });
  });
}

/** A free enrolment the teacher created themselves (WAIVED and last marked by that teacher, not the Super Admin). */
function addedFreeBy(e: { status: string; markedById: string | null }, teacherUserId: string) {
  return e.status === "WAIVED" && e.markedById === teacherUserId;
}

// ───────────────────────── Super Admin ledger ─────────────────────────
export function assertSuper(actor: Actor) {
  if (!actor.isSuperAdmin) throw forbidden("Super Admin access required");
}

export async function setEnrollmentStatus(actor: Actor, id: string, status: "DUE" | "PAID" | "WAIVED" | "REFUNDED") {
  assertSuper(actor);
  return asPlatform(async (tx) => {
    const e = await tx.postEnrollment.findUnique({ where: { id }, include: { post: true } });
    if (!e) throw notFound("Charge");
    await tx.postEnrollment.update({ where: { id }, data: { status, paidAt: status === "PAID" ? new Date() : status === "DUE" ? null : e.paidAt, markedById: actor.userId, paidVia: status === "PAID" ? "PLATFORM" : status === "DUE" ? null : e.paidVia, ...(status !== "DUE" ? { proofSubmittedAt: null } : {}) } });
    await audit(tx, actor, { action: "market.charge.status", entityType: "post_enrollment", entityId: id, summary: `Class fee for "${e.post.title}": ${e.status} → ${status}`, before: { status: e.status }, after: { status } });
  });
}

export async function setSubscriptionStatus(actor: Actor, id: string, status: "DUE" | "PAID" | "WAIVED") {
  assertSuper(actor);
  return asPlatform(async (tx) => {
    const s = await tx.teacherSubscription.findUnique({ where: { id }, include: { teacher: true } });
    if (!s) throw notFound("Subscription");
    await tx.teacherSubscription.update({ where: { id }, data: { status, paidAt: status === "PAID" ? new Date() : null, markedById: actor.userId, ...(status !== "DUE" ? { proofSubmittedAt: null } : {}) } });
    await syncAffiliateCommission(tx, id);
    await audit(tx, actor, { action: "market.subscription.status", entityType: "teacher_subscription", entityId: id, summary: `${s.teacher.displayName} subscription: ${s.status} → ${status}`, before: { status: s.status }, after: { status } });
  });
}

/**
 * Earnings from class fees.
 * - Collected by the platform (paidVia PLATFORM or unset): the teacher's 70% is owed to them.
 * - Paid straight to the teacher's QR (paidVia TEACHER): the teacher already has the full fee and owes
 *   the platform its 30%, which is deducted from the balance.
 * balance = platform-collected teacher share − platform share owed on direct payments − payouts.
 */
export async function teacherBalance(tx: Tx, teacherId: string) {
  const [viaPlatform, direct, paidOut, pending] = await Promise.all([
    tx.postEnrollment.aggregate({ _sum: { teacherShare: true }, where: { teacherId, status: "PAID", OR: [{ paidVia: null }, { paidVia: { not: "TEACHER" } }] } }),
    tx.postEnrollment.aggregate({ _sum: { price: true, platformShare: true }, where: { teacherId, status: "PAID", paidVia: "TEACHER" } }),
    tx.teacherPayout.aggregate({ _sum: { amount: true }, where: { teacherId } }),
    tx.postEnrollment.aggregate({ _sum: { teacherShare: true }, where: { teacherId, status: "DUE" } }),
  ]);
  const e = viaPlatform._sum.teacherShare ?? 0, p = paidOut._sum.amount ?? 0, owed = direct._sum.platformShare ?? 0;
  return { earned: e, paidOut: p, balance: e - owed - p, pending: pending._sum.teacherShare ?? 0, collectedDirect: direct._sum.price ?? 0, platformFeeOwed: owed };
}

export const payoutSchema = z.object({
  amount: z.coerce.number().positive("Enter an amount").max(10_000_000),
  method: z.string().trim().max(40).optional().or(z.literal("")),
  reference: z.string().trim().max(100).optional().or(z.literal("")),
  note: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function recordPayout(actor: Actor, teacherId: string, raw: unknown) {
  assertSuper(actor);
  const i = payoutSchema.parse(raw);
  const amount = Math.round(i.amount * 100);
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + teacherId}))`;
    const t = await tx.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!t) throw notFound("Teacher");
    const bal = await teacherBalance(tx, teacherId);
    if (amount > bal.balance) throw badRequest(`Payout exceeds the teacher's balance of ${formatMoney(bal.balance)}`, { amount: "Too high" });
    const p = await tx.teacherPayout.create({ data: { teacherId, teacherUserId: t.userId, amount, method: i.method || null, reference: i.reference || null, note: i.note || null, recordedById: actor.userId } });
    await audit(tx, actor, { action: "market.payout", entityType: "teacher_payout", entityId: p.id, summary: `Paid ${formatMoney(amount)} to ${t.displayName}` });
    return p;
  });
}

export async function setTeacherStatus(actor: Actor, teacherId: string, status: "ACTIVE" | "SUSPENDED") {
  assertSuper(actor);
  return asPlatform(async (tx) => {
    const t = await tx.teacherProfile.update({ where: { id: teacherId }, data: { status } });
    if (status === "SUSPENDED") await tx.marketPost.updateMany({ where: { teacherId, status: "PUBLISHED" }, data: { status: "ARCHIVED" } });
    await audit(tx, actor, { action: "market.teacher.status", entityType: "teacher", entityId: teacherId, summary: `${t.displayName} → ${status}` });
  });
}

export { prisma };
