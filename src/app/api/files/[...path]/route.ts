import { readStored } from "@/server/storage";
import { getAuth } from "@/server/web/session";
import { asPlatform } from "@/server/db";

const PUBLIC_KEY = /^img\/\d{4}\/\d{2}\/[a-f0-9]{24}\.(png|jpg|webp|gif)$/;
const PROOF_KEY = /^proof\/\d{4}\/\d{2}\/[a-f0-9]{24}\.(png|jpg|webp|gif)$/;

/** Payment screenshots: the uploader, the person being paid (teacher for class fees) and Super Admins. */
async function mayViewProof(key: string) {
  const auth = await getAuth();
  if (!auth) return false;
  if (auth.user.isSuperAdmin) return true;
  const uid = auth.user.id, url = `/api/files/${key}`;
  return asPlatform(async (tx) => {
    const [file, sub, fee] = await Promise.all([
      tx.storedFile.findUnique({ where: { key }, select: { uploadedById: true } }),
      tx.teacherSubscription.findFirst({ where: { proofUrl: url, teacherUserId: uid }, select: { id: true } }),
      tx.postEnrollment.findFirst({ where: { proofUrl: url, OR: [{ studentUserId: uid }, { teacherUserId: uid }] }, select: { id: true } }),
    ]);
    return file?.uploadedById === uid || !!sub || !!fee;
  });
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const key = path.join("/");
  const isProof = PROOF_KEY.test(key);
  if (!isProof && !PUBLIC_KEY.test(key)) return new Response("Not found", { status: 404 });
  if (isProof && !(await mayViewProof(key))) return new Response("Not found", { status: 404 });
  const f = await readStored(key);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.contentType,
      "Cache-Control": isProof ? "private, no-store" : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
