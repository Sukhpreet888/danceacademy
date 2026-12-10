import { NextResponse } from "next/server";
import { getAuth } from "@/server/web/session";
import { rateLimit } from "@/server/rate-limit";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD, newKey, putPrivate, sniffImage, storage } from "@/server/storage";

/** Image upload. `?kind=proof` stores a private payment screenshot (only its uploader, the payee and Super Admins can open it). */
export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try { await rateLimit(`upload:${auth.user.id}`, 60, 3600); } catch { return NextResponse.json({ error: "Too many uploads" }, { status: 429 }); }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_UPLOAD) return NextResponse.json({ error: "Images must be under 2 MB" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buf);
  if (!type || !ALLOWED_IMAGE_TYPES[type]) return NextResponse.json({ error: "Only PNG, JPEG, WebP or GIF images are allowed" }, { status: 400 });
  const ext = ALLOWED_IMAGE_TYPES[type];
  const url = new URL(req.url).searchParams.get("kind") === "proof"
    ? await putPrivate(newKey("proof", ext), buf, type, auth.user.id)
    : await storage.put(newKey("img", ext), buf, type);
  return NextResponse.json({ url });
}
