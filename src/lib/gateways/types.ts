export interface GatewayInitResult {
  success: boolean;
  gatewayReference: string;
  paymentUrl?: string;
  requiresRedirect: boolean;
  instructions: string;
}

export interface GatewayVerifyResult {
  success: boolean;
  status: "PAID" | "PENDING" | "FAILED";
  amountPaidGhs?: number;
  gatewayReference: string;
  orderReference?: string;
  message: string;
}

export interface GatewayRefundResult {
  success: boolean;
  refundReference?: string;
  status: "REFUNDED" | "PENDING" | "FAILED";
  message: string;
  notConfigured?: boolean;
}

export interface PaymentGateway {
  name: string;
  initializePayment(
    orderRef: string,
    amountGhs: number,
    customerPhone: string,
    networkCode: string,
    callbackUrl: string
  ): Promise<GatewayInitResult>;
  verifyPayment(gatewayRef: string): Promise<GatewayVerifyResult>;
  refundPayment(
    gatewayRef: string,
    amountGhs: number,
    reason?: string
  ): Promise<GatewayRefundResult>;
}
