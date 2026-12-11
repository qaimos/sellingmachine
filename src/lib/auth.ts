import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { Scope } from "./guardrails";

const ADMIN_COOKIE = "sm_admin";
export const STORE_COOKIE = "sm_admin_store";
const KEY_FLASH = "sm_key_flash";

export function signAdminSession(password: string, now = Date.now()): string {
  const exp = String(now + 7 * 24 * 60 * 60 * 1000);
  const payload = `v1.${exp}`;
  const sig = createHmac("sha256", password).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminSession(token: string | undefined, password: string | undefined, now = Date.now()): boolean {
  if (!token || !password) return false;
  const [version, exp, sig] = token.split(".");
  if (version !== "v1" || !exp || !sig) return false;
  const expected = createHmac("sha256", password).update(`${version}.${exp}`).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  return Number(exp) > now;
}

export async function adminAuthed(): Promise<boolean> {
  const jar = await cookies();
  return verifyAdminSession(jar.get(ADMIN_COOKIE)?.value, process.env.ADMIN_PASSWORD);
}

export async function setAdminCookie(): Promise<void> {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("ADMIN_PASSWORD is not set.");
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, signAdminSession(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearAdminCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateApiKey(scope: Scope): { token: string; prefix: string; hash: string } {
  const token = `sm_${scope}_${randomBytes(24).toString("base64url")}`;
  return { token, prefix: token.slice(0, 16), hash: hashApiKey(token) };
}

export async function flashApiKey(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(KEY_FLASH, token, { httpOnly: true, sameSite: "lax", path: "/admin/settings", maxAge: 120 });
}

export async function takeFlashedApiKey(): Promise<string | undefined> {
  const jar = await cookies();
  const value = jar.get(KEY_FLASH)?.value;
  if (value) jar.delete(KEY_FLASH);
  return value;
}

export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}
