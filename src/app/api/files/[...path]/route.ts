import { readStored } from "@/server/storage";

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const key = path.join("/");
  if (!/^img\/\d{4}\/\d{2}\/[a-f0-9]{24}\.(png|jpg|webp|gif)$/.test(key)) return new Response("Not found", { status: 404 });
  const f = await readStored(key);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": f.contentType, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
