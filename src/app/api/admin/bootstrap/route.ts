import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { safeEqual } from "@/server/crypto";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * One-time demo-data bootstrap for a fresh hosted database.
 * Protected by CRON_SECRET and refuses to run once any user exists, so it can never overwrite real data.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !got || !safeEqual(got, secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.ALLOW_DEMO_BOOTSTRAP !== "true") return NextResponse.json({ error: "Bootstrap disabled" }, { status: 403 });
  if ((await prisma.user.count()) > 0) return NextResponse.json({ error: "Database already has users; refusing to seed" }, { status: 409 });
  const log: string[] = [];
  const started = Date.now();
  const { seedDemo } = await import("@/server/seed/demo");
  await seedDemo((m) => log.push(m));
  return NextResponse.json({ ok: true, seconds: Math.round((Date.now() - started) / 1000), log });
}
