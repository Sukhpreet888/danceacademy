import { getAuth } from "@/server/web/session";
import { recordingLinkFor } from "@/server/video/recordings";

export const dynamic = "force-dynamic";

/** Opens a class recording: only for the teacher and student of that demo or class, and the Super Admin. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuth();
  if (!auth) return new Response("Please sign in", { status: 401 });
  const link = await recordingLinkFor({ userId: auth.user.id, as: auth.user.isSuperAdmin ? "ADMIN" : "MEMBER" }, id).catch(() => null);
  if (!link) return new Response("Recording not found", { status: 404 });
  return Response.redirect(link, 302);
}
