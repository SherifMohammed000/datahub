import { cleanPhone, maskPhone } from "@/lib/phone";
import {
  claimOrderSmsNotification,
  updateOrderRecord,
  type OrderRecord,
} from "@/lib/firestore";

const DEFAULT_BASE_URL = "https://api.mnotify.com";
const DEFAULT_TIMEOUT_MS = 6000;

export interface MnotifySmsResult {
  ok: boolean;
  skipped?: boolean;
  campaignId?: string;
  creditLeft?: number;
  message: string;
}

function getMnotifyConfig() {
  const apiKey = (process.env.MNOTIFY_API_KEY ?? "").trim();
  const baseUrl = (process.env.MNOTIFY_BASE_URL ?? DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const rawSender = (
    process.env.MNOTIFY_SENDER_ID ??
    process.env.NEXT_PUBLIC_BRAND_NAME ??
    "MashaHub"
  ).trim();
  // mNotify Sender ID max length is 11 characters
  const sender = (rawSender || "MashaHub").slice(0, 11);
  const timeoutMs = Math.max(
    1000,
    Number(process.env.MNOTIFY_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS
  );
  const brandName = (process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub").trim() || "MashaHub";

  return { apiKey, baseUrl, sender, timeoutMs, brandName };
}

export function isMnotifyConfigured(): boolean {
  return getMnotifyConfig().apiKey.length > 0;
}

/**
 * Send an SMS via mNotify Ghana v2 Quick Send endpoint.
 * Never throws; returns structured result and never exposes the API key.
 */
export async function sendMnotifySms(params: {
  recipients: string[];
  message: string;
}): Promise<MnotifySmsResult> {
  const { apiKey, baseUrl, sender, timeoutMs } = getMnotifyConfig();
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      message: "MNOTIFY_API_KEY is not configured.",
    };
  }

  const normalizedRecipients = Array.from(
    new Set(
      params.recipients
        .map((r) => cleanPhone(r))
        .filter((p) => p.length === 10 && p.startsWith("0"))
    )
  );

  if (normalizedRecipients.length === 0) {
    return {
      ok: false,
      message: "No valid Ghana phone number for SMS notification.",
    };
  }

  const url = `${baseUrl}/api/sms/quick?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        recipient: normalizedRecipients,
        sender,
        message: params.message,
        is_schedule: false,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const code = data?.code !== undefined ? String(data.code) : "";
    const status = typeof data?.status === "string" ? data.status.toLowerCase() : "";
    const msg = typeof data?.message === "string" ? data.message : `HTTP ${res.status}`;
    const summary =
      data?.summary && typeof data.summary === "object"
        ? (data.summary as Record<string, unknown>)
        : null;

    if (res.ok && (code === "2000" || status === "success")) {
      return {
        ok: true,
        campaignId: summary?._id ? String(summary._id) : undefined,
        creditLeft:
          typeof summary?.credit_left === "number" ? summary.credit_left : undefined,
        message: msg,
      };
    }

    return {
      ok: false,
      message: `mNotify error (HTTP ${res.status}${code ? `, code ${code}` : ""}): ${msg}`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      message: isAbort
        ? `mNotify request timed out after ${timeoutMs}ms`
        : "Network error communicating with mNotify",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function dispatchOrderStageSms(
  order: OrderRecord,
  stage: "purchase" | "delivery",
  message: string
): Promise<void> {
  if (!isMnotifyConfigured()) return;

  const claimed = await claimOrderSmsNotification(order.reference, stage);
  if (!claimed) return;

  const targetPhone = order.customerPhone || order.recipientPhone;
  const label = stage === "purchase" ? "Purchase" : "Delivery";
  const prefix = stage === "purchase" ? "SMS_PURCHASE" : "SMS_DELIVERY";

  const res = await sendMnotifySms({
    recipients: [targetPhone],
    message,
  });

  await updateOrderRecord(
    order.reference,
    {},
    {
      event: res.ok ? `${prefix}_SENT` : `${prefix}_FAILED`,
      details: res.ok
        ? `${label} SMS sent to ${maskPhone(targetPhone)}${
            res.campaignId ? ` (campaign=${res.campaignId})` : ""
          }`
        : `${label} SMS failed for ${maskPhone(targetPhone)}: ${res.message}`,
    }
  ).catch((err) => {
    console.error(`[mnotify ${stage} sms log error]`, err);
  });
}

/**
 * Send best-effort, idempotent purchase confirmation SMS when customer payment is confirmed.
 */
export async function sendOrderPurchaseSms(order: OrderRecord): Promise<void> {
  const { brandName } = getMnotifyConfig();
  const message = `${brandName}: Payment of GHS ${order.amountGhs.toFixed(
    2
  )} confirmed for ${order.bundleName} (${order.networkName}) to ${
    order.recipientPhone
  }. Ref: ${order.reference}. Delivery is being processed.`;

  await dispatchOrderStageSms(order, "purchase", message);
}

/**
 * Send best-effort, idempotent delivery confirmation SMS when bundle is received from data provider.
 */
export async function sendOrderDeliverySms(order: OrderRecord): Promise<void> {
  const { brandName } = getMnotifyConfig();
  const message = `${brandName}: Your ${order.bundleName} (${order.networkName}) data bundle for ${order.recipientPhone} has been delivered! Ref: ${order.reference}. Thank you for choosing ${brandName}.`;

  await dispatchOrderStageSms(order, "delivery", message);
}
