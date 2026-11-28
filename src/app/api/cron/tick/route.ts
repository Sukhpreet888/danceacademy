import { NextResponse } from "next/server";
import { safeEqual } from "@/server/crypto";
import { runTick } from "@/server/jobs/tick";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Scheduler entry point for hosted cron (e.g. Vercel Cron every 5 min). Protected by CRON_SECRET. */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !got || !safeEqual(got, secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const maintenance = new URL(req.url).searchParams.get("maintenance") === "1" || new Date().getUTCMinutes() < 5;
  return NextResponse.json(await runTick({ maintenance }));
}
export const GET = handle;
export const POST = handle;
