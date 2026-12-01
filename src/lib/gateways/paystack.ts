import type {
  PaymentGateway,
  GatewayInitResult,
  GatewayVerifyResult,
  GatewayRefundResult,
} from "./types";

const BASE_URL = "https://api.paystack.co";

export const paystackGateway: PaymentGateway = {
  name: "paystack",

  async initializePayment(
    orderRef: string,
    amountGhs: number,
    customerPhone: string,
    networkCode: string,
    callbackUrl: string
  ): Promise<GatewayInitResult> {
    const secretKey = process.env.PAYSTACK_SECRET_KEY ?? "";
    const amountPesewas = Math.round(amountGhs * 100);
    const cleanPhone = customerPhone.replace(/\D/g, "");
    const email = `customer_${cleanPhone}@mashahub.com`;

    try {
      const res = await fetch(`${BASE_URL}/transaction/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          reference: orderRef,
          amount: String(amountPesewas),
          currency: "GHS",
          email,
          callback_url: callbackUrl,
          channels: ["mobile_money", "card"],
          metadata: {
            order_reference: orderRef,
            customer_phone: customerPhone,
            network: networkCode,
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status) {
        return {
          success: true,
          gatewayReference: orderRef,
          paymentUrl: data.data?.authorization_url,
          requiresRedirect: true,
          instructions: "Redirecting to Paystack secure checkout...",
        };
      }

      return {
        success: false,
        gatewayReference: orderRef,
        requiresRedirect: false,
        instructions: String(data.message ?? "Failed to initialize Paystack"),
      };
    } catch (err) {
      return {
        success: false,
        gatewayReference: orderRef,
        requiresRedirect: false,
        instructions: `Paystack error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },

  async verifyPayment(gatewayRef: string): Promise<GatewayVerifyResult> {
    const secretKey = process.env.PAYSTACK_SECRET_KEY ?? "";

    try {
      const res = await fetch(`${BASE_URL}/transaction/verify/${encodeURIComponent(gatewayRef)}`, {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: "application/json",
        },
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status) {
        const tx = data.data ?? {};
        const isSuccess = tx.status === "success";
        const isFailed = tx.status === "failed";

        return {
          success: isSuccess,
          status: isSuccess ? "PAID" : isFailed ? "FAILED" : "PENDING",
          amountPaidGhs: Number(tx.amount ?? 0) / 100,
          gatewayReference: gatewayRef,
          orderReference: String(tx.reference ?? gatewayRef),
          message: String(tx.gateway_response ?? (isSuccess ? "Verified" : "Pending")),
        };
      }

      return {
        success: false,
        status: "FAILED",
        gatewayReference: gatewayRef,
        message: String(data.message ?? "Verification failed"),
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
    gatewayRef: string,
    amountGhs: number,
    reason = "Data bundle delivery failed"
  ): Promise<GatewayRefundResult> {
    const secretKey = process.env.PAYSTACK_SECRET_KEY ?? "";
    if (!secretKey) {
      return {
        success: false,
        status: "FAILED",
        message: "PAYSTACK_SECRET_KEY is not configured.",
      };
    }

    const amountPesewas = Math.round(amountGhs * 100);
    try {
      const res = await fetch(`${BASE_URL}/refund`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          transaction: gatewayRef,
          amount: amountPesewas,
          merchant_note: reason,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status) {
        const refundId = data.data?.id ? String(data.data.id) : gatewayRef;
        const remoteStatus = String(data.data?.status ?? "pending").toLowerCase();
        return {
          success: true,
          refundReference: refundId,
          status: remoteStatus === "processed" ? "REFUNDED" : "PENDING",
          message: String(data.message ?? "Paystack refund initiated"),
        };
      }

      return {
        success: false,
        status: "FAILED",
        message: String(data.message ?? `Paystack refund error (HTTP ${res.status})`),
      };
    } catch (err) {
      return {
        success: false,
        status: "FAILED",
        message: `Paystack refund error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
