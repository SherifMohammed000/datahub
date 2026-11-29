import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { createOrder } from "@/lib/order-service";
import { getUserSession } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // 1. Rate-limit checkout: identify client by IP or forwarded header
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "127.0.0.1";

  const rl = rateLimit(`checkout:${ip}`);
  if (!rl.ok) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many checkout attempts. Please wait a minute before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": "60",
        },
      }
    );
  }

  try {
    const body = await req.json();
    const { bundleId, customerPhone, recipientPhone } = body;

    if (!bundleId || !customerPhone) {
      return NextResponse.json(
        { success: false, error: "bundleId and customerPhone are required" },
        { status: 400 }
      );
    }

    // Check if user is logged in
    const userSession = await getUserSession();

    const proto = req.headers.get("x-forwarded-proto") ?? "http";
    const host = req.headers.get("host") ?? "localhost:3000";
    const callbackUrl = `${proto}://${host}/order/CALLBACK_REF`;

    const result = await createOrder({
      bundleId: Number(bundleId),
      customerPhone: String(customerPhone),
      recipientPhone: recipientPhone ? String(recipientPhone) : undefined,
      callbackUrl,
      userId: userSession?.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error, reference: result.reference },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      orderReference: result.orderReference,
      amountGhs: result.amountGhs,
      paymentUrl: result.paymentUrl,
      requiresRedirect: result.requiresRedirect,
      instructions: result.instructions,
      networkName: result.networkName,
      bundleName: result.bundleName,
      recipient: result.recipient,
      userId: result.userId,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Internal server error processing checkout" },
      { status: 500 }
    );
  }
}
