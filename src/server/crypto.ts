import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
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
