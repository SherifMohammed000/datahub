import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getAdminOrders, getOrderByReference, flagStuckOrders } from "@/lib/firestore";
import {
  fulfillOrder,
  markCustomerManuallyRefunded,
  reconcilePreviousOrders,
  refundCustomerViaGateway,
  resendOrderSmsByAdmin,
  resolveOrderSupportReport,
  syncOrderStatusFromProvider,
} from "@/lib/order-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authenticated = await isAdmin();
  if (!authenticated) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");

  try {
    await reconcilePreviousOrders();
    await flagStuckOrders(30);
    const orders = await getAdminOrders(status);

    return NextResponse.json({
      success: true,
      orders: orders.map((o) => ({
        id: o.id,
        reference: o.reference,
        customerPhone: o.customerPhone,
        recipientPhone: o.recipientPhone,
        network: o.networkName,
        networkCode: o.networkKey,
        bundle: o.bundleName,
        capacity: o.capacity,
        costPrice: o.costPrice,
        sellingPrice: o.sellingPrice,
        amountGhs: o.amountGhs,
        status: o.status,
        providerStatus: o.providerStatus,
        providerOrderNumber: o.providerOrderNumber,
        providerReference: o.providerReference,
        paymentGateway: o.paymentGateway,
        gatewayReference: o.gatewayReference,
        paidAt: o.paidAt,
        fulfilledAt: o.fulfilledAt ?? null,
        dataProvider: o.dataProvider,
        customerRefundStatus: o.customerRefundStatus,
        customerRefundReference: o.customerRefundReference,
        customerRefundRequestedAt: o.customerRefundRequestedAt ?? null,
        customerRefundReason: o.customerRefundReason ?? null,
        providerRefundStatus: o.providerRefundStatus,
        needsAdminAttention: o.needsAdminAttention,
        isStuck: o.isStuck,
        flagReason: o.flagReason,
        failureReason: o.failureReason,
        purchaseSmsSentAt: o.purchaseSmsSentAt ?? null,
        deliverySmsSentAt: o.deliverySmsSentAt ?? null,
        supportReported: Boolean(o.supportReported),
        supportReportedAt: o.supportReportedAt ?? null,
        supportMessage: o.supportMessage ?? null,
        supportResolvedAt: o.supportResolvedAt ?? null,
        logs: (o.logs ?? []).slice(0, 20),
        createdAt: o.createdAt,
      })),
    });
  } catch (err) {
    console.error("[api/admin/orders]", err);
    return NextResponse.json({ success: false, error: "Failed to query orders" }, { status: 500 });
  }
}

/**
 * POST /api/admin/orders
 * Supported actions:
 * - "refund_customer": Admin approval to refund a paid, FAILED order requested by customer via gateway
 * - "mark_customer_refunded": Admin approval to mark a paid, FAILED order manually refunded (e.g. direct MoMo)
 * - "check_status": Poll provider status for an in-flight order
 * - "retry_fulfillment": Retry fulfillment for a paid failed/queued order
 * - "resolve_support": Mark customer's non-delivery support report as resolved
 * - "resend_purchase_sms" / "resend_delivery_sms": Send or resend customer SMS via mNotify
 */
export async function POST(req: NextRequest) {
  const authenticated = await isAdmin();
  if (!authenticated) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId, action, reason } = await req.json();
    if (!orderId) {
      return NextResponse.json({ success: false, error: "orderId is required" }, { status: 400 });
    }

    const ref = String(orderId);

    if (action === "refund_customer" || action === "mark_customer_refunded") {
      const order = await getOrderByReference(ref);
      if (!order) {
        return NextResponse.json({ success: false, message: "Order not found" }, { status: 404 });
      }
      if (!order.paidAt || !order.gatewayReference) {
        return NextResponse.json(
          { success: false, message: "Order has no confirmed payment to refund." },
          { status: 400 }
        );
      }
      if (order.status !== "FAILED") {
        return NextResponse.json(
          {
            success: false,
            message: "Refund approval is only allowed when order delivery status is FAILED.",
          },
          { status: 400 }
        );
      }
      if (order.customerRefundStatus === "REFUNDED") {
        return NextResponse.json(
          { success: false, message: "Customer has already been refunded." },
          { status: 400 }
        );
      }
      if (order.customerRefundStatus !== "REQUESTED" && order.customerRefundStatus !== "FAILED") {
        return NextResponse.json(
          {
            success: false,
            message: "Customer must click Request Refund first before admin can approve it.",
          },
          { status: 400 }
        );
      }

      const res =
        action === "refund_customer"
          ? await refundCustomerViaGateway(
              ref,
              reason
                ? String(reason)
                : order.customerRefundReason || "Admin approved refund for failed delivery"
            )
          : await markCustomerManuallyRefunded(
              ref,
              reason
                ? String(reason)
                : order.customerRefundReason || "Admin approved manual refund for failed delivery"
            );

      return NextResponse.json(
        { success: res.ok, status: res.status, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    if (action === "resolve_support") {
      const res = await resolveOrderSupportReport(
        ref,
        reason ? String(reason) : undefined
      );
      return NextResponse.json(
        { success: res.ok, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    if (action === "check_status") {
      const res = await syncOrderStatusFromProvider(ref);
      return NextResponse.json(
        { success: res.ok, status: res.status, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    if (action === "retry_fulfillment") {
      const order = await getOrderByReference(ref);
      if (!order) {
        return NextResponse.json({ success: false, message: "Order not found" }, { status: 404 });
      }
      if (!order.paidAt) {
        return NextResponse.json(
          { success: false, message: "Order has no confirmed payment." },
          { status: 400 }
        );
      }
      if (order.status === "DELIVERED" || order.status === "CANCELLED") {
        return NextResponse.json(
          { success: false, message: `Order is already ${order.status}.` },
          { status: 400 }
        );
      }
      if (order.status === "DELIVERING" && order.providerReference) {
        return NextResponse.json(
          { success: false, message: "Order is already on DataflowGH — use Check Status instead." },
          { status: 400 }
        );
      }
      const res = await fulfillOrder(ref, true);
      return NextResponse.json(
        {
          success: res.ok || Boolean(res.queued),
          status: res.status,
          message: res.ok
            ? `Order dispatched (${res.status}).`
            : res.queued
            ? "Order queued for retry."
            : res.message || "Retry attempt failed — check order timeline.",
        },
        { status: res.ok || res.queued ? 200 : 400 }
      );
    }

    if (action === "resend_purchase_sms" || action === "resend_delivery_sms") {
      const stage = action === "resend_purchase_sms" ? "purchase" : "delivery";
      const res = await resendOrderSmsByAdmin(ref, stage);
      return NextResponse.json(
        { success: res.ok, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Unsupported order action" },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/admin/orders action]", err);
    return NextResponse.json({ success: false, error: "Admin order action failed" }, { status: 500 });
  }
}
