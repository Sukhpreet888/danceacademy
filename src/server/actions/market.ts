"use server";
import { run } from "../web/action";
import { actionAuth, getRequestMeta } from "../web/session";
import * as M from "../marketplace/service";
import * as S from "../marketplace/sessions";
import * as R from "../marketplace/requests";
import * as P from "../marketplace/payments";
import * as authSvc from "../services/auth";
import { setSessionCookie } from "./auth";
import { cookies } from "next/headers";
import { REF_COOKIE } from "../affiliates/service";

async function refCode() {
  return (await cookies()).get(REF_COOKIE)?.value ?? null;
}

type In = Record<string, unknown>;

async function signIn(email: string, password: string) {
  const meta = await getRequestMeta();
  const { token } = await authSvc.login(email, password, meta);
  await setSessionCookie(token);
}

function safeNext(n: unknown) {
  return typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : null;
}

export async function teacherSignupAction(input: In) {
  return run(async () => {
    const meta = await getRequestMeta();
    const { user } = await M.registerTeacher(input, { ...meta, ref: await refCode() });
    await signIn(user.email, String(input.password));
    return { to: safeNext(input.next) ?? "/t" };
  });
}

export async function learnerSignupAction(input: In & { next?: string }) {
  return run(async () => {
    const meta = await getRequestMeta();
    const { user } = await M.registerLearner(input, meta);
    await signIn(user.email, String(input.password));
    return { to: safeNext(input.next) ?? "/learn" };
  });
}

// Teacher
export async function becomeTeacherAction() {
  return run(async () => { const a = await actionAuth(); await M.becomeTeacher(a.actor, await refCode()); return { to: "/t/posts?new=1" }; }, "You can now post classes");
}
export async function setBillingIntervalAction(interval: "MONTHLY" | "YEARLY") {
  return run(async () => { const a = await actionAuth(); return M.setBillingInterval(a.actor, interval); }, interval === "YEARLY" ? "Yearly plan selected" : "Monthly plan selected");
}
export async function upsertPostAction(id: string | null, input: In) {
  return run(async () => {
    const a = await actionAuth();
    // Optional weekly timetable when creating a class: checked before the class is saved.
    const tt = !id && input.timetable ? S.checkTimetable(input.timetable) : null;
    const p = await M.upsertPost(a.actor, id, input);
    if (tt) await S.scheduleSessions(a.actor, { ...(input.timetable as In), postId: p.id });
    return { id: p.id, sessions: tt?.starts.length ?? 0 };
  }, id ? "Class updated" : "Class created");
}
export async function setPostStatusAction(id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  return run(async () => { const a = await actionAuth(); await M.setPostStatus(a.actor, id, status); }, status === "PUBLISHED" ? "Published" : status === "ARCHIVED" ? "Archived" : "Moved to drafts");
}
export async function updateTeacherProfileAction(input: In) {
  return run(async () => { const a = await actionAuth(); await M.updateTeacherProfile(a.actor, input); }, "Profile saved");
}
export async function teacherReplyAction(chatId: string, input: { body: string }) {
  return run(async () => { const a = await actionAuth(); await M.sendTeacherMessage(a.actor, chatId, input); });
}
export async function setChatAiAction(chatId: string, enabled: boolean) {
  return run(async () => { const a = await actionAuth(); await M.setChatAi(a.actor, chatId, enabled); }, enabled ? "Assistant switched back on" : "You've taken over this chat");
}

// Live class sessions (teacher)
export async function scheduleSessionsAction(input: In) {
  return run(async () => { const a = await actionAuth(); const r = await S.scheduleSessions(a.actor, input); return r; }, "Scheduled — students who joined have been notified");
}
export async function updateSessionAction(id: string, input: In) {
  return run(async () => { const a = await actionAuth(); await S.updateSession(a.actor, id, input); }, "Session updated");
}
export async function cancelSessionAction(id: string) {
  return run(async () => { const a = await actionAuth(); await S.cancelSession(a.actor, id); }, "Session cancelled");
}

export async function classRosterAction(postId: string) {
  return run(async () => { const a = await actionAuth(); return M.classRoster(a.actor, postId); });
}
export async function enrollStudentAction(postId: string, input: In) {
  return run(async () => { const a = await actionAuth(); return M.enrollStudent(a.actor, postId, input); });
}
export async function removeStudentAction(enrollmentId: string) {
  return run(async () => { const a = await actionAuth(); await M.removeStudent(a.actor, enrollmentId); }, "Student removed");
}

// Posts by students (requirements)
export async function createRequestAction(input: In) {
  return run(async () => { const a = await actionAuth(); const r = await R.createRequest(a.actor, input); return { id: r.id }; }, "Posted — teachers can now see your requirement");
}
export async function updateRequestAction(id: string, input: In) {
  return run(async () => { const a = await actionAuth(); await R.updateRequest(a.actor, id, input); }, "Requirement updated");
}
export async function setRequestStatusAction(id: string, status: "OPEN" | "CLOSED") {
  return run(async () => { const a = await actionAuth(); await R.setRequestStatus(a.actor, id, status); }, status === "OPEN" ? "Reopened" : "Closed — teachers no longer see it");
}
export async function respondToRequestAction(id: string, input: In) {
  return run(async () => { const a = await actionAuth(); const r = await R.respondToRequest(a.actor, id, input); return r; }, "Sent — the student has been notified");
}

// Student
export async function openChatAction(postId: string) {
  return run(async () => { const a = await actionAuth(); const r = await M.openChat(a.actor, postId); return { chatId: r.chat.id }; });
}
export async function studentMessageAction(chatId: string, input: { body: string }) {
  return run(async () => { const a = await actionAuth(); return M.sendStudentMessage(a.actor, chatId, input); });
}
export async function quickQuestionAction(chatId: string, questionId: string) {
  return run(async () => { const a = await actionAuth(); await M.askQuickQuestion(a.actor, chatId, questionId); });
}
export async function joinPostAction(postId: string) {
  return run(async () => { const a = await actionAuth(); const r = await M.joinPost(a.actor, postId); return { created: r.created }; }, "You've joined this class");
}

// Both parties: polling
export async function chatMessagesAction(chatId: string) {
  return run(async () => {
    const a = await actionAuth();
    const r = await M.chatMessages(a.actor, chatId);
    return {
      aiEnabled: r.chat.aiEnabled, canEnableAi: r.chat.countsTowardQuota, role: r.role,
      messages: r.messages.map((m) => ({ id: m.id, role: m.role, body: m.body, at: m.createdAt.toISOString() })),
    };
  });
}

// Super Admin
export async function setChargeStatusAction(id: string, status: "DUE" | "PAID" | "WAIVED" | "REFUNDED") {
  return run(async () => { const a = await actionAuth(); await M.setEnrollmentStatus(a.actor, id, status); }, "Charge updated");
}
export async function setSubscriptionStatusAction(id: string, status: "DUE" | "PAID" | "WAIVED") {
  return run(async () => { const a = await actionAuth(); await M.setSubscriptionStatus(a.actor, id, status); }, "Subscription updated");
}
export async function recordPayoutAction(teacherId: string, input: In) {
  return run(async () => { const a = await actionAuth(); await M.recordPayout(a.actor, teacherId, input); }, "Payout recorded");
}
export async function setTeacherStatusAction(teacherId: string, status: "ACTIVE" | "SUSPENDED") {
  return run(async () => { const a = await actionAuth(); await M.setTeacherStatus(a.actor, teacherId, status); }, status === "SUSPENDED" ? "Teacher suspended" : "Teacher reactivated");
}

// ───────── QR payments ─────────
export async function submitSubscriptionProofAction(input: In) {
  return run(async () => { const a = await actionAuth(); return P.submitSubscriptionProof(a.actor, input); }, "Sent for approval. Your subscription activates once the Nexora Tutors team approves the payment.");
}
export async function reviewSubscriptionProofAction(id: string, approve: boolean, input?: In) {
  return run(async () => { const a = await actionAuth(); return P.reviewSubscriptionProof(a.actor, id, approve, typeof input?.note === "string" ? input.note : undefined); }, approve ? "Approved — subscription is active" : "Rejected — the teacher has been told why");
}
export async function setPlatformPayToAction(input: In) {
  return run(async () => { const a = await actionAuth(); await P.setPlatformPayTo(a.actor, input); }, "Payment QR saved");
}
export async function setTeacherQrAction(input: In) {
  return run(async () => { const a = await actionAuth(); await P.setTeacherQr(a.actor, input); }, "Payment QR saved");
}
export async function submitFeeProofAction(enrollmentId: string, input: In) {
  return run(async () => { const a = await actionAuth(); await P.submitFeeProof(a.actor, enrollmentId, input); }, "Sent to your teacher to confirm");
}
export async function confirmFeePaymentAction(enrollmentId: string, ok: boolean) {
  return run(async () => { const a = await actionAuth(); await P.confirmFeePayment(a.actor, enrollmentId, ok); }, ok ? "Payment confirmed" : "Sent back to the student");
}
