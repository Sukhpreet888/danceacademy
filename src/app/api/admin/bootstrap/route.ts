import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { safeEqual } from "@/server/crypto";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * One-time demo-data bootstrap for a fresh hosted database.
 * Requires ALLOW_DEMO_BOOTSTRAP=true and either `Authorization: Bearer $CRON_SECRET` (POST)
 * or `?token=$BOOTSTRAP_TOKEN` (GET, for environments that cannot send headers).
 * Refuses to run once any user exists, so it can never overwrite real data.
 * Remove ALLOW_DEMO_BOOTSTRAP and BOOTSTRAP_TOKEN after use.
 */
async function handle(authorised: boolean) {
  if (process.env.ALLOW_DEMO_BOOTSTRAP !== "true") return NextResponse.json({ error: "Bootstrap disabled" }, { status: 403 });
  if (!authorised) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((await prisma.user.count()) > 0) return NextResponse.json({ error: "Database already has users; refusing to seed" }, { status: 409 });
  const log: string[] = [];
  const started = Date.now();
  const { seedDemo } = await import("@/server/seed/demo");
  await seedDemo((m) => log.push(m));
  return NextResponse.json({ ok: true, seconds: Math.round((Date.now() - started) / 1000), log });
}

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return handle(!!secret && !!got && safeEqual(got, secret));
}

export async function GET(req: Request) {
  const secret = process.env.BOOTSTRAP_TOKEN;
  const got = new URL(req.url).searchParams.get("token") ?? "";
  return handle(!!secret && secret.length >= 32 && !!got && safeEqual(got, secret));
}
