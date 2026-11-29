import { randomUUID } from "crypto";
import type { DataProvider, BundleItem, ProviderResult } from "./types";

const CATALOGUE: Record<string, BundleItem[]> = {
  mtn: [
    { code: "MTN-1GB-NOEXP", name: "1.0 GB Non-Expiry", dataAmountMb: 1024, validity: "Non-Expiry", priceGhs: 10, costGhs: 8.5 },
    { code: "MTN-2.5GB-NOEXP", name: "2.5 GB Non-Expiry", dataAmountMb: 2560, validity: "Non-Expiry", priceGhs: 22, costGhs: 19, popular: true },
    { code: "MTN-5GB-NOEXP", name: "5.0 GB Non-Expiry", dataAmountMb: 5120, validity: "Non-Expiry", priceGhs: 40, costGhs: 35, popular: true },
    { code: "MTN-10GB-NOEXP", name: "10.0 GB Non-Expiry", dataAmountMb: 10240, validity: "Non-Expiry", priceGhs: 75, costGhs: 65, popular: true },
    { code: "MTN-20GB-NOEXP", name: "20.0 GB Non-Expiry", dataAmountMb: 20480, validity: "Non-Expiry", priceGhs: 140, costGhs: 125 },
    { code: "MTN-50GB-NOEXP", name: "50.0 GB Non-Expiry", dataAmountMb: 51200, validity: "Non-Expiry", priceGhs: 320, costGhs: 290 },
    { code: "MTN-100GB-NOEXP", name: "100.0 GB Non-Expiry", dataAmountMb: 102400, validity: "Non-Expiry", priceGhs: 580, costGhs: 530 },
  ],
  telecel: [
    { code: "TC-1GB-30D", name: "1.0 GB (30 Days)", dataAmountMb: 1024, validity: "30 Days", priceGhs: 9, costGhs: 7.8 },
    { code: "TC-2.5GB-30D", name: "2.5 GB (30 Days)", dataAmountMb: 2560, validity: "30 Days", priceGhs: 20, costGhs: 17.5, popular: true },
    { code: "TC-5GB-30D", name: "5.0 GB (30 Days)", dataAmountMb: 5120, validity: "30 Days", priceGhs: 38, costGhs: 33, popular: true },
    { code: "TC-10GB-30D", name: "10.0 GB (30 Days)", dataAmountMb: 10240, validity: "30 Days", priceGhs: 70, costGhs: 61, popular: true },
    { code: "TC-20GB-30D", name: "20.0 GB (30 Days)", dataAmountMb: 20480, validity: "30 Days", priceGhs: 130, costGhs: 115 },
    { code: "TC-50GB-30D", name: "50.0 GB (30 Days)", dataAmountMb: 51200, validity: "30 Days", priceGhs: 300, costGhs: 270 },
  ],
  at: [
    { code: "AT-1.5GB-NOEXP", name: "1.5 GB Big Time", dataAmountMb: 1536, validity: "Non-Expiry", priceGhs: 10, costGhs: 8 },
    { code: "AT-3GB-NOEXP", name: "3.0 GB Big Time", dataAmountMb: 3072, validity: "Non-Expiry", priceGhs: 20, costGhs: 17, popular: true },
    { code: "AT-6GB-NOEXP", name: "6.0 GB Big Time", dataAmountMb: 6144, validity: "Non-Expiry", priceGhs: 36, costGhs: 31, popular: true },
    { code: "AT-12GB-NOEXP", name: "12.0 GB Big Time", dataAmountMb: 12288, validity: "Non-Expiry", priceGhs: 68, costGhs: 59, popular: true },
    { code: "AT-25GB-NOEXP", name: "25.0 GB Big Time", dataAmountMb: 25600, validity: "Non-Expiry", priceGhs: 125, costGhs: 110 },
    { code: "AT-60GB-NOEXP", name: "60.0 GB Big Time", dataAmountMb: 61440, validity: "Non-Expiry", priceGhs: 280, costGhs: 250 },
  ],
};

export const mockProvider: DataProvider = {
  name: "mock",

  async fetchBundles(networkCode) {
    return CATALOGUE[networkCode] ?? [];
  },

  async fulfillBundle(recipientPhone, networkCode, _bundleCode, amountMb, _orderRef) {
    if (recipientPhone.endsWith("0000")) {
      return { success: false, reference: `MOCK-ERR-${randomUUID().slice(0, 6)}`, message: "Simulated telco rejection: destination barred", status: "FAILED" };
    }
    const ref = `MOCK-${networkCode.toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    return { success: true, reference: ref, message: `Credited ${amountMb} MB to ${recipientPhone}`, status: "COMPLETED" };
  },

  async checkStatus(providerRef) {
    return { success: true, reference: providerRef, message: "Delivered", status: "COMPLETED" };
  },
};
