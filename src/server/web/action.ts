import { ZodError } from "zod";
import { after } from "next/server";
import { AppError } from "../errors";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Uniform error handling for server actions: validation → field errors, domain errors → message, rest → generic. */
export async function run<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    kickDelivery();
    return { ok: true, data, message };
  } catch (e) {
    if (e instanceof ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const i of e.issues) fieldErrors[i.path.join(".") || "form"] ??= i.message;
      return { ok: false, error: e.issues[0]?.message ? `Please check the form: ${e.issues[0].path.join(".") || ""} ${e.issues[0].message}`.replace(/:\s+/, ": ") : "Invalid input", fieldErrors };
    }
    if (e instanceof AppError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    console.error("[action] unexpected error", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/**
 * Deliver any messages the action just queued right after the response is sent, instead of
 * waiting for the scheduler (Vercel Hobby only runs crons daily). Safe to overlap: rows are
 * claimed with FOR UPDATE SKIP LOCKED, and failures still retry on the next tick.
 */
function kickDelivery() {
  try {
    after(async () => {
      try {
        const { processNotificationQueue } = await import("../notify/dispatcher");
        await processNotificationQueue(25, { newestFirst: true });
      } catch (e) {
        console.error("[notify] immediate delivery failed", e);
      }
    });
  } catch {
    /* outside a request (scripts/tests) — the worker or cron delivers instead */
  }
}
