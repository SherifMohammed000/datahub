import type { DataProvider, BundleItem, ProviderResult } from "./types";
import { mockProvider } from "./mock";

function getConfig() {
  return {
    url: (process.env.GENERIC_PROVIDER_URL ?? "").replace(/\/+$/, ""),
    apiKey: process.env.GENERIC_PROVIDER_API_KEY ?? "",
  };
}

export const genericProvider: DataProvider = {
  name: "generic",

  async fetchBundles(networkCode: string): Promise<BundleItem[]> {
    const { url, apiKey } = getConfig();
    if (!url) return (await mockProvider.fetchBundles?.(networkCode)) ?? [];

    try {
      const res = await fetch(`${url}/bundles?network=${encodeURIComponent(networkCode)}`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        next: { revalidate: 300 },
      });
      if (res.ok) {
        const data = await res.json();
        return data.bundles ?? [];
      }
    } catch {
      // Fallback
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
    const { url, apiKey } = getConfig();
    if (!url) {
      return mockProvider.fulfillBundle(recipientPhone, networkCode, bundleCode, amountMb, orderRef);
    }

    try {
      const res = await fetch(`${url}/topup`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          order_reference: orderRef,
          recipient: recipientPhone,
          network: networkCode,
          bundle_code: bundleCode,
          amount_mb: amountMb,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return {
          success: true,
          reference: String(data.provider_reference ?? orderRef),
          message: String(data.message ?? "Fulfillment successful"),
          status: "COMPLETED",
        };
      }
      return {
        success: false,
        message: String(data.message ?? `HTTP ${res.status}`),
        status: "FAILED",
      };
    } catch (err) {
      return {
        success: false,
        message: `Connection error: ${err instanceof Error ? err.message : String(err)}`,
        status: "FAILED",
      };
    }
  },

  async checkStatus(providerRef: string): Promise<ProviderResult> {
    const { url, apiKey } = getConfig();
    if (!url) {
      return (
        (await mockProvider.checkStatus?.(providerRef)) ?? {
          success: false,
          reference: providerRef,
          message: "Unsupported",
          status: "PENDING",
        }
      );
    }
    try {
      const res = await fetch(`${url}/status/${encodeURIComponent(providerRef)}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      return {
        success: data.status === "COMPLETED",
        reference: providerRef,
        message: String(data.message ?? ""),
        status: data.status ?? "PENDING",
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
