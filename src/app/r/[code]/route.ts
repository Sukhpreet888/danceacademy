import { NextResponse, type NextRequest } from "next/server";
import { cleanRefCode, REF_COOKIE } from "@/server/affiliates/service";
import { MARKET } from "@/lib/marketplace";

/** Affiliate referral link: remembers the code, then sends the visitor to teacher sign-up. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanRefCode((await params).code);
  const res = NextResponse.redirect(new URL("/signup/teacher", req.url));
  // First link wins: an existing referral cookie is not overwritten.
  if (code && !req.cookies.get(REF_COOKIE)) {
    res.cookies.set(REF_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MARKET.referralCookieDays * 86400 });
  }
  return res;
}
