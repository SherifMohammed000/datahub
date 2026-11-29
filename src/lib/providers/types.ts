export interface ProviderResult {
  success: boolean;
  reference?: string;
  message: string;
  status: "PENDING" | "COMPLETED" | "FAILED";
}

export interface BundleItem {
  code: string;
  name: string;
  dataAmountMb: number;
  validity: string;
  priceGhs: number;
  costGhs: number;
  popular?: boolean;
}

export interface DataProvider {
  name: string;
  fetchBundles(networkCode: string): Promise<BundleItem[]>;
  fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string
  ): Promise<ProviderResult>;
  checkStatus(providerRef: string): Promise<ProviderResult>;
}
