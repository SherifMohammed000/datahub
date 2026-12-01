import { randomUUID } from "crypto";
import type {
  PaymentGateway,
  GatewayInitResult,
  GatewayVerifyResult,
  GatewayRefundResult,
} from "./types";

const INSTRUCTIONS: Record<string, string> = {
  YELLO: "A MoMo prompt has been sent to your phone. Enter your PIN to approve. (Dial *170# → My Wallet → My Approvals if no prompt).",
  mtn_xpress: "A MoMo prompt has been sent to your phone. Enter your PIN to approve.",
  TELECEL: "A Telecel Cash prompt has been sent. Enter your PIN to approve.",
  AT_PREMIUM: "An AT Money prompt has been sent. Enter your PIN to approve.",
  AT_BIGTIME: "An AT Money prompt has been sent. Enter your PIN to approve.",
};

export const mockGateway: PaymentGateway = {
  name: "mock",

  async initializePayment(_orderRef, amountGhs, _customerPhone, networkCode): Promise<GatewayInitResult> {
    const ref = `MOCK-MOMO-${randomUUID().slice(0, 8).toUpperCase()}`;
    return {
      success: true,
      gatewayReference: ref,
      requiresRedirect: false,
      instructions: INSTRUCTIONS[networkCode] ?? `Approve GH₵ ${amountGhs.toFixed(2)} on your phone.`,
    };
  },

  async verifyPayment(gatewayRef): Promise<GatewayVerifyResult> {
    if (gatewayRef.includes("FAIL")) {
      return { success: false, status: "FAILED", gatewayReference: gatewayRef, message: "Simulated MoMo cancellation" };
    }
    return { success: true, status: "PAID", gatewayReference: gatewayRef, message: "Payment verified (mock)" };
  },

  async refundPayment(gatewayRef, amountGhs, reason): Promise<GatewayRefundResult> {
    const refundRef = `MOCK-REF-${randomUUID().slice(0, 8).toUpperCase()}`;
    return {
      success: true,
      refundReference: refundRef,
      status: "REFUNDED",
      message: `Simulated refund of GH₵ ${amountGhs.toFixed(2)} for ${gatewayRef}${reason ? ` (${reason})` : ""}.`,
    };
  },
};
