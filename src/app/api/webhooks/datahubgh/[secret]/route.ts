import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import {
  findOrderByWebhookIdentifier,
  updateOrderRecord,
  type OrderRecord,
} from "@/lib/firestore";
import { sendOrderDeliverySms } from "@/lib/notifications/mnotify";

export const dynamic = "force-dynamic";

function verifyWebhookSecret(provided: string): boolean {
  const expected = (process.env.DATAHUB_WEBHOOK_SECRET ?? "").trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isTestWebhookPayload(
  req: NextRequest,
  payload: Record<string, unknown>,
  data: Record<string, unknown>,
  event: string,
  providerRef: string | null,
  orderNumber: string | null
): boolean {
  if (!providerRef && !orderNumber) return true;
  if (req.headers.get("x-webhook-test")) return true;
  if (event.toLowerCase().includes("test")) return true;
  if (Boolean(payload.test || payload.isTest || data.test || data.isTest)) return true;
  const refUpper = (providerRef ?? "").toUpperCase();
  if (refUpper.includes("TEST") || refUpper.startsWith("GN_12345") || refUpper.startsWith("SAMPLE")) {
    return true;
  }
  return false;
}

async function processWebhookUpdate(
  order: OrderRecord,
  remoteStatus: string,
  event: string,
  orderNumber: string | null,
  providerRef: string | null
) {
  const isFinalOrderState =
    order.status === "DELIVERED" || order.status === "FAILED" || order.status === "CANCELLED";

  // Provider REFUNDED means money went back to our provider wallet, NOT to the customer.
  // Track providerRefundStatus separately without overwriting customerRefundStatus.
  if (remoteStatus === "REFUNDED") {
    if (order.providerRefundStatus === "REFUNDED") return;
    await updateOrderRecord(
      order.reference,
      {
        providerStatus: "REFUNDED",
        providerRefundStatus: "REFUNDED",
        needsAdminAttention: order.customerRefundStatus !== "REFUNDED",
        flagReason:
          order.customerRefundStatus !== "REFUNDED"
            ? "Provider refunded our wallet; customer refund may still be pending."
            : order.flagReason,
      },
      {
        event: "WEBHOOK_PROVIDER_REFUNDED",
        details: `DataHubGH refunded provider wallet (orderNumber=${orderNumber ?? "N/A"}). Customer refund status remains ${order.customerRefundStatus}.`,
      }
    );
    return;
  }

  // Ignore repeated or out-of-order updates if order is already in a final state
  if (isFinalOrderState) {
    return;
  }

  if (["INITIATED", "PENDING", "PROCESSING"].includes(remoteStatus)) {
    if (order.providerStatus === remoteStatus && order.status === "DELIVERING") return;
    await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERING",
        providerStatus: remoteStatus,
        customerMessage: "Your data bundle is being processed.",
      },
      {
        event: "WEBHOOK_STATUS_UPDATE",
        details: `DataHubGH (${event || "update"}): ${remoteStatus}`,
      }
    );
    return;
  }

  if (remoteStatus === "SUCCESSFUL") {
    await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERED",
        providerStatus: "SUCCESSFUL",
        providerOrderNumber: orderNumber ?? order.providerOrderNumber,
        providerReference: providerRef ?? order.providerReference,
        fulfilledAt: order.fulfilledAt ?? new Date().toISOString(),
        isStuck: false,
        needsAdminAttention: false,
        flagReason: null,
        customerMessage: "Your data bundle has been delivered!",
      },
      {
        event: "WEBHOOK_DELIVERED",
        details: `DataHubGH confirmed delivery (orderNumber=${orderNumber ?? "N/A"}, ref=${providerRef ?? "N/A"})`,
      }
    );

    try {
      await sendOrderDeliverySms(order);
    } catch (err) {
      console.error("[datahubgh webhook delivery sms error]", err);
    }
    return;
  }

  if (remoteStatus === "FAILED" || remoteStatus === "CANCELLED") {
    await updateOrderRecord(
      order.reference,
      {
        status: remoteStatus === "CANCELLED" ? "CANCELLED" : "FAILED",
        providerStatus: remoteStatus,
        needsAdminAttention: true,
        isStuck: false,
        flagReason: `Provider reported ${remoteStatus}; manual review required (Retry or Refund).`,
        failureReason: `DataHubGH status: ${remoteStatus}`,
        customerMessage:
          "We could not complete your bundle delivery. Our team has been notified to assist or refund you.",
      },
      {
        event: `WEBHOOK_${remoteStatus}`,
        details: `DataHubGH reported ${remoteStatus} (orderNumber=${orderNumber ?? "N/A"})`,
      }
    );
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { secret: string } }
) {
  if (!verifyWebhookSecret(params.secret)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, endpoint: "datahubgh-webhook" }, { status: 200 });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { secret: string } }
) {
  if (!verifyWebhookSecret(params.secret)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload" }, { status: 400 });
  }

  const event = String(payload.event ?? req.headers.get("x-webhook-event") ?? "");
  const data = (
    payload.data && typeof payload.data === "object" ? payload.data : {}
  ) as Record<string, unknown>;

  const orderNumber =
    data.orderNumber !== undefined && data.orderNumber !== null
      ? String(data.orderNumber)
      : null;
  const providerRef = data.reference ? String(data.reference) : null;
  const remoteStatus = String(data.status ?? "").toUpperCase();

  if (isTestWebhookPayload(req, payload, data, event, providerRef, orderNumber)) {
    return NextResponse.json(
      { ok: true, status: "test_acknowledged", event: event || "test" },
      { status: 200 }
    );
  }

  try {
    // Look up order by data.orderNumber (fallback to reference)
    const order = await findOrderByWebhookIdentifier(orderNumber, providerRef);

    // Ignore unknown orders with 200
    if (!order) {
      return NextResponse.json({ ok: true, status: "ignored" }, { status: 200 });
    }

    // Complete DB update & delivery SMS before returning so Vercel serverless does not freeze background work
    await processWebhookUpdate(order, remoteStatus, event, orderNumber, providerRef).catch((err) => {
      console.error("[datahubgh webhook async update error]", err);
    });

    return NextResponse.json({ ok: true, status: "accepted" }, { status: 200 });
  } catch (err) {
    console.error("[datahubgh webhook error]", err);
    return NextResponse.json({ ok: false, message: "Webhook error" }, { status: 500 });
  }
}
