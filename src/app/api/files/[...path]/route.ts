import { readLocal, ALLOWED_IMAGE_TYPES } from "@/server/storage";

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const key = path.join("/");
  if (!/^img\/\d{4}\/\d{2}\/[a-f0-9]{24}\.(png|jpg|webp|gif)$/.test(key)) return new Response("Not found", { status: 404 });
  try {
    const data = await readLocal(key);
    const ext = key.split(".").pop()!;
    const type = Object.entries(ALLOWED_IMAGE_TYPES).find(([, e]) => e === ext)![0];
    return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
