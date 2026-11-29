import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";

const SECRET = process.env.ADMIN_SESSION_SECRET ?? "dev-fallback-secret";

function sign(payload: string): string {
  return createHmac("sha256", SECRET).update(payload).digest("hex");
}

/** Set an httpOnly session cookie valid for 24h */
export async function setAdminSession(): Promise<void> {
  const jar = await cookies();
  const exp = Date.now() + 86_400_000; // 24h
  const data = JSON.stringify({ role: "admin", exp });
  const sig = sign(data);
  jar.set("__mh_admin", `${Buffer.from(data).toString("base64")}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 86_400,
  });
}

/** Validate the admin session cookie; returns true if valid */
export async function isAdmin(): Promise<boolean> {
  const jar = await cookies();
  const cookie = jar.get("__mh_admin")?.value;
  if (!cookie) return false;
  const [b64, sig] = cookie.split(".");
  if (!b64 || !sig) return false;
  try {
    const data = Buffer.from(b64, "base64").toString();
    const expected = sign(data);
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
    const parsed = JSON.parse(data);
    if (parsed.exp < Date.now()) return false;
    return parsed.role === "admin";
  } catch {
    return false;
  }
}

/** Clear admin session */
export async function clearAdminSession(): Promise<void> {
  const jar = await cookies();
  jar.delete("__mh_admin");
}
