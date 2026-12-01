import type { DataProvider, BundleItem, ProviderResult } from "./types";
import { mockProvider } from "./mock";

const BASE_URL = "https://api-topups.hubtel.com/v1";

function getAuthHeader(): string {
  const id = process.env.HUBTEL_CLIENT_ID ?? "";
  const secret = process.env.HUBTEL_CLIENT_SECRET ?? "";
  return `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
}

export const hubtelProvider: DataProvider = {
  name: "hubtel",

  async fetchBundles(networkCode: string): Promise<BundleItem[]> {
    const clientId = process.env.HUBTEL_CLIENT_ID;
    if (!clientId) {
      return (await mockProvider.fetchBundles?.(networkCode)) ?? [];
    }

    try {
      const res = await fetch(`${BASE_URL}/items?category=data&network=${networkCode}`, {
        headers: {
          Authorization: getAuthHeader(),
          Accept: "application/json",
        },
        next: { revalidate: 300 },
      });

      if (res.ok) {
        const json = await res.json();
        const items = json.data ?? [];
        return items.map((item: Record<string, unknown>) => ({
          code: String(item.id ?? ""),
          name: String(item.name ?? ""),
          dataAmountMb: Number(item.dataAmountMb ?? 1024),
          validity: String(item.validity ?? "Non-Expiry"),
          priceGhs: Number(item.price ?? 0),
          costGhs: Number(item.costPrice ?? 0),
        }));
      }
    } catch {
      // Fallback to default catalogue if Hubtel API is unreachable
    }
    return (await mockProvider.fetchBundles?.(networkCode)) ?? [];
  },

  async fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string
  ): Promise<ProviderResult> {
    const account = process.env.HUBTEL_MERCHANT_ACCOUNT ?? "";
    const digits = recipientPhone.replace(/\D/g, "");
    const intlPhone = digits.startsWith("0") && digits.length === 10 ? `233${digits.slice(1)}` : digits;

    try {
      const res = await fetch(`${BASE_URL}/merchant-account/${account}/topup/data`, {
        method: "POST",
        headers: {
          Authorization: getAuthHeader(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          clientReference: orderRef,
          destination: intlPhone,
          serviceCode: bundleCode,
          channel: networkCode.toLowerCase(),
          amount: amountMb,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && (data.status === "Success" || data.status === "Pending")) {
        const txId = String(data.transactionId ?? data.hubtelTransactionId ?? orderRef);
        return {
          success: true,
          reference: txId,
          message: "Topup request received by Hubtel",
          status: data.status === "Success" ? "COMPLETED" : "PENDING",
        };
      }
      return {
        success: false,
        message: String(data.message ?? `Hubtel HTTP ${res.status}`),
        status: "FAILED",
      };
    } catch (err) {
      return {
        success: false,
        message: `Hubtel connection error: ${err instanceof Error ? err.message : String(err)}`,
        status: "FAILED",
      };
    }
  },

  async checkStatus(providerRef: string): Promise<ProviderResult> {
    try {
      const res = await fetch(`${BASE_URL}/transactions/${providerRef}/status`, {
        headers: { Authorization: getAuthHeader(), Accept: "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      const ok = data.status === "Success";
      return {
        success: ok,
        reference: providerRef,
        message: String(data.message ?? "Status checked"),
        status: ok ? "COMPLETED" : "FAILED",
      };
    } catch (err) {
      return {
        success: false,
        reference: providerRef,
        message: err instanceof Error ? err.message : String(err),
        status: "FAILED",
      };
    }
  },
};
