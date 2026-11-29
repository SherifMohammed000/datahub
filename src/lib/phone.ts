/** Ghana phone-number helpers — shared by client & server */

export const PREFIX_MAP: Record<string, string[]> = {
  mtn: ["024", "025", "053", "054", "055", "059"],
  telecel: ["020", "050"],
  at: ["026", "027", "056", "057"],
};

/** Strip to digits, normalise +233 → 0 prefix */
export function cleanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("233") && digits.length === 12) return "0" + digits.slice(3);
  return digits;
}

/** Detect network code from Ghana phone prefix */
export function detectNetwork(phone: string): string | null {
  const clean = cleanPhone(phone);
  if (clean.length < 3) return null;
  const pfx = clean.slice(0, 3);
  for (const [net, arr] of Object.entries(PREFIX_MAP)) {
    if (arr.includes(pfx)) return net;
  }
  return null;
}

/** Validate 10-digit Ghana mobile number */
export function validateGhanaPhone(phone: string): { ok: boolean; clean: string; error?: string } {
  const clean = cleanPhone(phone);
  if (clean.length !== 10 || !clean.startsWith("0"))
    return { ok: false, clean, error: "Enter a valid 10-digit Ghana phone number (e.g. 0244123456)." };
  return { ok: true, clean };
}
