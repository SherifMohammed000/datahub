import { NextRequest, NextResponse } from "next/server";
import { findOrderByProviderOrRef, updateOrderRecord } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, endpoint: "datahubgh-webhook" }, { status: 200 });
}

function isTestWebhookPayload(
  req: NextRequest,
  payload: Record<string, unknown>,
  data: Record<string, unknown>,
  event: string,
  providerRef: string | null
): boolean {
  if (!providerRef) return true;
  if (req.headers.get("x-webhook-test")) return true;
  if (event.toLowerCase().includes("test")) return true;
  if (Boolean(payload.test || payload.isTest || data.test || data.isTest)) return true;

  const refUpper = providerRef.toUpperCase();
  if (
    refUpper.includes("TEST") ||
    refUpper.startsWith("GN_12345") ||
    refUpper.startsWith("SAMPLE")
  ) {
    return true;
  }

  return false;
}

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload || typeof payload !== "object") {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload" }, { status: 400 });
    }

    const event = String(payload.event ?? req.headers.get("x-webhook-event") ?? "");
    const data = (
      payload.data && typeof payload.data === "object" ? payload.data : {}
    ) as Record<string, unknown>;
    const providerRef = data.reference ? String(data.reference) : null;
    const remoteStatus = String(data.status ?? "").toUpperCase();

    if (isTestWebhookPayload(req, payload, data, event, providerRef)) {
      return NextResponse.json(
        { ok: true, status: "test_acknowledged", event: event || "test" },
        { status: 200 }
      );
    }

    const order = await findOrderByProviderOrRef(providerRef!);

    if (!order) {
      return NextResponse.json(
        { ok: true, status: "ignored", message: "Order reference not found" },
        { status: 200 }
      );
    }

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
      fulfilledAt = new Date().toISOString();
      logEvent = "WEBHOOK_FULFILLMENT_SUCCESS";
      logDetails = `DataHubGH confirmed delivery for ref ${providerRef}`;
    } else if (["FAILED", "CANCELLED", "REFUNDED"].includes(remoteStatus)) {
      nextStatus = "FAILED";
      failureReason = `DataHubGH order ${remoteStatus.toLowerCase()}`;
      logEvent = "WEBHOOK_FULFILLMENT_FAILED";
      logDetails = `DataHubGH reported ${remoteStatus} for ref ${providerRef}`;
    }

    const updated = await updateOrderRecord(
      order.reference,
      {
        status: nextStatus,
        fulfilledAt,
        failureReason,
      },
      {
        event: logEvent,
        details: logDetails,
      }
    );

    return NextResponse.json(
      {
        ok: true,
        status: "processed",
        orderReference: updated?.reference ?? order.reference,
        orderStatus: updated?.status ?? nextStatus,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[datahubgh webhook error]", err);
    return NextResponse.json(
      {
        ok: false,
        message: "Webhook processing error",
        hint: "Verify Firebase Firestore service account credentials in Vercel Environment Variables.",
      },
      { status: 500 }
    );
  }
}
