import { randomUUID } from "crypto";
import type { PaymentGateway, GatewayInitResult, GatewayVerifyResult } from "./types";

const INSTRUCTIONS: Record<string, string> = {
  mtn: "A MoMo prompt has been sent to your phone. Enter your PIN to approve. (Dial *170# → My Wallet → My Approvals if no prompt).",
  telecel: "A Telecel Cash prompt has been sent. Enter your PIN to approve.",
  at: "An AT Money prompt has been sent. Enter your PIN to approve.",
};

export const mockGateway: PaymentGateway = {
  name: "mock",

  async initializePayment(_orderRef, amountGhs, _customerPhone, networkCode) {
    const ref = `MOCK-MOMO-${randomUUID().slice(0, 8).toUpperCase()}`;
    return {
      success: true,
      gatewayReference: ref,
      requiresRedirect: false,
      instructions: INSTRUCTIONS[networkCode] ?? `Approve GH₵ ${amountGhs.toFixed(2)} on your phone.`,
    };
  },

  async verifyPayment(gatewayRef) {
    if (gatewayRef.includes("FAIL")) {
      return { success: false, status: "FAILED", gatewayReference: gatewayRef, message: "Simulated MoMo cancellation" };
    }
    return { success: true, status: "PAID", gatewayReference: gatewayRef, message: "Payment verified (mock)" };
  },
};
