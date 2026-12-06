import { cleanPhone, maskPhone, maskSecret } from "@/lib/phone";
import {
  claimOrderSmsNotification,
  getSmsSettings,
  recordProviderCallLog,
  releaseOrderSmsClaim,
  saveSmsSettings,
  updateOrderRecord,
  updateProviderState,
  type OrderRecord,
} from "@/lib/firestore";

const DEFAULT_BASE_URL = "https://api.mnotify.com";
const DEFAULT_TIMEOUT_MS = 6000;

export interface MnotifySmsResult {
  ok: boolean;
  skipped?: boolean;
  httpStatus?: number;
  campaignId?: string;
  creditLeft?: number;
  message: string;
}

function getEnvMnotifyConfig() {
  const apiKey = (process.env.MNOTIFY_API_KEY ?? "").trim();
  const baseUrl = (process.env.MNOTIFY_BASE_URL ?? DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const rawEnvSender = (
    process.env.MNOTIFY_SENDER_ID ??
    process.env.NEXT_PUBLIC_BRAND_NAME ??
    "MashaHub"
  ).trim();
  const envSender = (rawEnvSender || "MashaHub").slice(0, 11);
  const timeoutMs = Math.max(
    1000,
    Number(process.env.MNOTIFY_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS
  );
  const brandName = (process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub").trim() || "MashaHub";

  return { apiKey, baseUrl, envSender, timeoutMs, brandName };
}

async function getResolvedMnotifyConfig(senderOverride?: string) {
  const envCfg = getEnvMnotifyConfig();
  const saved = await getSmsSettings();
  const enabled = saved?.enabled !== false;
  const explicitOverride = senderOverride?.trim();
  if (explicitOverride) {
    return {
      ...envCfg,
      sender: explicitOverride.slice(0, 11),
      hasOverride: true,
      enabled,
    };
  }

  const savedSender = saved?.senderId?.trim();
  return {
    ...envCfg,
    sender: (savedSender || envCfg.envSender).slice(0, 11),
    hasOverride: Boolean(savedSender),
    enabled,
  };
}

export function isMnotifyConfigured(): boolean {
  return getEnvMnotifyConfig().apiKey.length > 0;
}

export async function getMnotifyStatusSummary() {
  const { apiKey, baseUrl, sender, envSender, hasOverride, enabled } =
    await getResolvedMnotifyConfig();
  return {
    configured: apiKey.length > 0,
    enabled,
    baseUrl,
    sender,
    envSender,
    hasOverride,
    maskedApiKey: maskSecret(apiKey),
  };
}

/**
 * Query mNotify v2 /api/senderid/status to check whether a Sender ID is approved on the key's account.
 */
export async function checkMnotifySenderStatus(senderOverride?: string): Promise<{
  ok: boolean;
  sender: string;
  senderStatus?: string;
  message: string;
}> {
  const { apiKey, baseUrl, sender, timeoutMs } = await getResolvedMnotifyConfig(senderOverride);
  if (!apiKey) {
    return {
      ok: false,
      sender,
      message: "MNOTIFY_API_KEY is not configured on the server.",
    };
  }

  const url = `${baseUrl}/api/senderid/status?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ sender_name: sender }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const summary =
      data?.summary && typeof data.summary === "object"
        ? (data.summary as Record<string, unknown>)
        : null;
    const senderStatus =
      typeof summary?.status === "string"
        ? summary.status
        : typeof data?.status === "string"
        ? data.status
        : undefined;
    const msg =
      typeof data?.message === "string" && data.message.trim()
        ? data.message
        : `HTTP ${res.status}`;
    const isApproved =
      res.ok &&
      (String(data?.code ?? "") === "2000" ||
        String(senderStatus ?? "").toLowerCase() === "approved");

    return {
      ok: isApproved,
      sender,
      senderStatus,
      message: `mNotify Sender "${sender}" check (HTTP ${res.status}${
        senderStatus ? `, status: ${senderStatus}` : ""
      }): ${msg}`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      sender,
      message: isAbort
        ? `mNotify status check timed out after ${timeoutMs}ms`
        : err instanceof Error
        ? `mNotify error: ${err.message}`
        : "Network error checking mNotify sender status",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send an SMS via mNotify Ghana v2 Quick Send endpoint.
 * Never throws; returns structured result and never exposes the API key.
 */
export async function sendMnotifySms(params: {
  recipients: string[];
  message: string;
  orderReference?: string | null;
  stageLabel?: string;
  senderOverride?: string;
}): Promise<MnotifySmsResult> {
  const { apiKey, baseUrl, sender, timeoutMs } = await getResolvedMnotifyConfig(
    params.senderOverride
  );
  const normalizedRecipients = Array.from(
    new Set(
      params.recipients
        .map((r) => cleanPhone(r))
        .filter((p) => p.length === 10 && p.startsWith("0"))
    )
  );
  const maskedPhone =
    normalizedRecipients.length > 0 ? maskPhone(normalizedRecipients[0]) : null;
  const maskedApiKey = maskSecret(apiKey);
  const started = Date.now();

  if (!apiKey) {
    const msg = "MNOTIFY_API_KEY is not configured on the server.";
    await recordProviderCallLog({
      orderReference: params.orderReference ?? null,
      endpoint: "/sms/quick",
      networkKey: sender,
      maskedPhone,
      maskedApiKey,
      httpStatus: 0,
      success: false,
      providerStatus: `${params.stageLabel ?? "SMS"}:UNCONFIGURED`,
      friendlyMessage: "SMS skipped: MNOTIFY_API_KEY missing",
      internalError: msg,
      durationMs: 0,
    });
    return {
      ok: false,
      skipped: true,
      httpStatus: 0,
      message: msg,
    };
  }

  if (normalizedRecipients.length === 0) {
    return {
      ok: false,
      httpStatus: 400,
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
        schedule_date: "",
      }),
      signal: controller.signal,
    });

    const rawText = await res.text().catch(() => "");
    let data: Record<string, unknown> | null = null;
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      data = null;
    }

    const code = data?.code !== undefined && data?.code !== null ? String(data.code) : "";
    const status = typeof data?.status === "string" ? data.status.toLowerCase() : "";
    const errDetails =
      data?.errors !== undefined
        ? JSON.stringify(data.errors)
        : typeof data?.error === "string"
        ? data.error
        : "";
    const msg =
      typeof data?.message === "string" && data.message.trim()
        ? data.message
        : errDetails || rawText.slice(0, 180) || `HTTP ${res.status}`;
    const summary =
      data?.summary && typeof data.summary === "object"
        ? (data.summary as Record<string, unknown>)
        : null;
    const durationMs = Date.now() - started;

    if (res.ok && (code === "2000" || status === "success")) {
      const campaignId = summary?._id ? String(summary._id) : undefined;
      const creditLeft =
        typeof summary?.credit_left === "number" ? summary.credit_left : undefined;

      await recordProviderCallLog({
        orderReference: params.orderReference ?? null,
        endpoint: "/sms/quick",
        networkKey: sender,
        maskedPhone,
        maskedApiKey,
        httpStatus: res.status,
        success: true,
        providerStatus: `${params.stageLabel ?? "SMS"}:SENT`,
        friendlyMessage: `SMS sent via ${sender}${creditLeft !== undefined ? ` (credit=${creditLeft})` : ""}`,
        internalError: null,
        durationMs,
      });

      return {
        ok: true,
        httpStatus: res.status,
        campaignId,
        creditLeft,
        message: msg,
      };
    }

    const errorMessage = `mNotify error (HTTP ${res.status}${code ? `, code ${code}` : ""}, sender "${sender}"): ${msg}${
      errDetails && errDetails !== msg ? ` (${errDetails})` : ""
    }`;

    await recordProviderCallLog({
      orderReference: params.orderReference ?? null,
      endpoint: "/sms/quick",
      networkKey: sender,
      maskedPhone,
      maskedApiKey,
      httpStatus: res.status,
      success: false,
      providerStatus: `${params.stageLabel ?? "SMS"}:ERROR`,
      friendlyMessage: `SMS failed via ${sender}`,
      internalError: errorMessage,
      durationMs,
    });

    const isFraudOrDeactivated =
      res.status === 419 ||
      /fraudulent|deactivated|suspended/i.test(errorMessage);
    if (isFraudOrDeactivated) {
      await Promise.all([
        saveSmsSettings({ enabled: false }).catch(() => {}),
        updateProviderState({
          alertMessage:
            "mNotify SMS auto-paused after HTTP 419 / account restriction. Reactivate with mNotify support, then click Resume SMS.",
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {}),
      ]);
    }

    return {
      ok: false,
      httpStatus: res.status,
      message: errorMessage,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    const errMsg = isAbort
      ? `mNotify request timed out after ${timeoutMs}ms`
      : err instanceof Error
      ? `mNotify network error: ${err.message}`
      : "Network error communicating with mNotify";

    await recordProviderCallLog({
      orderReference: params.orderReference ?? null,
      endpoint: "/sms/quick",
      networkKey: sender,
      maskedPhone,
      maskedApiKey,
      httpStatus: 0,
      success: false,
      providerStatus: isAbort ? "TIMEOUT" : "NETWORK_ERROR",
      friendlyMessage: "Network error sending SMS via mNotify",
      internalError: errMsg,
      durationMs: Date.now() - started,
    });

    return {
      ok: false,
      httpStatus: 0,
      message: errMsg,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildOrderSmsMessage(
  order: OrderRecord,
  stage: "purchase" | "delivery",
  senderPrefix?: string
): string {
  const prefix = (senderPrefix || getEnvMnotifyConfig().envSender).trim();
  if (stage === "purchase") {
    return `${prefix}: Order ${order.reference} for ${order.bundleName} has been received and is now processing.`;
  }
  return `${prefix}: Order ${order.reference} for ${order.bundleName} has been completed. Thank you for your patronage.`;
}

async function dispatchOrderStageSms(
  order: OrderRecord,
  stage: "purchase" | "delivery",
  forceResend = false
): Promise<MnotifySmsResult> {
  const label = stage === "purchase" ? "Purchase" : "Delivery";
  const prefix = stage === "purchase" ? "SMS_PURCHASE" : "SMS_DELIVERY";
  const targetPhone = order.customerPhone || order.recipientPhone;
  const { sender, enabled } = await getResolvedMnotifyConfig();
  const message = buildOrderSmsMessage(order, stage, sender);

  if (!isMnotifyConfigured()) {
    const msg = "MNOTIFY_API_KEY is not configured on the server.";
    await Promise.all([
      recordProviderCallLog({
        orderReference: order.reference,
        endpoint: "/sms/quick",
        networkKey: sender,
        maskedPhone: maskPhone(targetPhone),
        maskedApiKey: "(unset)",
        httpStatus: 0,
        success: false,
        providerStatus: `${stage.toUpperCase()}:UNCONFIGURED`,
        friendlyMessage: `${label} SMS skipped (MNOTIFY_API_KEY missing)`,
        internalError: msg,
        durationMs: 0,
      }),
      updateOrderRecord(
        order.reference,
        {},
        {
          event: `${prefix}_SKIPPED`,
          details: `${label} SMS not sent: MNOTIFY_API_KEY is not configured.`,
        }
      ).catch(() => {}),
    ]);
    return { ok: false, skipped: true, message: msg };
  }

  if (!enabled && !forceResend) {
    const msg = "SMS notifications are currently paused in Admin Provider Tools.";
    await updateOrderRecord(
      order.reference,
      {},
      {
        event: `${prefix}_PAUSED`,
        details: `${label} SMS skipped because SMS notifications are paused.`,
      }
    ).catch(() => {});
    return { ok: false, skipped: true, message: msg };
  }

  if (!forceResend) {
    const claimed = await claimOrderSmsNotification(order.reference, stage);
    if (!claimed) {
      return { ok: true, skipped: true, message: `${label} SMS already sent.` };
    }
  }

  const res = await sendMnotifySms({
    recipients: [targetPhone],
    message,
    orderReference: order.reference,
    stageLabel: stage.toUpperCase(),
  });

  if (!res.ok) {
    await releaseOrderSmsClaim(order.reference, stage).catch(() => {});
  } else if (forceResend) {
    const field = stage === "purchase" ? "purchaseSmsSentAt" : "deliverySmsSentAt";
    await updateOrderRecord(order.reference, { [field]: new Date().toISOString() }).catch(
      () => {}
    );
  }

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

  return res;
}

/**
 * Send best-effort, idempotent purchase confirmation SMS when customer payment is confirmed.
 */
export async function sendOrderPurchaseSms(
  order: OrderRecord,
  forceResend = false
): Promise<MnotifySmsResult> {
  return dispatchOrderStageSms(order, "purchase", forceResend);
}

/**
 * Send best-effort, idempotent delivery confirmation SMS when bundle is received from data provider.
 */
export async function sendOrderDeliverySms(
  order: OrderRecord,
  forceResend = false
): Promise<MnotifySmsResult> {
  return dispatchOrderStageSms(order, "delivery", forceResend);
}
