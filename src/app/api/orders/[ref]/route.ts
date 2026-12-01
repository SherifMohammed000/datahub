import { NextRequest, NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/firestore";
import { priceLabel, volumeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { ref: string } }
) {
  const { ref } = params;

  try {
    const order = await getOrderByReference(ref);

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        reference: order.reference,
        customerPhone: order.customerPhone,
        recipientPhone: order.recipientPhone,
        status: order.status,
        amountGhs: order.amountGhs,
        amountFormatted: priceLabel(order.amountGhs),
        paymentGateway: order.paymentGateway,
        gatewayReference: order.gatewayReference,
        dataProvider: order.dataProvider,
        providerReference: order.providerReference,
        failureReason: order.failureReason,
        paidAt: order.paidAt,
        fulfilledAt: order.fulfilledAt,
        createdAt: order.createdAt,
        network: {
          code: order.networkCode,
          name: order.networkName,
          primaryColor: order.networkPrimaryColor,
        },
        bundle: {
          name: order.bundleName,
          volumeLabel: volumeLabel(order.dataAmountMb),
          validity: order.bundleValidity,
        },
        logs: order.logs.slice(0, 10),
      },
    });
  } catch (err) {
    console.error("[api/orders/ref]", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch order status" },
      { status: 500 }
    );
  }
}
