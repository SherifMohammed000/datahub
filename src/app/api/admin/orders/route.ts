import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getAdminOrders } from "@/lib/firestore";
import { fulfillOrder } from "@/lib/order-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authenticated = await isAdmin();
  if (!authenticated) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");

  try {
    const orders = await getAdminOrders(status);

    return NextResponse.json({
      success: true,
      orders: orders.map((o) => ({
        id: o.id,
        reference: o.reference,
        customerPhone: o.customerPhone,
        recipientPhone: o.recipientPhone,
        network: o.networkName,
        networkCode: o.networkCode,
        bundle: o.bundleName,
        amountGhs: o.amountGhs,
        status: o.status,
        paymentGateway: o.paymentGateway,
        gatewayReference: o.gatewayReference,
        dataProvider: o.dataProvider,
        providerReference: o.providerReference,
        failureReason: o.failureReason,
        createdAt: o.createdAt,
      })),
    });
  } catch (err) {
    console.error("[api/admin/orders]", err);
    return NextResponse.json({ success: false, error: "Failed to query orders" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authenticated = await isAdmin();
  if (!authenticated) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId } = await req.json();
    if (!orderId) {
      return NextResponse.json({ success: false, error: "orderId is required" }, { status: 400 });
    }

    await fulfillOrder(String(orderId));
    return NextResponse.json({ success: true, message: "Fulfillment retry dispatched" });
  } catch (err) {
    console.error("[api/admin/orders retry]", err);
    return NextResponse.json({ success: false, error: "Retry action failed" }, { status: 500 });
  }
}
