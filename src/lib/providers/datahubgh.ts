import { cleanPhone } from "@/lib/phone";
import type { DataProvider, BundleItem, ProviderResult } from "./types";
import { mockProvider } from "./mock";

const DEFAULT_BASE_URL = "https://app.datahubgh.com/api/external";

function getConfig() {
  return {
    baseUrl: (process.env.DATAHUBGH_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiKey: (process.env.DATAHUBGH_API_KEY ?? "").trim(),
    mtnNetworkKey: process.env.DATAHUBGH_MTN_NETWORK_KEY || "YELLO",
    atNetworkKey: process.env.DATAHUBGH_AT_NETWORK_KEY || "AT_BIGTIME",
    autoSubmitBeneficiary: process.env.DATAHUBGH_AUTO_SUBMIT_BENEFICIARY === "true",
  };
}

/**
 * Map internal network code ('mtn' | 'telecel' | 'at') to DataHubGH networkKey.
 */
function resolveNetworkKey(networkCode: string, bundleCode: string): string {
  const { mtnNetworkKey, atNetworkKey } = getConfig();
  const code = networkCode.toLowerCase();
  const bundleUpper = bundleCode.toUpperCase();

  switch (code) {
    case "mtn":
      if (bundleUpper.includes("XPRESS")) return "mtn_xpress";
      return mtnNetworkKey;
    case "telecel":
      return "TELECEL";
    case "at":
      if (bundleUpper.includes("ISHARE") || bundleUpper.includes("INSTANT") || bundleUpper.includes("PREMIUM")) {
        return "AT_PREMIUM";
      }
      return atNetworkKey;
    default:
      return networkCode.toUpperCase();
  }
}

/**
 * Convert MB to DataHubGH capacity string in GB (e.g. 1024 -> "1", 2560 -> "2.5").
 */
function mbToCapacityGb(amountMb: number): string {
  const gb = amountMb / 1024;
  return Number.isInteger(gb) ? String(gb) : String(Number(gb.toFixed(2)));
}

export const datahubGhProvider: DataProvider = {
  name: "datahubgh",

  async fetchBundles(networkCode: string): Promise<BundleItem[]> {
    // DataHubGH external API v2.3.0 exposes purchase/verify/refund endpoints;
    // bundle catalogue is served from local DB / standard Ghana catalogue.
    return mockProvider.fetchBundles(networkCode);
  },

  async fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string
  ): Promise<ProviderResult> {
    const { baseUrl, apiKey, autoSubmitBeneficiary } = getConfig();

    if (!apiKey) {
      return {
        success: false,
        message: "DATAHUBGH_API_KEY is not configured in environment variables.",
        status: "FAILED",
      };
    }

    const recipient = cleanPhone(recipientPhone);
    const networkKey = resolveNetworkKey(networkCode, bundleCode);
    const capacity = mbToCapacityGb(amountMb);

    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-Key": apiKey,
    };

    try {
      const res = await fetch(`${baseUrl}/data-purchase`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          networkKey,
          recipient,
          capacity,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        const remoteStatus = String(data.data?.status ?? "PROCESSING").toUpperCase();
        const isCompleted = remoteStatus === "SUCCESSFUL" || remoteStatus === "COMPLETED";
        const providerRef = String(data.data?.reference ?? orderRef);

        return {
          success: true,
          reference: providerRef,
          message: String(data.message ?? "Order placed with DataHubGH"),
          status: isCompleted ? "COMPLETED" : "PENDING",
        };
      }

      // Handle unverified MTN beneficiary (HTTP 422)
      if (res.status === 422 && autoSubmitBeneficiary) {
        await fetch(`${baseUrl}/beneficiaries`, {
          method: "POST",
          headers,
          body: JSON.stringify({ numbers: [recipient] }),
        }).catch(() => {});
      }

      const errorMsg = String(
        data.message || data.error || `DataHubGH API error (HTTP ${res.status})`
      );
      return {
        success: false,
        message: errorMsg,
        status: "FAILED",
      };
    } catch (err) {
      return {
        success: false,
        message: `DataHubGH connection error: ${err instanceof Error ? err.message : String(err)}`,
        status: "FAILED",
      };
    }
  },

  async checkStatus(providerRef: string): Promise<ProviderResult> {
    return {
      success: false,
      reference: providerRef,
      message: "Status updates are delivered asynchronously via DataHubGH webhook (/api/webhooks/datahubgh).",
      status: "PENDING",
    };
  },
};
