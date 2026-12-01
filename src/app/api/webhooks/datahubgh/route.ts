import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { syncOrderToFirebase } from "@/lib/firebase";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, endpoint: "datahubgh-webhook" }, { status: 200 });
}

export async function POST(req: NextRequest) {
  try {
    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload" }, { status: 400 });
    }

    const event = String(payload.event ?? req.headers.get("x-webhook-event") ?? "");
    const data = payload.data ?? {};
    const providerRef = data.reference ? String(data.reference) : null;
    const remoteStatus = String(data.status ?? "").toUpperCase();

    // Handle DataHubGH dashboard "Test Webhook" ping gracefully with HTTP 200
    if (!providerRef || event === "webhook.test") {
      return NextResponse.json({ ok: true, status: "test_acknowledged" }, { status: 200 });
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ providerReference: providerRef }, { reference: providerRef }],
      },
      include: { network: true, bundle: true },
    });

    if (!order) {
      // Return 200 so unknown/test references do not trigger endless retries
      return NextResponse.json(
        { ok: true, status: "ignored", message: "Order reference not found" },
        { status: 200 }
      );
    }

    // Idempotency check
    if (order.status === "COMPLETED" || order.status === "FAILED") {
      return NextResponse.json(
        { ok: true, status: "already_finalized", orderStatus: order.status },
        { status: 200 }
      );
    }

    let nextStatus = order.status;
    let fulfilledAt = order.fulfilledAt;
    let failureReason = order.failureReason;
    let logEvent = "WEBHOOK_STATUS_UPDATE";
    let logDetails = `DataHubGH webhook (${event || "update"}): ${remoteStatus}`;

    if (remoteStatus === "SUCCESSFUL" || remoteStatus === "COMPLETED") {
      nextStatus = "COMPLETED";
      fulfilledAt = new Date();
      logEvent = "WEBHOOK_FULFILLMENT_SUCCESS";
      logDetails = `DataHubGH confirmed delivery for ref ${providerRef}`;
    } else if (["FAILED", "CANCELLED", "REFUNDED"].includes(remoteStatus)) {
      nextStatus = "FAILED";
      failureReason = `DataHubGH order ${remoteStatus.toLowerCase()}`;
      logEvent = "WEBHOOK_FULFILLMENT_FAILED";
      logDetails = `DataHubGH reported ${remoteStatus} for ref ${providerRef}`;
    }

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: nextStatus,
        fulfilledAt,
        failureReason,
        logs: {
          create: {
            event: logEvent,
            details: logDetails,
          },
        },
      },
      include: { network: true, bundle: true },
    });

    // Sync updated state to Firebase
    syncOrderToFirebase({
      reference: updated.reference,
      userId: updated.userId,
      customerPhone: updated.customerPhone,
      recipientPhone: updated.recipientPhone,
      networkCode: updated.network.code,
      networkName: updated.network.name,
      bundleCode: updated.bundle.code,
      bundleName: updated.bundle.name,
      amountGhs: Number(updated.amountGhs),
      status: updated.status,
      paymentGateway: updated.paymentGateway,
      gatewayReference: updated.gatewayReference,
      dataProvider: updated.dataProvider,
      providerReference: updated.providerReference,
      paidAt: updated.paidAt?.toISOString() ?? null,
      fulfilledAt: updated.fulfilledAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
    })
      .then(async (fb) => {
        if (fb.synced) {
          await prisma.order
            .update({
              where: { id: updated.id },
              data: { firebaseSynced: true, firebaseId: updated.reference },
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    return NextResponse.json(
      { ok: true, status: "processed", orderReference: updated.reference, orderStatus: updated.status },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: "Webhook processing error" },
      { status: 500 }
    );
  }
}
