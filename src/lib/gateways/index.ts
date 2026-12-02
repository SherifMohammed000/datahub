import type { PaymentGateway } from "./types";
import { mockGateway } from "./mock";
import { paystackGateway } from "./paystack";

export type {
  PaymentGateway,
  GatewayInitResult,
  GatewayVerifyResult,
  GatewayRefundResult,
} from "./types";

export function getGateway(name?: string): PaymentGateway {
  const configured =
    name ??
    process.env.PAYMENT_GATEWAY ??
    (process.env.PAYSTACK_SECRET_KEY ? "paystack" : "mock");

  switch (configured.toLowerCase()) {
    case "paystack":
      return paystackGateway;
    case "mock":
    default:
      return mockGateway;
  }
}
