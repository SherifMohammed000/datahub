import type {
  PaymentGateway,
  GatewayInitResult,
  GatewayVerifyResult,
  GatewayRefundResult,
} from "./types";

const BASE_URL = "https://api-checkout.hubtel.com/v2";

function getAuthHeader(): string {
  const id = process.env.HUBTEL_CLIENT_ID ?? "";
  const secret = process.env.HUBTEL_CLIENT_SECRET ?? "";
  return `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
}

export const hubtelGateway: PaymentGateway = {
  name: "hubtel",

  async initializePayment(
    orderRef: string,
    amountGhs: number,
    _customerPhone: string,
    _networkCode: string,
    callbackUrl: string
  ): Promise<GatewayInitResult> {
    const merchant = process.env.HUBTEL_MERCHANT_ACCOUNT ?? "";

    try {
      const res = await fetch(
        `${BASE_URL}/merchantaccount/merchants/${merchant}/onlinecheckout/items/initiate`,
        {
          method: "POST",
          headers: {
            Authorization: getAuthHeader(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            totalAmount: amountGhs,
            description: `Data Bundle Purchase - ${orderRef}`,
            callbackUrl,
            returnUrl: callbackUrl,
            cancellationUrl: callbackUrl,
            clientReference: orderRef,
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === "Success") {
        const checkoutUrl = data.data?.checkoutUrl;
        const checkoutId = data.data?.checkoutId;
        return {
          success: true,
          gatewayReference: String(checkoutId ?? orderRef),
          paymentUrl: checkoutUrl,
          requiresRedirect: true,
          instructions: "Redirecting to Hubtel online checkout...",
        };
      }

      return {
        success: false,
        gatewayReference: orderRef,
        requiresRedirect: false,
        instructions: String(data.message ?? "Hubtel checkout init failed"),
      };
    } catch (err) {
      return {
        success: false,
        gatewayReference: orderRef,
        requiresRedirect: false,
        instructions: `Hubtel error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },

  async verifyPayment(gatewayRef: string): Promise<GatewayVerifyResult> {
    const merchant = process.env.HUBTEL_MERCHANT_ACCOUNT ?? "";

    try {
      const res = await fetch(
        `${BASE_URL}/merchantaccount/merchants/${merchant}/transactions/${encodeURIComponent(gatewayRef)}/status`,
        {
          headers: { Authorization: getAuthHeader(), Accept: "application/json" },
        }
      );

      const data = await res.json().catch(() => ({}));
      const status = data.data?.status;
      const isPaid = status === "Paid";
      return {
        success: isPaid,
        status: isPaid ? "PAID" : status === "Pending" ? "PENDING" : "FAILED",
        gatewayReference: gatewayRef,
        orderReference: data.data?.clientReference,
        message: String(data.message ?? (isPaid ? "Paid" : "Pending")),
      };
    } catch (err) {
      return {
        success: false,
        status: "PENDING",
        gatewayReference: gatewayRef,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async refundPayment(
    _gatewayRef: string,
    _amountGhs: number,
    _reason?: string
  ): Promise<GatewayRefundResult> {
    // TODO: Confirm Hubtel Merchant Online Checkout refund endpoint & payload schema for this merchant tier before sending live refund requests.
    return {
      success: false,
      notConfigured: true,
      status: "FAILED",
      message: "Hubtel automated gateway refund is not configured yet (pending merchant refund endpoint confirmation).",
    };
  },
};
