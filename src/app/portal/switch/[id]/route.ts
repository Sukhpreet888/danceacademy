import { NextResponse } from "next/server";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = NextResponse.redirect(new URL("/portal", req.url));
  if (/^[0-9a-f-]{36}$/.test(id)) res.cookies.set("bw_student", id, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  return res;
}
