import { cookies } from "next/headers";
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from "crypto";

const SECRET = process.env.USER_SESSION_SECRET ?? process.env.ADMIN_SESSION_SECRET ?? "user-session-dev-secret-key-32ch";
const COOKIE_NAME = "__mh_user_session";

export interface UserSessionPayload {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  exp: number;
}

/**
 * Hash a password using Node.js built-in crypto.scryptSync
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

/**
 * Verify a plain password against salt:hash
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = scryptSync(password, salt, 64);
    return timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

function sign(payload: string): string {
  return createHmac("sha256", SECRET).update(payload).digest("hex");
}

/**
 * Issue secure httpOnly session cookie for registered customer (valid 30 days)
 */
export async function setUserSession(user: { id: string; email: string; name: string; phone?: string | null }): Promise<void> {
  const jar = await cookies();
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
  const data: UserSessionPayload = {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    exp,
  };
  const jsonStr = JSON.stringify(data);
  const sig = sign(jsonStr);
  const token = `${Buffer.from(jsonStr).toString("base64")}.${sig}`;

  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

/**
 * Retrieve and verify logged-in customer session
 */
export async function getUserSession(): Promise<UserSessionPayload | null> {
  try {
    const jar = await cookies();
    const token = jar.get(COOKIE_NAME)?.value;
    if (!token) return null;

    const [b64, sig] = token.split(".");
    if (!b64 || !sig) return null;

    const jsonStr = Buffer.from(b64, "base64").toString("utf-8");
    const expectedSig = sign(jsonStr);
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;

    const parsed: UserSessionPayload = JSON.parse(jsonStr);
    if (parsed.exp < Date.now()) return null;

    return parsed;
  } catch {
    return null;
  }
}

/**
 * Clear customer session cookie
 */
export async function clearUserSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}
