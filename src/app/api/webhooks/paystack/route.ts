import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { getOrderByReference, updateOrderRecord } from "@/lib/firestore";
import { processPaymentSuccess } from "@/lib/order-service";

export const dynamic = "force-dynamic";

function verifyPaystackSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
  if (!secret) {
    return NextResponse.json({ message: "PAYSTACK_SECRET_KEY not configured" }, { status: 500 });
  }

  const signature = (req.headers.get("x-paystack-signature") ?? "").trim();

  try {
    const rawBody = await req.text();

    if (!verifyPaystackSignature(rawBody, signature, secret)) {
      return NextResponse.json({ message: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const event = String(payload.event ?? "");
    const data = payload.data ?? {};

    if (event === "charge.success") {
      const orderRef = data.reference ? String(data.reference) : null;
      const gatewayRef = String(data.id ?? orderRef ?? "");
      const currency = String(data.currency ?? "GHS").toUpperCase();
      const paidGhs = Number(data.amount ?? 0) / 100;

      if (orderRef) {
        const order = await getOrderByReference(orderRef);
        if (!order) {
          return NextResponse.json({ status: "ignored" }, { status: 200 });
        }

        if (currency !== "GHS" || paidGhs + 0.01 < order.amountGhs) {
          await updateOrderRecord(
            order.reference,
            {
              status: "FAILED",
              needsAdminAttention: true,
              flagReason: `Paystack webhook mismatch: ${currency} ${paidGhs} vs expected GHS ${order.amountGhs}`,
              failureReason: "Payment currency or amount mismatch",
              customerMessage: "Payment verification mismatch. Please contact support.",
            },
            {
              event: "WEBHOOK_AMOUNT_MISMATCH",
              details: `Received ${currency} ${paidGhs}, expected GHS ${order.amountGhs}`,
            }
          );
          return NextResponse.json({ status: "amount_mismatch" }, { status: 200 });
        }

        await processPaymentSuccess(orderRef, gatewayRef);
      }
    } else if (event === "refund.processed" || event === "refund.failed") {
      const orderRef = data.transaction_reference ? String(data.transaction_reference) : null;
      if (orderRef) {
        const order = await getOrderByReference(orderRef);
        if (order) {
          const nextRefundStatus = event === "refund.processed" ? "REFUNDED" : "FAILED";
          await updateOrderRecord(
            order.reference,
            {
              customerRefundStatus: nextRefundStatus,
            },
            {
              event: `PAYSTACK_${event.toUpperCase()}`,
              details: `Paystack refund status updated to ${nextRefundStatus}`,
            }
          );
        }
      }
    }

    return NextResponse.json({ status: "processed" }, { status: 200 });
  } catch (err) {
    console.error("[paystack webhook error]", err);
    return NextResponse.json({ message: "Webhook parsing error" }, { status: 500 });
  }
}
