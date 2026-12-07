import { cleanPhone, maskPhone, maskSecret } from "@/lib/phone";
import { recordProviderCallLog, updateProviderState } from "@/lib/firestore";
import { consumeProviderRateLimit } from "@/lib/rate-limit-provider";
import type {
  DataProvider,
  ProviderErrorCategory,
  ProviderResult,
  VerifyNumberResult,
} from "./types";

const DEFAULT_BASE_URL = "https://app.datahubgh.com/api/external";

function getConfig() {
  const timeoutRaw = Number(process.env.DATAHUBGH_TIMEOUT_MS ?? 15000);
  return {
    baseUrl: (process.env.DATAHUBGH_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiKey: (process.env.DATAHUBGH_API_KEY ?? "").trim(),
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 2000 ? timeoutRaw : 15000,
  };
}

/**
 * Typed responses for DataHub Ghana API endpoints.
 */
interface DatahubVerifyResponse {
  success?: boolean;
  error?: string;
  message?: string;
  data?: {
    exists?: boolean;
    message?: string;
  };
}

interface DatahubPurchaseResponse {
  success?: boolean;
  error?: string;
  message?: string;
  data?: {
    network?: string;
    capacity?: string;
    price?: number;
    recipient?: string;
    reference?: string;
    orderNumber?: string | number;
    status?: string;
    orderDate?: string;
  };
  balance?: {
    current?: number;
  };
}

interface DatahubBeneficiariesResponse {
  success?: boolean;
  error?: string;
  message?: string;
  data?: {
    submitted?: number;
    tracked?: number;
    numbers?: string[];
    invalid?: string[];
    batches?: number;
    maxPerRequest?: number;
  };
}

interface DatahubRefundResponse {
  success?: boolean;
  error?: string;
  message?: string;
  data?: {
    orderNumber?: number | string;
    reference?: string;
    status?: string;
    network?: string;
    recipient?: string;
    dataAmount?: string;
    amountPaid?: number;
    refundedAmount?: number;
    newBalance?: number;
  };
}

interface MappedHttpError {
  category: ProviderErrorCategory;
  friendlyMessage: string;
  internalMessage: string;
}

/**
 * Map HTTP status codes (400/401/403/404/422/429/500) to structured errors & friendly customer messages.
 * Never expose raw provider errors to customers.
 */
function mapHttpError(
  status: number,
  rawMsg: string,
  context: "verify" | "purchase" | "beneficiaries" | "refund"
): MappedHttpError {
  switch (status) {
    case 400:
      return {
        category: "BAD_REQUEST",
        friendlyMessage:
          context === "verify"
            ? "Please check your phone number and selected network and try again."
            : "We could not process this bundle request. Support has been notified.",
        internalMessage: `HTTP 400 Bad Request: ${rawMsg}`,
      };
    case 401:
    case 403:
      return {
        category: "AUTH",
        friendlyMessage:
          "Our data delivery service is temporarily unavailable. Please try again shortly.",
        internalMessage: `HTTP ${status} Auth/Key Error: ${rawMsg}`,
      };
    case 404:
      return {
        category: "NOT_FOUND",
        friendlyMessage: "The selected data bundle is currently unavailable for this network.",
        internalMessage: `HTTP 404 Resource Not Found: ${rawMsg}`,
      };
    case 422:
      return {
        category: "UNVERIFIED_RECIPIENT",
        friendlyMessage:
          "This MTN number is not yet approved on our beneficiary list and cannot receive MTN data right now.",
        internalMessage: `HTTP 422 Unverified Beneficiary: ${rawMsg}`,
      };
    case 429:
      return {
        category: "RATE_LIMIT",
        friendlyMessage:
          "High traffic right now — your paid order is safely queued and will be delivered shortly.",
        internalMessage: `HTTP 429 Rate Limit Exceeded: ${rawMsg}`,
      };
    case 500:
    default:
      return {
        category: "SERVER_ERROR",
        friendlyMessage:
          "We are confirming delivery status with the network provider. Please hold on or contact support.",
        internalMessage: `HTTP ${status} Provider Server Error: ${rawMsg}`,
      };
  }
}

/**
 * Resolve networkCode/networkKey to one of the 5 DataHubGH networkKeys:
 * "YELLO" | "mtn_xpress" | "AT_PREMIUM" | "AT_BIGTIME" | "TELECEL"
 */
export function resolveNetworkKey(networkKeyOrCode: string, bundleCode = ""): string {
  const raw = networkKeyOrCode.trim();
  if (["YELLO", "mtn_xpress", "AT_PREMIUM", "AT_BIGTIME", "TELECEL"].includes(raw)) {
    return raw;
  }

  const lower = raw.toLowerCase();
  const bundleUpper = bundleCode.toUpperCase();
  if (lower === "mtn") return bundleUpper.includes("XPRESS") ? "mtn_xpress" : "YELLO";
  if (lower === "telecel") return "TELECEL";
  if (lower === "at") {
    return bundleUpper.includes("ISHARE") || bundleUpper.includes("PREMIUM")
      ? "AT_PREMIUM"
      : "AT_BIGTIME";
  }
  return raw;
}

function mbToCapacityGb(amountMb: number): string {
  const gb = amountMb / 1024;
  return Number.isInteger(gb) ? String(gb) : String(Number(gb.toFixed(2)));
}

function normalizeCapacityForProvider(
  capacityOverride: string | undefined,
  amountMb: number
): string {
  if (capacityOverride) {
    const numMatch = capacityOverride.trim().match(/(\d+(?:\.\d+)?)/);
    if (numMatch && Number(numMatch[1]) > 0) {
      const n = Number(numMatch[1]);
      return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
    }
  }
  return mbToCapacityGb(amountMb);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export const datahubGhProvider: DataProvider = {
  name: "datahubgh",

  /**
   * POST /verify — Verify MTN / MTN XPRESS recipient before taking payment.
   */
  async verifyNumber(
    networkKey: string,
    recipientPhone: string,
    isPortedNumber = true,
    orderRef?: string
  ): Promise<VerifyNumberResult> {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const resolvedKey = resolveNetworkKey(networkKey);
    const recipient = cleanPhone(recipientPhone);
    const maskedApiKey = maskSecret(apiKey);
    const maskedPhone = maskPhone(recipient);
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        verified: false,
        friendlyMessage: "Verification service is temporarily unavailable.",
        internalMessage: "DATAHUBGH_API_KEY is not configured.",
        errorCategory: "AUTH",
      };
    }

    const rl = await consumeProviderRateLimit("/verify");
    if (!rl.allowed) {
      return {
        success: false,
        verified: false,
        friendlyMessage: "Service is busy verifying numbers. Please try again in a moment.",
        internalMessage: rl.reason ?? "Local /verify rate limit reached",
        httpStatus: 429,
        errorCategory: "RATE_LIMIT",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/verify`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-API-Key": apiKey,
          },
          body: JSON.stringify({
            networkKey: resolvedKey,
            recipient,
            is_ported_number: isPortedNumber,
          }),
        },
        timeoutMs
      );

      const data = (await res.json().catch(() => ({}))) as DatahubVerifyResponse;
      const durationMs = Date.now() - started;

      if (res.ok && data.success && data.data?.exists !== false) {
        await recordProviderCallLog({
          orderReference: orderRef ?? null,
          endpoint: "/verify",
          networkKey: resolvedKey,
          maskedPhone,
          maskedApiKey,
          httpStatus: res.status,
          success: true,
          providerStatus: "VERIFIED",
          friendlyMessage: "Recipient verified",
          internalError: null,
          durationMs,
        });
        return {
          success: true,
          verified: true,
          friendlyMessage: "Recipient number verified.",
          internalMessage: data.data?.message ?? "Number verified",
          httpStatus: res.status,
        };
      }

      // HTTP 200 with success: false means not on beneficiary list
      if (res.ok && !data.success) {
        const msg =
          "This MTN number is not registered on our beneficiary list yet and cannot receive MTN data.";
        await recordProviderCallLog({
          orderReference: orderRef ?? null,
          endpoint: "/verify",
          networkKey: resolvedKey,
          maskedPhone,
          maskedApiKey,
          httpStatus: res.status,
          success: false,
          providerStatus: "NOT_VERIFIED",
          friendlyMessage: msg,
          internalError: data.message || data.error || "Not on beneficiary list",
          durationMs,
        });
        return {
          success: true,
          verified: false,
          friendlyMessage: msg,
          internalMessage: data.message || data.error || "Not verified",
          httpStatus: res.status,
          errorCategory: "UNVERIFIED_RECIPIENT",
        };
      }

      const mapped = mapHttpError(
        res.status,
        data.message || data.error || `HTTP ${res.status}`,
        "verify"
      );

      if (mapped.category === "AUTH") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/verify",
        networkKey: resolvedKey,
        maskedPhone,
        maskedApiKey,
        httpStatus: res.status,
        success: false,
        providerStatus: "ERROR",
        friendlyMessage: mapped.friendlyMessage,
        internalError: mapped.internalMessage,
        durationMs,
      });

      return {
        success: false,
        verified: false,
        friendlyMessage: mapped.friendlyMessage,
        internalMessage: mapped.internalMessage,
        httpStatus: res.status,
        errorCategory: mapped.category,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const internalMsg = isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err instanceof Error
        ? err.message
        : String(err);

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/verify",
        networkKey: resolvedKey,
        maskedPhone,
        maskedApiKey,
        httpStatus: 0,
        success: false,
        providerStatus: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        friendlyMessage: "Unable to verify recipient number right now. Please try again.",
        internalError: internalMsg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        verified: false,
        friendlyMessage: "Unable to verify recipient number right now. Please try again.",
        internalMessage: internalMsg,
        errorCategory: isTimeout ? "TIMEOUT" : "NETWORK",
      };
    }
  },

  /**
   * POST /beneficiaries — Submit MTN numbers for beneficiary list approval (max 30 per request).
   */
  async submitBeneficiary(numbers: string[], orderRef?: string) {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const cleaned = Array.from(
      new Set(
        numbers
          .map((n) => cleanPhone(n))
          .filter((n) => n.length === 10 && n.startsWith("0"))
      )
    );
    const maskedApiKey = maskSecret(apiKey);
    const maskedSummary =
      cleaned.length > 0 ? maskPhone(cleaned[0]) : "none";
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: "AUTH" as const,
        message: "DATAHUBGH_API_KEY is not configured.",
        friendlyMessage: "MTN beneficiary service is temporarily unavailable.",
      };
    }

    if (cleaned.length === 0) {
      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: "BAD_REQUEST" as const,
        message: "Provide at least one valid 10-digit Ghana phone number.",
        friendlyMessage: "Please enter a valid 10-digit Ghana mobile number.",
      };
    }

    if (cleaned.length > 30) {
      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: "BAD_REQUEST" as const,
        message: `Maximum 30 numbers allowed per request (got ${cleaned.length}).`,
        friendlyMessage: "Maximum 30 numbers allowed per batch.",
      };
    }

    const rl = await consumeProviderRateLimit("/beneficiaries");
    if (!rl.allowed) {
      return {
        success: false,
        status: "FAILED" as const,
        httpStatus: 429,
        errorCategory: "RATE_LIMIT" as const,
        message: rl.reason ?? "Local /beneficiaries rate limit reached",
        friendlyMessage: "Beneficiary service is busy. Please try again in a minute.",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/beneficiaries`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-API-Key": apiKey,
          },
          body: JSON.stringify({ numbers: cleaned }),
        },
        timeoutMs
      );

      const data = (await res.json().catch(() => ({}))) as DatahubBeneficiariesResponse;
      const durationMs = Date.now() - started;

      if (res.ok && data.success) {
        const submittedNumbers = Array.isArray(data.data?.numbers)
          ? data.data.numbers
          : cleaned;
        const invalidNumbers = Array.isArray(data.data?.invalid)
          ? data.data.invalid
          : [];

        await recordProviderCallLog({
          orderReference: orderRef ?? null,
          endpoint: "/beneficiaries",
          networkKey: "YELLO",
          maskedPhone: `${maskedSummary} (x${cleaned.length})`,
          maskedApiKey,
          httpStatus: res.status,
          success: true,
          providerStatus: `SUBMITTED:${data.data?.submitted ?? submittedNumbers.length}`,
          friendlyMessage: data.message || "Submitted numbers for beneficiary approval",
          internalError: null,
          durationMs,
        });

        return {
          success: true,
          status: "COMPLETED" as const,
          httpStatus: res.status,
          submittedNumbers,
          invalidNumbers,
          message:
            data.message ||
            `Submitted ${data.data?.submitted ?? submittedNumbers.length} number(s) for approval`,
          friendlyMessage:
            "Submitted number(s) for MTN beneficiary approval. Please try again shortly.",
        };
      }

      const rawError = data.message || data.error || `HTTP ${res.status}`;
      const mapped = mapHttpError(res.status, rawError, "beneficiaries");

      if (mapped.category === "AUTH") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/beneficiaries",
        networkKey: "YELLO",
        maskedPhone: `${maskedSummary} (x${cleaned.length})`,
        maskedApiKey,
        httpStatus: res.status,
        success: false,
        providerStatus: "ERROR",
        friendlyMessage: mapped.friendlyMessage,
        internalError: mapped.internalMessage,
        durationMs,
      });

      return {
        success: false,
        status: "FAILED" as const,
        httpStatus: res.status,
        errorCategory: mapped.category,
        message: mapped.internalMessage,
        friendlyMessage: mapped.friendlyMessage,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const internalMsg = isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err instanceof Error
        ? err.message
        : String(err);

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/beneficiaries",
        networkKey: "YELLO",
        maskedPhone: `${maskedSummary} (x${cleaned.length})`,
        maskedApiKey,
        httpStatus: 0,
        success: false,
        providerStatus: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        friendlyMessage: "Unable to submit beneficiary number right now.",
        internalError: internalMsg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: (isTimeout ? "TIMEOUT" : "NETWORK") as ProviderErrorCategory,
        message: internalMsg,
        friendlyMessage: "Unable to submit beneficiary number right now.",
      };
    }
  },

  /**
   * POST /data-purchase — Dispatch bundle and capture orderNumber, reference, status, and balance.current.
   */
  async fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string,
    capacityOverride?: string
  ): Promise<ProviderResult> {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const resolvedKey = resolveNetworkKey(networkCode, bundleCode);
    const recipient = cleanPhone(recipientPhone);
    const capacity = normalizeCapacityForProvider(capacityOverride, amountMb);
    const maskedApiKey = maskSecret(apiKey);
    const maskedPhone = maskPhone(recipient);
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        status: "FAILED",
        errorCategory: "AUTH",
        message: "DATAHUBGH_API_KEY is not configured.",
        friendlyMessage: "Data delivery service is temporarily unavailable.",
      };
    }

    const rl = await consumeProviderRateLimit("/data-purchase");
    if (!rl.allowed) {
      return {
        success: false,
        status: "PENDING",
        httpStatus: 429,
        errorCategory: "RATE_LIMIT",
        message: rl.reason ?? "Local /data-purchase rate limit exceeded",
        friendlyMessage: "Your paid order is queued and will be delivered shortly.",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/data-purchase`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-API-Key": apiKey,
          },
          body: JSON.stringify({
            networkKey: resolvedKey,
            recipient,
            capacity,
          }),
        },
        timeoutMs
      );

      const data = (await res.json().catch(() => ({}))) as DatahubPurchaseResponse;
      const durationMs = Date.now() - started;

      // Only store balance.current if returned (do not assume previous/deducted)
      const currentBalance =
        typeof data.balance?.current === "number" ? data.balance.current : null;

      if (currentBalance !== null) {
        await updateProviderState({
          walletBalanceGhs: currentBalance,
          lastBalanceUpdateAt: new Date().toISOString(),
          balanceKnownFromProvider: true,
        }).catch(() => {});
      }

      if (res.ok && data.success) {
        const remoteStatus = String(data.data?.status ?? "PROCESSING").toUpperCase();
        const isCompleted = remoteStatus === "SUCCESSFUL" || remoteStatus === "COMPLETED";
        const providerRef = data.data?.reference ? String(data.data.reference).trim() : undefined;
        const rawOrderNum =
          data.data?.orderNumber !== undefined && data.data?.orderNumber !== null
            ? String(data.data.orderNumber).trim()
            : null;
        const parsedRefOrderNum = providerRef
          ? providerRef.match(/(?:^|_)(?:ORDER|GN)_(\d+)(?:_|$)/i)?.[1] ?? null
          : null;
        const orderNumber = rawOrderNum || parsedRefOrderNum;

        await recordProviderCallLog({
          orderReference: orderRef,
          endpoint: "/data-purchase",
          networkKey: resolvedKey,
          maskedPhone,
          maskedApiKey,
          httpStatus: res.status,
          success: true,
          providerStatus: remoteStatus,
          friendlyMessage: isCompleted
            ? `Delivered (Order #${orderNumber ?? "N/A"}, Ref=${providerRef ?? "N/A"})`
            : `Placed (Order #${orderNumber ?? "N/A"}, Ref=${providerRef ?? "N/A"}, Status=${remoteStatus})`,
          internalError: null,
          durationMs,
        });

        return {
          success: true,
          reference: providerRef,
          orderNumber,
          walletBalanceGhs: currentBalance,
          httpStatus: res.status,
          message: remoteStatus,
          friendlyMessage: isCompleted
            ? "Data bundle delivered successfully."
            : "Order placed with provider — pending delivery to recipient.",
          status: isCompleted ? "COMPLETED" : "PENDING",
        };
      }

      const rawError = data.message || data.error || `HTTP ${res.status}`;
      const mapped = mapHttpError(res.status, rawError, "purchase");

      // Parse "Available: ₵5.00" from DataHubGH 400 Insufficient Balance responses when balance.current is omitted
      if (currentBalance === null && res.status === 400) {
        const availMatch = rawError.match(/Available:\s*[^\d]*([\d]+(?:\.\d+)?)/i);
        if (availMatch) {
          const parsedAvail = Number(availMatch[1]);
          if (Number.isFinite(parsedAvail)) {
            await updateProviderState({
              walletBalanceGhs: parsedAvail,
              lastBalanceUpdateAt: new Date().toISOString(),
              balanceKnownFromProvider: true,
            }).catch(() => {});
          }
        }
      }

      if (mapped.category === "AUTH") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      await recordProviderCallLog({
        orderReference: orderRef,
        endpoint: "/data-purchase",
        networkKey: resolvedKey,
        maskedPhone,
        maskedApiKey,
        httpStatus: res.status,
        success: false,
        providerStatus: "ERROR",
        friendlyMessage: mapped.friendlyMessage,
        internalError: mapped.internalMessage,
        durationMs,
      });

      return {
        success: false,
        status: "FAILED",
        httpStatus: res.status,
        errorCategory: mapped.category,
        walletBalanceGhs: currentBalance,
        message: mapped.internalMessage,
        friendlyMessage: mapped.friendlyMessage,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const internalMsg = isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err instanceof Error
        ? err.message
        : String(err);

      await recordProviderCallLog({
        orderReference: orderRef,
        endpoint: "/data-purchase",
        networkKey: resolvedKey,
        maskedPhone,
        maskedApiKey,
        httpStatus: 0,
        success: false,
        providerStatus: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        friendlyMessage: "We are confirming your delivery status. Please check back shortly.",
        internalError: internalMsg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        status: "FAILED",
        errorCategory: isTimeout ? "TIMEOUT" : "NETWORK",
        message: internalMsg,
        friendlyMessage: "We are confirming your delivery status. Please check back shortly.",
      };
    }
  },

  /**
   * POST /refund — Self-refund an eligible wallet order (PROCESSING/WAITING, not dispatched to provider).
   */
  async refundOrder(
    identifier:
      | string
      | { reference?: string | null; orderNumber?: string | number | null },
    orderRef?: string
  ) {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const maskedApiKey = maskSecret(apiKey);
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: "AUTH" as const,
        message: "DATAHUBGH_API_KEY is not configured.",
        friendlyMessage: "Provider refund service is temporarily unavailable.",
      };
    }

    const refValue =
      typeof identifier === "string"
        ? identifier.trim()
        : (identifier.reference ?? "").trim();
    const rawOrderNum =
      typeof identifier === "string" ? null : identifier.orderNumber ?? null;
    const parsedOrderNum =
      rawOrderNum !== null && rawOrderNum !== "" && /^\d+$/.test(String(rawOrderNum).trim())
        ? Number(String(rawOrderNum).trim())
        : null;

    const payload: Record<string, string | number> = {};
    if (refValue) {
      payload.reference = refValue;
    } else if (parsedOrderNum !== null) {
      payload.orderNumber = parsedOrderNum;
    } else {
      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: "BAD_REQUEST" as const,
        message: "Either provider reference or numeric orderNumber is required for refund.",
        friendlyMessage: "Missing provider reference or order number for refund.",
      };
    }

    const rl = await consumeProviderRateLimit("/refund");
    if (!rl.allowed) {
      return {
        success: false,
        status: "FAILED" as const,
        httpStatus: 429,
        errorCategory: "RATE_LIMIT" as const,
        message: rl.reason ?? "Local /refund rate limit exceeded",
        friendlyMessage: "Too many refund requests. Please slow down.",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/refund`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-API-Key": apiKey,
          },
          body: JSON.stringify(payload),
        },
        timeoutMs
      );

      const data = (await res.json().catch(() => ({}))) as DatahubRefundResponse;
      const durationMs = Date.now() - started;

      if (res.ok && data.success) {
        const newBalance =
          typeof data.data?.newBalance === "number" ? data.data.newBalance : null;
        if (newBalance !== null) {
          await updateProviderState({
            walletBalanceGhs: newBalance,
            lastBalanceUpdateAt: new Date().toISOString(),
            balanceKnownFromProvider: true,
          }).catch(() => {});
        }

        const refundedAmount =
          typeof data.data?.refundedAmount === "number"
            ? data.data.refundedAmount
            : typeof data.data?.amountPaid === "number"
            ? data.data.amountPaid
            : null;
        const orderNumber =
          data.data?.orderNumber !== undefined && data.data?.orderNumber !== null
            ? String(data.data.orderNumber)
            : parsedOrderNum !== null
            ? String(parsedOrderNum)
            : null;

        await recordProviderCallLog({
          orderReference: orderRef ?? null,
          endpoint: "/refund",
          networkKey: null,
          maskedPhone: data.data?.recipient ? maskPhone(data.data.recipient) : null,
          maskedApiKey,
          httpStatus: res.status,
          success: true,
          providerStatus: data.data?.status ?? "REFUNDED",
          friendlyMessage: data.message || "Refund credited to DataHubGH wallet",
          internalError: null,
          durationMs,
        });

        return {
          success: true,
          status: "COMPLETED" as const,
          httpStatus: res.status,
          reference: data.data?.reference ?? (refValue || undefined),
          orderNumber,
          refundedAmountGhs: refundedAmount,
          walletBalanceGhs: newBalance,
          message:
            data.message ||
            `Refunded${refundedAmount !== null ? ` GH₵ ${refundedAmount.toFixed(2)}` : ""} to provider wallet`,
          friendlyMessage: "Provider wallet refund completed.",
        };
      }

      const rawError = data.message || data.error || `HTTP ${res.status}`;
      const mapped = mapHttpError(res.status, rawError, "refund");

      if (mapped.category === "AUTH") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/refund",
        networkKey: null,
        maskedPhone: null,
        maskedApiKey,
        httpStatus: res.status,
        success: false,
        providerStatus: "ERROR",
        friendlyMessage: mapped.friendlyMessage,
        internalError: mapped.internalMessage,
        durationMs,
      });

      return {
        success: false,
        status: "FAILED" as const,
        httpStatus: res.status,
        errorCategory: mapped.category,
        message: mapped.internalMessage,
        friendlyMessage: mapped.friendlyMessage,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const internalMsg = isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err instanceof Error
        ? err.message
        : String(err);

      await recordProviderCallLog({
        orderReference: orderRef ?? null,
        endpoint: "/refund",
        networkKey: null,
        maskedPhone: null,
        maskedApiKey,
        httpStatus: 0,
        success: false,
        providerStatus: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        friendlyMessage: "Network error contacting provider refund endpoint.",
        internalError: internalMsg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        status: "FAILED" as const,
        errorCategory: (isTimeout ? "TIMEOUT" : "NETWORK") as ProviderErrorCategory,
        message: internalMsg,
        friendlyMessage: "Unable to process provider refund right now.",
      };
    }
  },
};
