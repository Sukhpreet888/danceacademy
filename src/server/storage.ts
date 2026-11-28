import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";

export interface StorageAdapter { put(key: string, data: Buffer, contentType: string): Promise<string> }

const ROOT = path.join(process.cwd(), "storage", "uploads");

class LocalStorage implements StorageAdapter {
  async put(key: string, data: Buffer) {
    const file = path.join(ROOT, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
    return `/api/files/${key}`;
  }
}

/** Supabase Storage via REST, using the service-role key server-side only. */
class SupabaseStorage implements StorageAdapter {
  async put(key: string, data: Buffer, contentType: string) {
    const url = process.env.SUPABASE_URL!, bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "uploads";
    const res = await fetch(`${url}/storage/v1/object/${bucket}/${key}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": contentType, "x-upsert": "false" },
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
    return `${url}/storage/v1/object/public/${bucket}/${key}`;
  }
}

export const storage: StorageAdapter = process.env.STORAGE_PROVIDER === "supabase" ? new SupabaseStorage() : new LocalStorage();

export const ALLOWED_IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
export const MAX_UPLOAD = 2 * 1024 * 1024;

/** Verify magic bytes so a renamed file can't masquerade as an image. */
export function sniffImage(buf: Buffer): string | null {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(0, 3).toString() === "GIF") return "image/gif";
  return null;
}

export function newKey(prefix: string, ext: string) {
  const d = new Date();
  return `${prefix}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomBytes(12).toString("hex")}.${ext}`;
}

export async function readLocal(key: string) {
  const file = path.normalize(path.join(ROOT, key));
  if (!file.startsWith(ROOT + path.sep)) throw new Error("Invalid path");
  return readFile(file);
}
