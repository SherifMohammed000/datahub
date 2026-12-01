/** Ghana phone-number helpers — shared by client & server */

export const PREFIX_MAP: Record<string, string[]> = {
  YELLO: ["024", "025", "053", "054", "055", "059"],
  mtn_xpress: ["024", "025", "053", "054", "055", "059"],
  TELECEL: ["020", "050"],
  AT_PREMIUM: ["026", "027", "056", "057"],
  AT_BIGTIME: ["026", "027", "056", "057"],
};

/** Strip to digits, normalise +233 → 0 prefix */
export function cleanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("233") && digits.length === 12) return "0" + digits.slice(3);
  return digits;
}

/** Detect default networkKey from Ghana phone prefix */
export function detectNetwork(phone: string): string | null {
  const clean = cleanPhone(phone);
  if (clean.length < 3) return null;
  const pfx = clean.slice(0, 3);
  if (PREFIX_MAP.YELLO.includes(pfx)) return "YELLO";
  if (PREFIX_MAP.TELECEL.includes(pfx)) return "TELECEL";
  if (PREFIX_MAP.AT_PREMIUM.includes(pfx)) return "AT_PREMIUM";
  return null;
}

/** Check if a networkKey matches a phone's telco family */
export function isNetworkFamilyMatch(networkKey: string, detectedKey: string | null): boolean {
  if (!detectedKey) return false;
  if (networkKey === detectedKey) return true;
  if ((networkKey === "YELLO" || networkKey === "mtn_xpress") && (detectedKey === "YELLO" || detectedKey === "mtn_xpress")) {
    return true;
  }
  if ((networkKey === "AT_PREMIUM" || networkKey === "AT_BIGTIME") && (detectedKey === "AT_PREMIUM" || detectedKey === "AT_BIGTIME")) {
    return true;
  }
  return false;
}

/** Validate 10-digit Ghana mobile number */
export function validateGhanaPhone(phone: string): { ok: boolean; clean: string; error?: string } {
  const clean = cleanPhone(phone);
  if (clean.length !== 10 || !clean.startsWith("0"))
    return { ok: false, clean, error: "Enter a valid 10-digit Ghana phone number (e.g. 0244123456)." };
  return { ok: true, clean };
}

/** Partially mask a phone number for admin logs (e.g. 024****456) */
export function maskPhone(phone: string): string {
  const clean = cleanPhone(phone);
  if (clean.length < 6) return "***";
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

/** Mask an API key for admin logs (e.g. sk_819b***955) */
export function maskSecret(secret: string): string {
  const s = (secret || "").trim();
  if (!s) return "(unset)";
  if (s.length <= 10) return "***";
  return `${s.slice(0, 7)}***${s.slice(-4)}`;
}
