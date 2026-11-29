import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "crypto";
import { processPaymentSuccess } from "@/lib/order-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.PAYSTACK_SECRET_KEY ?? "";
  const signature = req.headers.get("x-paystack-signature") ?? "";

  try {
    const rawBody = await req.text();

    // Verify HMAC-SHA512 signature if secret key configured
    if (secret && signature) {
      const hash = createHmac("sha512", secret).update(rawBody).digest("hex");
      if (hash !== signature) {
        return NextResponse.json({ message: "Invalid signature" }, { status: 400 });
      }
    }

    const payload = JSON.parse(rawBody);
    if (payload.event === "charge.success") {
      const orderRef = payload.data?.reference;
      const gatewayRef = String(payload.data?.id ?? orderRef);

      if (orderRef) {
        await processPaymentSuccess(orderRef, gatewayRef);
      }
    }

    return NextResponse.json({ status: "processed" }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ message: "Webhook parsing error" }, { status: 500 });
  }
}
