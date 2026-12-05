import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getAdminOrders, flagStuckOrders } from "@/lib/firestore";
import {
  fulfillOrder,
  markCustomerManuallyRefunded,
  markOrderDeliveredByAdmin,
  refundCustomerViaGateway,
  refundProviderViaClient,
  resendOrderSmsByAdmin,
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
        dataProvider: o.dataProvider,
        customerRefundStatus: o.customerRefundStatus,
        customerRefundReference: o.customerRefundReference,
        providerRefundStatus: o.providerRefundStatus,
        needsAdminAttention: o.needsAdminAttention,
        isStuck: o.isStuck,
        flagReason: o.flagReason,
        failureReason: o.failureReason,
        purchaseSmsSentAt: o.purchaseSmsSentAt ?? null,
        deliverySmsSentAt: o.deliverySmsSentAt ?? null,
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
 * - "retry": Retry delivery for FAILED / QUEUED order (idempotency locked)
 * - "mark_delivered": Mark paid order DELIVERED & send delivery SMS if not yet sent
 * - "resend_purchase_sms" / "resend_delivery_sms": Send or resend customer SMS via mNotify
 * - "refund_customer": Refund customer through payment gateway
 * - "mark_customer_refunded": Mark manual customer refund completed
 * - "refund_provider": Provider wallet self-refund via DataHubGH /refund
 */
export async function POST(req: NextRequest) {
  const authenticated = await isAdmin();
  if (!authenticated) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId, action = "retry", reason } = await req.json();
    if (!orderId) {
      return NextResponse.json({ success: false, error: "orderId is required" }, { status: 400 });
    }

    const ref = String(orderId);

    if (action === "mark_delivered") {
      const res = await markOrderDeliveredByAdmin(ref, reason ? String(reason) : undefined);
      return NextResponse.json(
        { success: res.ok, status: res.status, message: res.message },
        { status: res.ok ? 200 : 400 }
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

    if (action === "refund_customer") {
      const res = await refundCustomerViaGateway(ref, reason ? String(reason) : undefined);
      return NextResponse.json(
        { success: res.ok, status: res.status, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    if (action === "mark_customer_refunded") {
      const res = await markCustomerManuallyRefunded(
        ref,
        reason ? String(reason) : undefined
      );
      return NextResponse.json(
        { success: res.ok, status: res.status, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    if (action === "refund_provider") {
      const res = await refundProviderViaClient(ref);
      return NextResponse.json(
        { success: res.ok, notConfigured: res.notConfigured, message: res.message },
        { status: res.ok ? 200 : 400 }
      );
    }

    // Default: Retry delivery
    const res = await fulfillOrder(ref, true);
    return NextResponse.json({
      success: !res.skipped,
      status: res.status,
      message: res.skipped ? res.message : "Fulfillment retry dispatched",
    });
  } catch (err) {
    console.error("[api/admin/orders action]", err);
    return NextResponse.json({ success: false, error: "Admin order action failed" }, { status: 500 });
  }
}
