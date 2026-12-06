import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getAdminOrders, flagStuckOrders } from "@/lib/firestore";
import {
  reconcilePreviousOrders,
  resendOrderSmsByAdmin,
  resolveOrderSupportReport,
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
