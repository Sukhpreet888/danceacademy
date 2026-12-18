"use server";
import { run } from "../web/action";
import { actionAuth, getRequestMeta } from "../web/session";
import * as M from "../marketplace/service";
import * as S from "../marketplace/sessions";
import * as P from "../marketplace/payments";
import * as TU from "../marketplace/tutoring";
import * as SS from "../marketplace/student-signup";
import * as DM from "../marketplace/demos";
import * as MT from "../marketplace/my-teacher";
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

/** Student sign-up, step 1: details. Either emails a code ({ email }) or signs the student straight in ({ to }). */
export async function learnerSignupAction(input: In & { next?: string }) {
  return run(async () => {
    const meta = await getRequestMeta();
    const r = await SS.startStudentSignup(input, meta);
    if (r.needsCode) return { codeSentTo: r.email };
    const { token } = await authSvc.startSession(r.user, meta);
    await setSessionCookie(token);
    return { to: safeNext(input.next) ?? "/learn" };
  });
}
/** Student sign-up, step 2: the 6-digit email code. */
export async function verifyStudentCodeAction(input: { email: string; code: string; next?: string }) {
  return run(async () => {
    const meta = await getRequestMeta();
    const user = await SS.verifyStudentSignup(input, meta);
    const { token } = await authSvc.startSession(user, meta);
    await setSessionCookie(token);
    return { to: safeNext(input.next) ?? "/learn" };
  });
}
export async function resendStudentCodeAction(email: string) {
  return run(async () => { await SS.resendStudentCode(email, await getRequestMeta()); }, "New code sent");
}

// Teacher
export async function becomeTeacherAction() {
  return run(async () => { const a = await actionAuth(); await M.becomeTeacher(a.actor, await refCode()); return { to: "/t/profile" }; }, "You're a teacher now — set up your profile");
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
export async function updateTeachingAction(input: In) {
  return run(async () => { const a = await actionAuth(); await TU.updateTeaching(a.actor, input); }, "Teaching details saved");
}
export async function updateMeetingLinkAction(input: In) {
  return run(async () => { const a = await actionAuth(); await TU.updateMeetingLink(a.actor, input); }, "Class link saved");
}
export async function setTeacherSlotsAction(slots: { weekday: number; startHour: number }[]) {
  return run(async () => { const a = await actionAuth(); return TU.setTeacherSlots(a.actor, { slots }); }, "Time slots saved");
}
export async function setSubjectListAction(input: In) {
  return run(async () => { const a = await actionAuth(); await TU.setSubjectList(a.actor, input); }, "Subject list saved");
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

// Student
export async function joinPostAction(postId: string) {
  return run(async () => { const a = await actionAuth(); const r = await M.joinPost(a.actor, postId); return { created: r.created }; }, "You've joined this class");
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

// Student: subject / board / time, and demo classes
export async function setStudentPreferenceAction(input: In) {
  return run(async () => { const a = await actionAuth(); const p = await DM.setStudentPreference(a.actor, input); return { id: p.id }; }, "Saved");
}
export async function bookDemoAction(teacherId: string, requestId?: string) {
  return run(async () => { const a = await actionAuth(); await DM.bookDemo(a.actor, { teacherId, requestId }); }, "Demo booked");
}
export async function submitDemoFeeProofAction(id: string, input: In) {
  return run(async () => { const a = await actionAuth(); await DM.submitDemoFeeProof(a.actor, id, input); }, "Sent — we'll approve it soon");
}
export async function reviewDemoFeeAction(id: string, approve: boolean, input?: In) {
  return run(async () => { const a = await actionAuth(); await DM.reviewDemoFee(a.actor, id, approve, typeof input?.note === "string" ? input.note : undefined); }, approve ? "Approved — the student can book demos" : "Rejected — the student has been told why");
}
export async function cancelDemoAction(id: string) {
  return run(async () => { const a = await actionAuth(); await DM.cancelDemo(a.actor, id); }, "Demo cancelled");
}

// Student's chosen teacher and weekly classes
export async function chooseTeacherAction(teacherId: string, requestId?: string) {
  return run(async () => { const a = await actionAuth(); await MT.chooseTeacher(a.actor, { teacherId, requestId }); }, "Teacher chosen");
}
export async function submitClassProofAction(classId: string, input: In) {
  return run(async () => { const a = await actionAuth(); await MT.submitClassProof(a.actor, classId, input); }, "Sent to your teacher");
}
export async function confirmClassPaymentAction(classId: string, ok: boolean) {
  return run(async () => { const a = await actionAuth(); await MT.confirmClassPayment(a.actor, classId, ok); }, ok ? "Marked paid" : "Sent back to the student");
}
export async function cancelTutorClassAction(classId: string) {
  return run(async () => { const a = await actionAuth(); await MT.cancelTutorClass(a.actor, classId); }, "Class cancelled");
}
export async function setSlotLinkAction(weekday: number, startHour: number, input: In) {
  return run(async () => { const a = await actionAuth(); await TU.setSlotLink(a.actor, { ...(input as object), weekday, startHour }); }, "Meeting link saved");
}
