export type ProviderErrorCategory =
  | "AUTH"
  | "BAD_REQUEST"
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
  fulfillBundle(
    recipientPhone: string,
    networkCode: string,
    bundleCode: string,
    amountMb: number,
    orderRef: string,
    capacityOverride?: string
  ): Promise<ProviderResult>;
  checkStatus?(providerRef: string): Promise<ProviderResult>;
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
