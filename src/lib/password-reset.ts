import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { maskPhone, validateGhanaPhone } from "./phone";
import { verifyPassword } from "./user-auth";
import { sendMnotifySms, isMnotifyConfigured } from "./notifications/mnotify";
import {
  deletePasswordResetToken,
  getAdminCredentials,
  getPasswordResetToken,
  incrementPasswordResetAttempts,
  savePasswordResetToken,
} from "./firestore";

const RESET_SECRET =
  process.env.USER_SESSION_SECRET ??
  process.env.ADMIN_SESSION_SECRET ??
  "mashahub-password-reset-secret";

const OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between SMS sends
const MAX_OTP_ATTEMPTS = 5;

export function cleanEnvValue(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Resolve active admin email, optional Firestore passwordHash / recoveryPhone, and env defaults.
 */
export async function getActiveAdminAuthConfig() {
  const envEmail = cleanEnvValue(
    process.env.ADMIN_EMAIL,
    "admin@mashahub.com"
  ).toLowerCase();
  const envPass = cleanEnvValue(process.env.ADMIN_PASSWORD, "admin123");
  const envRecoveryPhone = cleanEnvValue(process.env.ADMIN_RECOVERY_PHONE, "");
  let stored = null;
  try {
    stored = await getAdminCredentials();
  } catch (err) {
    console.warn("[admin-auth] getAdminCredentials failed, using env fallback", err);
  }

  return {
    email: stored?.email ? stored.email.trim().toLowerCase() : envEmail,
    storedPasswordHash: stored?.passwordHash ?? null,
    envPass,
    recoveryPhone: stored?.recoveryPhone ?? (envRecoveryPhone || null),
  };
}

/**
 * Verify submitted email/password against active admin credentials (Firestore override or env).
 */
export async function verifyAdminCredentials(
  email: unknown,
  password: unknown
): Promise<{
  ok: boolean;
  emailMatches: boolean;
  passwordMatches: boolean;
  submittedEmail: string;
  config: Awaited<ReturnType<typeof getActiveAdminAuthConfig>>;
}> {
  const submittedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const submittedPass = typeof password === "string" ? password : "";
  const config = await getActiveAdminAuthConfig();

  const emailMatches = Boolean(submittedEmail) && submittedEmail === config.email;
  const passwordMatches = config.storedPasswordHash
    ? verifyPassword(submittedPass, config.storedPasswordHash)
    : submittedPass === config.envPass;

  return {
    ok: emailMatches && passwordMatches,
    emailMatches,
    passwordMatches,
    submittedEmail,
    config,
  };
}

function hashResetCode(scope: "customer" | "admin", email: string, code: string): string {
  return createHmac("sha256", RESET_SECRET)
    .update(`${scope}:${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

export function resetTokenId(scope: "customer" | "admin", targetId: string): string {
  return `${scope}_${targetId}`;
}

/**
 * Generate and SMS a 6-digit password reset OTP using mNotify.
 */
export async function issueSmsResetOtp(params: {
  scope: "customer" | "admin";
  targetId: string;
  email: string;
  phone: string | null | undefined;
}): Promise<{ ok: boolean; status: number; maskedPhone?: string; error?: string }> {
  if (!isMnotifyConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "SMS password reset is unavailable because MNOTIFY_API_KEY is not configured.",
    };
  }

  const validPhone = validateGhanaPhone(params.phone ?? "");
  if (!validPhone.ok) {
    return {
      ok: false,
      status: 400,
      error: "No valid Ghana phone number is linked to this account for SMS recovery.",
    };
  }

  const id = resetTokenId(params.scope, params.targetId);
  const existing = await getPasswordResetToken(id);
  if (existing) {
    const ageMs = Date.now() - Date.parse(existing.createdAt);
    if (Number.isFinite(ageMs) && ageMs < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - ageMs) / 1000));
      return {
        ok: false,
        status: 429,
        error: `Please wait ${waitSec}s before requesting another reset code.`,
      };
    }
  }

  const code = String(randomInt(100000, 1000000));
  const now = Date.now();
  const brand = (process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub").trim() || "MashaHub";

  await savePasswordResetToken({
    id,
    scope: params.scope,
    targetId: params.targetId,
    email: params.email.trim().toLowerCase(),
    codeHash: hashResetCode(params.scope, params.email, code),
    attempts: 0,
    expiresAt: new Date(now + OTP_TTL_MS).toISOString(),
    createdAt: new Date(now).toISOString(),
  });

  const label = params.scope === "admin" ? "admin password reset" : "password reset";
  const smsRes = await sendMnotifySms({
    recipients: [validPhone.clean],
    message: `${brand}: Your ${label} code is ${code}. It expires in 15 minutes.`,
  });

  if (!smsRes.ok) {
    await deletePasswordResetToken(id).catch(() => {});
    return {
      ok: false,
      status: 502,
      error: "Failed to send SMS reset code right now. Please try again shortly.",
    };
  }

  return {
    ok: true,
    status: 200,
    maskedPhone: maskPhone(validPhone.clean),
  };
}

/**
 * Verify a submitted 6-digit OTP and delete the token on success or lockout.
 */
export async function verifyAndConsumeResetOtp(params: {
  scope: "customer" | "admin";
  targetId: string;
  email: string;
  code: string;
}): Promise<{ ok: boolean; status: number; error?: string }> {
  const id = resetTokenId(params.scope, params.targetId);
  const token = await getPasswordResetToken(id);

  if (!token || token.email !== params.email.trim().toLowerCase()) {
    return {
      ok: false,
      status: 400,
      error: "No active reset code found. Please request a new code.",
    };
  }

  if (Date.parse(token.expiresAt) < Date.now()) {
    await deletePasswordResetToken(id);
    return {
      ok: false,
      status: 400,
      error: "Reset code has expired. Please request a new code.",
    };
  }

  if ((token.attempts ?? 0) >= MAX_OTP_ATTEMPTS) {
    await deletePasswordResetToken(id);
    return {
      ok: false,
      status: 429,
      error: "Too many invalid attempts. Please request a new reset code.",
    };
  }

  const submittedHash = hashResetCode(params.scope, params.email, params.code);
  const a = Buffer.from(submittedHash, "utf8");
  const b = Buffer.from(token.codeHash, "utf8");
  const matches = a.length === b.length && timingSafeEqual(a, b);

  if (!matches) {
    await incrementPasswordResetAttempts(id);
    return {
      ok: false,
      status: 400,
      error: "Invalid reset code. Please check the SMS code and try again.",
    };
  }

  await deletePasswordResetToken(id);
  return { ok: true, status: 200 };
}
