const DEFAULT_SUPPORT_PHONE = "0256833650";

export function normalizeSupportPhone(raw?: string): {
  display: string;
  telHref: string;
  waDigits: string;
} {
  const input = (raw ?? process.env.NEXT_PUBLIC_BRAND_SUPPORT_PHONE ?? "").trim();
  const digitsOnly = input.replace(/\D/g, "");

  let waDigits = "";
  let display = DEFAULT_SUPPORT_PHONE;

  if (digitsOnly.length === 10 && digitsOnly.startsWith("0")) {
    waDigits = `233${digitsOnly.slice(1)}`;
    display = digitsOnly;
  } else if (digitsOnly.length === 12 && digitsOnly.startsWith("233")) {
    waDigits = digitsOnly;
    display = `0${digitsOnly.slice(3)}`;
  } else if (digitsOnly.length >= 9) {
    waDigits = digitsOnly;
    display = input || digitsOnly;
  } else {
    waDigits = `233${DEFAULT_SUPPORT_PHONE.slice(1)}`;
    display = DEFAULT_SUPPORT_PHONE;
  }

  return {
    display,
    telHref: `tel:+${waDigits}`,
    waDigits,
  };
}

export interface WhatsAppOrderContext {
  orderRef?: string;
  bundleName?: string;
  networkName?: string;
  recipientPhone?: string;
  status?: string;
  customMessage?: string;
}

export function buildWhatsAppSupportUrl(ctx?: WhatsAppOrderContext): string {
  const { waDigits } = normalizeSupportPhone();
  const brandName = (process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub").trim() || "MashaHub";

  let text = `Hello ${brandName} Support, I need help.`;
  if (ctx?.customMessage?.trim()) {
    text = ctx.customMessage.trim();
  } else if (ctx?.orderRef) {
    const details = [
      ctx.networkName && ctx.bundleName ? `${ctx.networkName} ${ctx.bundleName}` : ctx.bundleName,
      ctx.recipientPhone ? `Recipient: ${ctx.recipientPhone}` : null,
      ctx.status ? `Status: ${ctx.status}` : null,
    ]
      .filter(Boolean)
      .join(", ");
    text = `Hello ${brandName} Support, I need assistance with order ${ctx.orderRef}${
      details ? ` (${details})` : ""
    }.`;
  }

  return `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;
}
