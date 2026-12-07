export type ProviderErrorCategory =
  | "AUTH"
  | "BAD_REQUEST"
  | "INSUFFICIENT_BALANCE"
  | "NOT_FOUND"
  | "UNVERIFIED_RECIPIENT"
  | "RATE_LIMIT"
  | "SERVER_ERROR"
  | "TIMEOUT"
  | "NETWORK"
  | "NOT_CONFIGURED";

export interface ProviderResult {
  success: boolean;
  reference?: string;
  orderNumber?: string | null;
  message: string;
  friendlyMessage?: string;
  status: "PENDING" | "COMPLETED" | "FAILED";
  walletBalanceGhs?: number | null;
  httpStatus?: number;
  errorCategory?: ProviderErrorCategory;
  notConfigured?: boolean;
  autoRefundedToWallet?: boolean;
  productCode?: string;
}

export interface ProviderProductItem {
  code: string;
  name: string;
  kind: string;
  network: string | null;
  networkKey: string | null;
  capacityGb: string | null;
  listPrice: number;
  agentDiscount: number;
  price: number;
  currency: string;
}

export interface ProviderBalanceResult {
  success: boolean;
  balanceGhs: number | null;
  currency: string;
  agent?: boolean;
  message: string;
  httpStatus?: number;
  errorCategory?: ProviderErrorCategory;
}

export interface ProductAvailabilityResult {
  available: boolean;
  productCode?: string;
  priceGhs?: number;
  friendlyMessage: string;
  internalMessage: string;
  errorCategory?: ProviderErrorCategory;
}

export interface VerifyNumberResult {
  success: boolean;
  verified: boolean;
  friendlyMessage: string;
  internalMessage: string;
  httpStatus?: number;
  errorCategory?: ProviderErrorCategory;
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
  fetchBundles?(networkCode: string): Promise<BundleItem[]>;
  fetchProducts?(): Promise<ProviderProductItem[]>;
  fetchBalance?(): Promise<ProviderBalanceResult>;
  checkAvailability?(
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    capacityOverride?: string,
    orderRef?: string
  ): Promise<ProductAvailabilityResult>;
  fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string,
    capacityOverride?: string,
    idempotencyKey?: string
  ): Promise<ProviderResult>;
  checkStatus?(providerRef: string, orderRef?: string): Promise<ProviderResult>;
  verifyNumber?(
    networkKey: string,
    recipientPhone: string,
    isPortedNumber?: boolean,
    orderRef?: string
  ): Promise<VerifyNumberResult>;
  submitBeneficiary?(
    numbers: string[],
    orderRef?: string
  ): Promise<
    ProviderResult & {
      submittedNumbers?: string[];
      invalidNumbers?: string[];
    }
  >;
  refundOrder?(
    identifier:
      | string
      | { reference?: string | null; orderNumber?: string | number | null },
    orderRef?: string
  ): Promise<
    ProviderResult & {
      refundedAmountGhs?: number | null;
    }
  >;
}
