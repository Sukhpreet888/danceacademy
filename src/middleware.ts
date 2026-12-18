import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/admin", "/account", "/t", "/learn", "/affiliate", "/meet"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PROTECTED.some((p) => pathname === p.replace(/\/$/, "") || pathname.startsWith(p.endsWith("/") ? p : p + "/")) && !req.cookies.get("bw_session")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.startsWith("/admin") ? "/superadminlogin" : "/login";
    url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*", "/account/:path*", "/t", "/t/:path*", "/learn", "/learn/:path*", "/affiliate", "/affiliate/:path*", "/meet/:path*"] };
