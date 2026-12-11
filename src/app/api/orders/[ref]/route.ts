import { NextRequest, NextResponse } from "next/server";
import { getOrderByReference, type OrderStatus } from "@/lib/firestore";
import { reconcilePreviousOrders, verifyAndSyncOrderPayment } from "@/lib/order-service";
import { priceLabel, volumeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

function toCustomerStatus(status: OrderStatus): "Pending" | "Delivered" | "Failed" {
  switch (status) {
    case "DELIVERED":
      return "Delivered";
    case "FAILED":
    case "CANCELLED":
      return "Failed";
    case "PENDING_PAYMENT":
    case "PAID":
    case "QUEUED":
    case "DELIVERING":
    default:
      return "Pending";
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { ref: string } }
) {
  const { ref } = params;

  try {
    let order = await getOrderByReference(ref);

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    // If customer returned from Paystack checkout before webhook fired, verify payment directly
    if (order.status === "PENDING_PAYMENT" && order.paymentGateway === "paystack") {
      await verifyAndSyncOrderPayment(ref);
      order = (await getOrderByReference(ref)) ?? order;
    } else if (order.status !== "DELIVERED" && order.status !== "CANCELLED") {
      await reconcilePreviousOrders([order]);
      order = (await getOrderByReference(ref)) ?? order;
    }

    const customerStatus = toCustomerStatus(order.status);

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        reference: order.reference,
        customerPhone: order.customerPhone,
        recipientPhone: order.recipientPhone,
        status: customerStatus,
        internalStage: order.status,
        customerMessage: order.customerMessage,
        customerRefundStatus: order.customerRefundStatus,
        customerRefundRequestedAt: order.customerRefundRequestedAt ?? null,
        supportReported: Boolean(order.supportReported),
        supportReportedAt: order.supportReportedAt ?? null,
        supportMessage: order.supportMessage ?? null,
        supportResolvedAt: order.supportResolvedAt ?? null,
        amountGhs: order.amountGhs,
        amountFormatted: priceLabel(order.amountGhs),
        paymentGateway: order.paymentGateway,
        paidAt: order.paidAt,
        fulfilledAt: order.fulfilledAt,
        createdAt: order.createdAt,
        network: {
          code: order.networkKey,
          name: order.networkName,
          primaryColor: order.networkPrimaryColor,
        },
        bundle: {
          name: order.bundleName,
          capacity: order.capacity,
          volumeLabel: volumeLabel(order.dataAmountMb),
          validity: order.bundleValidity,
        },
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
