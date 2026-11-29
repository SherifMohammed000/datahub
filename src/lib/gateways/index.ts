import type { PaymentGateway } from "./types";
import { mockGateway } from "./mock";
import { paystackGateway } from "./paystack";
import { hubtelGateway } from "./hubtel";

export type { PaymentGateway, GatewayInitResult, GatewayVerifyResult } from "./types";

export function getGateway(name?: string): PaymentGateway {
  const target = (name ?? process.env.PAYMENT_GATEWAY ?? "mock").toLowerCase();
  switch (target) {
    case "paystack":
      return paystackGateway;
    case "hubtel":
      return hubtelGateway;
    default:
      return mockGateway;
  }
}
