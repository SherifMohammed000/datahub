import { cleanPhone, maskPhone, maskSecret } from "@/lib/phone";
import { recordProviderCallLog, updateProviderState } from "@/lib/firestore";
import { consumeProviderRateLimit } from "@/lib/rate-limit-provider";
import type {
  DataProvider,
  ProductAvailabilityResult,
  ProviderBalanceResult,
  ProviderErrorCategory,
  ProviderProductItem,
  ProviderResult,
} from "./types";

const DEFAULT_BASE_URL = "https://www.dataflowgh.app/api/v1";
const PRODUCTS_CACHE_TTL_MS = 60_000;

let productsCache: { fetchedAt: number; items: ProviderProductItem[] } | null = null;

function getConfig() {
  const timeoutRaw = Number(process.env.DATAFLOWGH_TIMEOUT_MS ?? 15000);
  return {
    baseUrl: (process.env.DATAFLOWGH_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiKey: (process.env.DATAFLOWGH_API_KEY ?? "").trim(),
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 2000 ? timeoutRaw : 15000,
  };
}

interface DataflowErrorBody {
  ok?: boolean;
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
}

interface DataflowProductsResponse extends DataflowErrorBody {
  data?: {
    categories?: {
      category?: string;
      label?: string;
      products?: {
        code?: string;
        name?: string;
        description?: string | null;
        kind?: string;
        network?: string | null;
        listPrice?: number;
        agentDiscount?: number;
        price?: number;
        currency?: string;
      }[];
    }[];
  };
}

interface DataflowBalanceResponse extends DataflowErrorBody {
  data?: {
    balance?: number;
    currency?: string;
    agent?: boolean;
  };
}

interface DataflowOrderResponse extends DataflowErrorBody {
  data?: {
    order?: {
      reference?: string;
      status?: string;
      amount?: number;
      product_name?: string;
    };
    balance?: number;
  };
}

export function mapDataflowNetworkToKey(network: string | null | undefined, code = ""): string | null {
  const norm = String(network ?? "").trim().toLowerCase();
  const codeUpper = code.trim().toUpperCase();
  if (norm === "mtn" || codeUpper.startsWith("DATA_MTN_")) return "YELLO";
  if (norm === "atshare" || norm === "at_premium" || codeUpper.startsWith("DATA_ATSHARE_")) {
    return "AT_PREMIUM";
  }
  if (norm === "telecel" || codeUpper.startsWith("DATA_TELECEL_")) return "TELECEL";
  return null;
}

function normalizeCapacityString(raw: string | undefined, amountMb: number): string {
  if (raw) {
    const numMatch = raw.trim().match(/(\d+(?:\.\d+)?)/);
    if (numMatch && Number(numMatch[1]) > 0) {
      const n = Number(numMatch[1]);
      return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
    }
  }
  const gb = amountMb / 1024;
  return Number.isInteger(gb) ? String(gb) : String(Number(gb.toFixed(2)));
}

function parseCapacityFromProduct(code: string, name: string): string | null {
  const match = `${code} ${name}`.match(/(\d+(?:\.\d+)?)\s*GB/i);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function sanitizeIdempotencyKey(rawKey: string): string {
  const cleaned = rawKey.replace(/[^A-Za-z0-9\-_.:]/g, "-").slice(0, 64);
  if (cleaned.length >= 8) return cleaned;
  return `mashahub-${cleaned}`.slice(0, 64);
}

function mapDataflowError(
  httpStatus: number,
  errorCode: string,
  rawMsg: string
): {
  category: ProviderErrorCategory;
  friendlyMessage: string;
  internalMessage: string;
} {
  const code = errorCode.trim().toUpperCase();
  const label = code || `HTTP_${httpStatus}`;

  if (httpStatus === 401 || code === "UNAUTHORIZED" || code === "INVALID_API_KEY") {
    return {
      category: "AUTH",
      friendlyMessage: "Our data delivery service is temporarily unavailable. Please try again shortly.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  if (httpStatus === 429 || code === "RATE_LIMITED") {
    return {
      category: "RATE_LIMIT",
      friendlyMessage: "High traffic right now — your paid order is queued and will be delivered shortly.",
      internalMessage: `HTTP 429 (${label}): ${rawMsg}`,
    };
  }

  if (httpStatus === 402 || code === "INSUFFICIENT_BALANCE") {
    return {
      category: "INSUFFICIENT_BALANCE",
      friendlyMessage: "Delivery is temporarily delayed. Our team has been alerted to complete your order.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  if (code === "RECIPIENT_NOT_ELIGIBLE") {
    return {
      category: "UNVERIFIED_RECIPIENT",
      friendlyMessage: "This recipient number is not eligible to receive this bundle. A refund has been initiated.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  if (code === "PRODUCT_UNAVAILABLE" || httpStatus === 404 || code === "NOT_FOUND") {
    return {
      category: "NOT_FOUND",
      friendlyMessage: "The selected data bundle is currently unavailable for this network.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  if (code === "PRICE_CHANGED" || code === "INVALID_REQUEST" || httpStatus === 400) {
    return {
      category: "BAD_REQUEST",
      friendlyMessage: "We could not complete this bundle request right now. Support has been notified.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  if (httpStatus >= 500 || code === "SUPPLIER_UNAVAILABLE") {
    return {
      category: "SERVER_ERROR",
      friendlyMessage: "Temporary provider delay — your paid order is queued and will retry automatically.",
      internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
    };
  }

  return {
    category: "BAD_REQUEST",
    friendlyMessage: "We could not complete this bundle request right now. Support has been notified.",
    internalMessage: `HTTP ${httpStatus} (${label}): ${rawMsg}`,
  };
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

export async function fetchDataflowProducts(forceRefresh = false): Promise<ProviderProductItem[]> {
  if (!forceRefresh && productsCache && Date.now() - productsCache.fetchedAt < PRODUCTS_CACHE_TTL_MS) {
    return productsCache.items;
  }

  const { baseUrl, apiKey, timeoutMs } = getConfig();
  if (!apiKey) {
    throw new Error("DATAFLOWGH_API_KEY is not configured.");
  }

  const rl = await consumeProviderRateLimit("/products");
  if (!rl.allowed) {
    if (productsCache) return productsCache.items;
    throw new Error(rl.reason ?? "Local /products rate limit reached");
  }

  const res = await fetchWithTimeout(
    `${baseUrl}/products`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    },
    timeoutMs
  );

  const body = (await res.json().catch(() => ({}))) as DataflowProductsResponse;
  if (!res.ok || !body.ok) {
    const errCode = body.error?.code || `HTTP_${res.status}`;
    const errMsg = body.error?.message || body.message || `HTTP ${res.status}`;
    const mapped = mapDataflowError(res.status, errCode, errMsg);
    if (mapped.category === "AUTH") {
      await updateProviderState({
        alertMessage: mapped.internalMessage,
        alertAt: new Date().toISOString(),
        alertHttpStatus: res.status,
      }).catch(() => {});
    }
    throw new Error(mapped.internalMessage);
  }

  const items: ProviderProductItem[] = [];
  for (const cat of body.data?.categories ?? []) {
    for (const p of cat.products ?? []) {
      const kind = String(p.kind ?? cat.category ?? "").trim().toLowerCase();
      if (kind !== "data_bundle") continue;
      const code = String(p.code ?? "").trim();
      const name = String(p.name ?? code).trim();
      if (!code) continue;
      items.push({
        code,
        name,
        kind,
        network: p.network ?? null,
        networkKey: mapDataflowNetworkToKey(p.network, code),
        capacityGb: parseCapacityFromProduct(code, name),
        listPrice: Number(p.listPrice ?? p.price ?? 0),
        agentDiscount: Number(p.agentDiscount ?? 0),
        price: Number(p.price ?? 0),
        currency: String(p.currency ?? "GHS"),
      });
    }
  }

  productsCache = { fetchedAt: Date.now(), items };
  return items;
}

function findMatchingProduct(
  products: ProviderProductItem[],
  networkCode: string,
  bundleCode: string,
  amountMb: number,
  capacityOverride?: string
): ProviderProductItem | null {
  const cleanCode = bundleCode.trim().toUpperCase();
  if (cleanCode.startsWith("DATA_")) {
    const byCode = products.find((p) => p.code.toUpperCase() === cleanCode);
    if (byCode) return byCode;
  }

  const cap = normalizeCapacityString(capacityOverride, amountMb);
  const netUpper = networkCode.trim().toUpperCase();
  const normalizedKey =
    netUpper === "YELLO" || netUpper === "MTN"
      ? "YELLO"
      : netUpper === "AT_PREMIUM" || netUpper === "ATSHARE"
      ? "AT_PREMIUM"
      : netUpper === "TELECEL"
      ? "TELECEL"
      : null;

  if (!normalizedKey) return null;

  return (
    products.find(
      (p) => p.networkKey === normalizedKey && p.capacityGb === cap
    ) ?? null
  );
}

export const dataflowGhProvider: DataProvider = {
  name: "dataflowgh",

  async fetchProducts() {
    return fetchDataflowProducts(true);
  },

  async fetchBalance(): Promise<ProviderBalanceResult> {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    if (!apiKey) {
      return {
        success: false,
        balanceGhs: null,
        currency: "GHS",
        message: "DATAFLOWGH_API_KEY is not configured.",
        errorCategory: "AUTH",
      };
    }

    const rl = await consumeProviderRateLimit("/balance");
    if (!rl.allowed) {
      return {
        success: false,
        balanceGhs: null,
        currency: "GHS",
        message: rl.reason ?? "Local /balance rate limit reached",
        httpStatus: 429,
        errorCategory: "RATE_LIMIT",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/balance`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
        },
        timeoutMs
      );

      const body = (await res.json().catch(() => ({}))) as DataflowBalanceResponse;
      if (res.ok && body.ok && typeof body.data?.balance === "number") {
        const balanceGhs = body.data.balance;
        await updateProviderState({
          walletBalanceGhs: balanceGhs,
          lastBalanceUpdateAt: new Date().toISOString(),
          balanceKnownFromProvider: true,
          alertMessage: null,
          alertAt: null,
          alertHttpStatus: null,
        }).catch(() => {});

        return {
          success: true,
          balanceGhs,
          currency: body.data.currency ?? "GHS",
          agent: Boolean(body.data.agent),
          httpStatus: res.status,
          message: "Balance fetched",
        };
      }

      const errCode = body.error?.code || `HTTP_${res.status}`;
      const errMsg = body.error?.message || body.message || `HTTP ${res.status}`;
      const mapped = mapDataflowError(res.status, errCode, errMsg);
      if (mapped.category === "AUTH") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      return {
        success: false,
        balanceGhs: null,
        currency: "GHS",
        httpStatus: res.status,
        errorCategory: mapped.category,
        message: mapped.internalMessage,
      };
    } catch (err) {
      return {
        success: false,
        balanceGhs: null,
        currency: "GHS",
        errorCategory: err instanceof Error && err.name === "AbortError" ? "TIMEOUT" : "NETWORK",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async checkAvailability(
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    capacityOverride?: string
  ): Promise<ProductAvailabilityResult> {
    const { apiKey } = getConfig();
    if (!apiKey) {
      return {
        available: false,
        friendlyMessage: "Data delivery service is temporarily unavailable.",
        internalMessage: "DATAFLOWGH_API_KEY is not configured.",
        errorCategory: "AUTH",
      };
    }

    try {
      const products = await fetchDataflowProducts(false);
      const match = findMatchingProduct(
        products,
        networkCode,
        bundleCode,
        amountMb,
        capacityOverride
      );

      if (!match) {
        return {
          available: false,
          friendlyMessage:
            "This bundle package is currently unavailable on our provider. Please choose another package. No payment was taken.",
          internalMessage: `No matching DataflowGH product for network=${networkCode}, code=${bundleCode}, capacity=${normalizeCapacityString(capacityOverride, amountMb)}GB`,
          errorCategory: "NOT_FOUND",
        };
      }

      return {
        available: true,
        productCode: match.code,
        priceGhs: match.price,
        friendlyMessage: "Bundle available.",
        internalMessage: `Matched ${match.code} at GH₵ ${match.price.toFixed(2)}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuth = msg.includes("401") || msg.toUpperCase().includes("UNAUTHORIZED");
      return {
        available: false,
        friendlyMessage: isAuth
          ? "Data delivery service is temporarily unavailable. Please try again shortly."
          : "Unable to confirm bundle availability right now. Please try again in a moment.",
        internalMessage: msg,
        errorCategory: isAuth ? "AUTH" : "NETWORK",
      };
    }
  },

  async fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string,
    capacityOverride?: string,
    idempotencyKey?: string
  ): Promise<ProviderResult> {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const recipient = cleanPhone(recipientPhone);
    const maskedApiKey = maskSecret(apiKey);
    const maskedPhone = maskPhone(recipient);
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        status: "FAILED",
        errorCategory: "AUTH",
        message: "DATAFLOWGH_API_KEY is not configured.",
        friendlyMessage: "Data delivery service is temporarily unavailable.",
      };
    }

    let matched: ProviderProductItem | null = null;
    try {
      const products = await fetchDataflowProducts(false);
      matched = findMatchingProduct(products, networkCode, bundleCode, amountMb, capacityOverride);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuth = msg.includes("401") || msg.toUpperCase().includes("UNAUTHORIZED");
      await recordProviderCallLog({
        orderReference: orderRef,
        endpoint: "/products",
        networkKey: networkCode,
        maskedPhone,
        maskedApiKey,
        httpStatus: isAuth ? 401 : 0,
        success: false,
        providerStatus: "ERROR",
        friendlyMessage: "Failed to resolve bundle product",
        internalError: msg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        status: "FAILED",
        errorCategory: isAuth ? "AUTH" : "SERVER_ERROR",
        message: msg,
        friendlyMessage: isAuth
          ? "Data delivery service is temporarily unavailable."
          : "Temporary provider issue — your paid order will retry shortly.",
      };
    }

    if (!matched) {
      const msg = `Product not available on DataflowGH (network=${networkCode}, code=${bundleCode}, capacity=${normalizeCapacityString(capacityOverride, amountMb)}GB)`;
      await recordProviderCallLog({
        orderReference: orderRef,
        endpoint: "/orders",
        networkKey: networkCode,
        maskedPhone,
        maskedApiKey,
        httpStatus: 404,
        success: false,
        providerStatus: "PRODUCT_UNAVAILABLE",
        friendlyMessage: "Bundle not offered by provider",
        internalError: msg,
        durationMs: Date.now() - started,
      });
      return {
        success: false,
        status: "FAILED",
        httpStatus: 404,
        errorCategory: "NOT_FOUND",
        message: msg,
        friendlyMessage: "This selected bundle is unavailable right now. Support has been notified.",
      };
    }

    const rl = await consumeProviderRateLimit("/orders");
    if (!rl.allowed) {
      return {
        success: false,
        status: "PENDING",
        httpStatus: 429,
        errorCategory: "RATE_LIMIT",
        message: rl.reason ?? "Local /orders rate limit exceeded",
        friendlyMessage: "Your paid order is queued and will be delivered shortly.",
      };
    }

    const resolvedIdemKey = sanitizeIdempotencyKey(idempotencyKey || orderRef);

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/orders`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            productCode: matched.code,
            recipientPhone: recipient,
            idempotencyKey: resolvedIdemKey,
            expectedPrice: matched.price,
          }),
        },
        timeoutMs
      );

      const body = (await res.json().catch(() => ({}))) as DataflowOrderResponse;
      const durationMs = Date.now() - started;

      const currentBalance =
        typeof body.data?.balance === "number" ? body.data.balance : null;
      if (currentBalance !== null) {
        await updateProviderState({
          walletBalanceGhs: currentBalance,
          lastBalanceUpdateAt: new Date().toISOString(),
          balanceKnownFromProvider: true,
        }).catch(() => {});
      }

      if (res.ok && body.ok && body.data?.order) {
        const orderInfo = body.data.order;
        const remoteStatus = String(orderInfo.status ?? "processing").trim().toLowerCase();
        const providerRef = orderInfo.reference ? String(orderInfo.reference).trim() : undefined;
        const isCompleted = remoteStatus === "successful";
        const isFailed = remoteStatus === "failed";

        await updateProviderState({
          alertMessage: null,
          alertAt: null,
          alertHttpStatus: null,
        }).catch(() => {});

        await recordProviderCallLog({
          orderReference: orderRef,
          endpoint: "/orders",
          networkKey: networkCode,
          maskedPhone,
          maskedApiKey,
          httpStatus: res.status,
          success: !isFailed,
          providerStatus: remoteStatus.toUpperCase(),
          friendlyMessage: isCompleted
            ? `Delivered (Ref=${providerRef ?? "N/A"})`
            : isFailed
            ? `Provider returned failed (Ref=${providerRef ?? "N/A"})`
            : `Placed ${matched.code} (Ref=${providerRef ?? "N/A"}, Status=${remoteStatus})`,
          internalError: isFailed ? `Order ${providerRef ?? ""} returned failed immediately` : null,
          durationMs,
        });

        if (isFailed) {
          return {
            success: false,
            reference: providerRef,
            productCode: matched.code,
            walletBalanceGhs: currentBalance,
            httpStatus: res.status,
            status: "FAILED",
            autoRefundedToWallet: true,
            errorCategory: "BAD_REQUEST",
            message: `DataflowGH order ${providerRef ?? ""} immediately returned failed (refunded to DataflowGH wallet).`,
            friendlyMessage: "We could not complete this bundle delivery. Support has been notified.",
          };
        }

        return {
          success: true,
          reference: providerRef,
          productCode: matched.code,
          walletBalanceGhs: currentBalance,
          httpStatus: res.status,
          message: remoteStatus.toUpperCase(),
          friendlyMessage: isCompleted
            ? "Data bundle delivered successfully."
            : "Order placed with DataflowGH — waiting for bundle delivery.",
          status: isCompleted ? "COMPLETED" : "PENDING",
        };
      }

      const errCode = body.error?.code || "";
      const errMsg = body.error?.message || body.message || `HTTP ${res.status}`;
      const mapped = mapDataflowError(res.status, errCode, errMsg);

      if (errCode.toUpperCase() === "PRICE_CHANGED" || errCode.toUpperCase() === "PRODUCT_UNAVAILABLE") {
        productsCache = null;
      }

      if (mapped.category === "AUTH" || mapped.category === "INSUFFICIENT_BALANCE") {
        await updateProviderState({
          alertMessage: mapped.internalMessage,
          alertAt: new Date().toISOString(),
          alertHttpStatus: res.status,
        }).catch(() => {});
      }

      await recordProviderCallLog({
        orderReference: orderRef,
        endpoint: "/orders",
        networkKey: networkCode,
        maskedPhone,
        maskedApiKey,
        httpStatus: res.status,
        success: false,
        providerStatus: errCode || "ERROR",
        friendlyMessage: mapped.friendlyMessage,
        internalError: mapped.internalMessage,
        durationMs,
      });

      return {
        success: false,
        productCode: matched.code,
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
        endpoint: "/orders",
        networkKey: networkCode,
        maskedPhone,
        maskedApiKey,
        httpStatus: 0,
        success: false,
        providerStatus: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        friendlyMessage: "Temporary network issue placing order — retrying safely with same idempotencyKey.",
        internalError: internalMsg,
        durationMs: Date.now() - started,
      });

      return {
        success: false,
        productCode: matched.code,
        status: "FAILED",
        errorCategory: isTimeout ? "TIMEOUT" : "NETWORK",
        message: internalMsg,
        friendlyMessage: "We are confirming your delivery status. Please check back shortly.",
      };
    }
  },

  async checkStatus(providerRef: string, orderRef?: string): Promise<ProviderResult> {
    const { baseUrl, apiKey, timeoutMs } = getConfig();
    const cleanRef = providerRef.trim();
    const maskedApiKey = maskSecret(apiKey);
    const started = Date.now();

    if (!apiKey) {
      return {
        success: false,
        status: "PENDING",
        errorCategory: "AUTH",
        message: "DATAFLOWGH_API_KEY is not configured.",
      };
    }

    if (!cleanRef) {
      return {
        success: false,
        status: "FAILED",
        errorCategory: "BAD_REQUEST",
        message: "Missing provider reference.",
      };
    }

    const rl = await consumeProviderRateLimit("/orders/status");
    if (!rl.allowed) {
      return {
        success: false,
        status: "PENDING",
        httpStatus: 429,
        errorCategory: "RATE_LIMIT",
        message: rl.reason ?? "Local /orders/status rate limit exceeded",
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/orders/${encodeURIComponent(cleanRef)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
        },
        timeoutMs
      );

      const body = (await res.json().catch(() => ({}))) as DataflowOrderResponse;
      const durationMs = Date.now() - started;

      if (res.ok && body.ok && body.data?.order) {
        const remoteStatus = String(body.data.order.status ?? "processing")
          .trim()
          .toLowerCase();

        if (remoteStatus === "successful") {
          await recordProviderCallLog({
            orderReference: orderRef ?? null,
            endpoint: `/orders/${cleanRef}`,
            networkKey: null,
            maskedPhone: null,
            maskedApiKey,
            httpStatus: res.status,
            success: true,
            providerStatus: "SUCCESSFUL",
            friendlyMessage: "DataflowGH confirmed bundle delivery",
            internalError: null,
            durationMs,
          });
          return {
            success: true,
            reference: cleanRef,
            status: "COMPLETED",
            httpStatus: res.status,
            message: "SUCCESSFUL",
            friendlyMessage: "Your data bundle has been delivered!",
          };
        }

        if (remoteStatus === "failed") {
          await recordProviderCallLog({
            orderReference: orderRef ?? null,
            endpoint: `/orders/${cleanRef}`,
            networkKey: null,
            maskedPhone: null,
            maskedApiKey,
            httpStatus: res.status,
            success: false,
            providerStatus: "FAILED",
            friendlyMessage: "DataflowGH marked order failed (auto-refunded to provider wallet)",
            internalError: `DataflowGH status: failed (ref=${cleanRef})`,
            durationMs,
          });
          return {
            success: false,
            reference: cleanRef,
            status: "FAILED",
            httpStatus: res.status,
            autoRefundedToWallet: true,
            errorCategory: "BAD_REQUEST",
            message: `DataflowGH reported order ${cleanRef} failed (refunded to DataflowGH wallet).`,
            friendlyMessage: "We could not complete delivery. Our team has been notified to retry or refund you.",
          };
        }

        if (remoteStatus === "needs_review") {
          return {
            success: true,
            reference: cleanRef,
            status: "PENDING",
            httpStatus: res.status,
            message: "NEEDS_REVIEW",
            friendlyMessage: "Your order is under provider review.",
          };
        }

        return {
          success: true,
          reference: cleanRef,
          status: "PENDING",
          httpStatus: res.status,
          message: "PROCESSING",
          friendlyMessage: "Order placed with DataflowGH — waiting for bundle delivery.",
        };
      }

      const errCode = body.error?.code || "";
      const errMsg = body.error?.message || body.message || `HTTP ${res.status}`;
      const mapped = mapDataflowError(res.status, errCode, errMsg);

      if (res.status === 404 || errCode.toUpperCase() === "NOT_FOUND") {
        await recordProviderCallLog({
          orderReference: orderRef ?? null,
          endpoint: `/orders/${cleanRef}`,
          networkKey: null,
          maskedPhone: null,
          maskedApiKey,
          httpStatus: res.status,
          success: false,
          providerStatus: "NOT_FOUND",
          friendlyMessage: "Order reference not found on DataflowGH",
          internalError: mapped.internalMessage,
          durationMs,
        });
        return {
          success: false,
          reference: cleanRef,
          status: "FAILED",
          httpStatus: res.status,
          errorCategory: "NOT_FOUND",
          message: mapped.internalMessage,
        };
      }

      return {
        success: false,
        reference: cleanRef,
        status: "PENDING",
        httpStatus: res.status,
        errorCategory: mapped.category,
        message: mapped.internalMessage,
      };
    } catch (err) {
      return {
        success: false,
        reference: cleanRef,
        status: "PENDING",
        errorCategory: err instanceof Error && err.name === "AbortError" ? "TIMEOUT" : "NETWORK",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },
};
