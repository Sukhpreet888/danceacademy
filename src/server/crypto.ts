import { randomBytes, createHash, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";
import bcrypt from "bcryptjs";

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}
export async function verifyPassword(pw: string, hash: string | null | undefined) {
  if (!hash) {
    // constant-ish time even when the user has no password
    await bcrypt.hash(pw, 4);
    return false;
  }
  return bcrypt.compare(pw, hash);
}
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
/** Random URL-safe token; only its SHA-256 hash is stored. */
export function createToken(bytes = 32) {
  const token = randomBytes(bytes).toString("base64url");
  return { token, hash: hashToken(token) };
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function shortRef(prefix: string) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(6);
  return prefix + "-" + Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
}

// ── Staff-viewable student passwords ──
// Only passwords set by academy staff are kept, encrypted with AES-256-GCM under STUDENT_PASSWORD_KEY
// and bound to the student row (AAD), so a copied ciphertext can't be read on another row.
function viewKey() {
  const k = process.env.STUDENT_PASSWORD_KEY;
  return k && k.length >= 32 ? createHash("sha256").update(k).digest() : null;
}
export function viewablePasswordsEnabled() {
  return !!viewKey();
}
export function sealStudentPassword(password: string, studentId: string): string | null {
  const key = viewKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(studentId));
  const ct = Buffer.concat([c.update(password, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}
export function openStudentPassword(sealed: string, studentId: string): string | null {
  const key = viewKey();
  const [v, iv, tag, ct] = sealed.split(":");
  if (!key || v !== "v1" || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    d.setAAD(Buffer.from(studentId));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
