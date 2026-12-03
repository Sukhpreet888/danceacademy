/* "Posts by students": a student describes the teacher or class they want; active teachers browse open
 * requests and respond by suggesting one of their published classes. */
import { z } from "zod";
import { asPlatform, withScope } from "../db";
import { AppError, badRequest, notFound } from "../errors";
import { rateLimit } from "../rate-limit";
import { notify } from "../notify/enqueue";
import { audit } from "../audit";
import type { Actor } from "../context";
import { requireTeacher } from "./service";

export const REQUEST_RULES = { maxOpen: 10, showDays: 90 } as const;

const opt = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
export const requestSchema = z.object({
  title: z.string().trim().min(6, "Say what you're looking for (at least a few words)").max(140),
  subject: opt(80),
  details: z.string().trim().min(20, "Add a few details: your level, goals, age group…").max(3000),
  mode: z.enum(["ONLINE", "IN_PERSON", "EITHER"]).optional().or(z.literal("")),
  location: opt(160),
  schedule: opt(200),
  budget: opt(100),
});
export const responseSchema = z.object({
  postId: z.string().uuid("Choose one of your classes"),
  message: z.string().trim().min(10, "Write a short message to the student").max(1500),
});

function signedIn(actor: Actor) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  return actor.userId;
}
const clean = (i: z.infer<typeof requestSchema>) => ({
  title: i.title, subject: i.subject || null, details: i.details, mode: i.mode || null,
  location: i.location || null, schedule: i.schedule || null, budget: i.budget || null,
});
/** Teachers see the student's first name and last initial only. */
export const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first ?? "Student";
};

export async function createRequest(actor: Actor, raw: unknown) {
  const userId = signedIn(actor);
  const i = requestSchema.parse(raw);
  await rateLimit(`request:${userId}`, 5, 86_400);
  return asPlatform(async (tx) => {
    const open = await tx.studentRequest.count({ where: { studentUserId: userId, status: "OPEN" } });
    if (open >= REQUEST_RULES.maxOpen) throw badRequest(`You have ${open} open requirements. Close one you no longer need first.`);
    const r = await tx.studentRequest.create({ data: { ...clean(i), studentUserId: userId } });
    await audit(tx, actor, { action: "request.create", entityType: "student_request", entityId: r.id, summary: `Posted a requirement: ${r.title}` });
    return r;
  });
}

export async function updateRequest(actor: Actor, id: string, raw: unknown) {
  const userId = signedIn(actor);
  const i = requestSchema.parse(raw);
  return asPlatform(async (tx) => {
    const r = await tx.studentRequest.findFirst({ where: { id, studentUserId: userId } });
    if (!r) throw notFound("Requirement");
    await tx.studentRequest.update({ where: { id }, data: clean(i) });
  });
}

export async function setRequestStatus(actor: Actor, id: string, status: "OPEN" | "CLOSED") {
  const userId = signedIn(actor);
  return asPlatform(async (tx) => {
    const r = await tx.studentRequest.findFirst({ where: { id, studentUserId: userId } });
    if (!r) throw notFound("Requirement");
    if (status === "OPEN" && r.status !== "OPEN") {
      const open = await tx.studentRequest.count({ where: { studentUserId: userId, status: "OPEN" } });
      if (open >= REQUEST_RULES.maxOpen) throw badRequest(`You already have ${open} open requirements.`);
    }
    // Reopening brings it back to the top of teachers' lists.
    await tx.studentRequest.update({ where: { id }, data: { status, ...(status === "OPEN" && r.status !== "OPEN" ? { createdAt: new Date() } : {}) } });
  });
}

/** The student's own requirements with teachers' responses. */
export async function myRequests(actor: Actor) {
  const userId = signedIn(actor);
  return withScope({ userId }, (tx) => tx.studentRequest.findMany({
    where: { studentUserId: userId },
    include: { responses: { include: { post: { select: { id: true, title: true, status: true, price: true, teacher: { select: { displayName: true, headline: true } } } } }, orderBy: { createdAt: "desc" } } },
    orderBy: { createdAt: "desc" }, take: 50,
  }));
}

/** Open requirements for an active teacher (RLS: only active teachers can read them), newest first. */
export async function openRequests(actor: Actor, q?: string) {
  const t = await requireTeacher(actor);
  const term = (q ?? "").trim().slice(0, 80);
  const since = new Date(Date.now() - REQUEST_RULES.showDays * 86_400_000);
  const rows = await withScope({ userId: t.userId }, (tx) => tx.studentRequest.findMany({
    where: {
      status: "OPEN", createdAt: { gte: since }, studentUserId: { not: t.userId },
      ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { subject: { contains: term, mode: "insensitive" } }, { details: { contains: term, mode: "insensitive" } }, { location: { contains: term, mode: "insensitive" } }] } : {}),
    },
    include: { responses: { select: { teacherId: true, postId: true, message: true } } },
    orderBy: { createdAt: "desc" }, take: 100,
  }));
  const names = await asPlatform((tx) => tx.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.studentUserId))] } }, select: { id: true, name: true } }));
  const byId = new Map(names.map((u) => [u.id, shortName(u.name)]));
  return rows.map(({ responses, studentUserId, ...r }) => ({
    ...r, student: byId.get(studentUserId) ?? "Student",
    responseCount: responses.length,
    mine: responses.find((x) => x.teacherId === t.id) ?? null,
  }));
}

/** Teacher suggests one of their published classes (sending again updates the earlier response). */
export async function respondToRequest(actor: Actor, requestId: string, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = responseSchema.parse(raw);
  await rateLimit(`request-reply:${t.userId}`, 40, 3600);
  return asPlatform(async (tx) => {
    const r = await tx.studentRequest.findFirst({ where: { id: requestId, status: "OPEN" } });
    if (!r) throw notFound("Requirement");
    if (r.studentUserId === t.userId) throw badRequest("This is your own requirement.");
    const post = await tx.marketPost.findFirst({ where: { id: i.postId, teacherId: t.id, status: "PUBLISHED" } });
    if (!post) throw badRequest("Choose one of your published classes.", { postId: "Not one of your published classes" });
    const existing = await tx.requestResponse.findUnique({ where: { requestId_teacherId: { requestId, teacherId: t.id } } });
    await tx.requestResponse.upsert({
      where: { requestId_teacherId: { requestId, teacherId: t.id } },
      create: { requestId, studentUserId: r.studentUserId, teacherId: t.id, teacherUserId: t.userId, postId: post.id, message: i.message },
      update: { postId: post.id, message: i.message },
    });
    if (!existing) {
      await notify(tx, {
        templateKey: "message", channels: ["IN_APP"], dedupeKey: `request-reply:${requestId}:${t.id}`,
        vars: { title: `${t.displayName} replied to your requirement`, message: `"${r.title}" — they suggest their class "${post.title}". See it under My requirements.` },
        recipients: [{ type: "USER", key: r.studentUserId, name: "Student", userId: r.studentUserId }],
        related: { type: "student_request", id: requestId },
      });
    }
    return { updated: !!existing };
  });
}
