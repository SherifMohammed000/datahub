import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import {
  findOrderByWebhookIdentifier,
  recordProviderCallLog,
  updateOrderRecord,
  updateProviderState,
  type OrderRecord,
} from "@/lib/firestore";
import { maskPhone, maskSecret } from "@/lib/phone";
import { sendOrderDeliverySms } from "@/lib/notifications/mnotify";

function constantTimeMatch(provided: string, expected: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function getWebhookSecret(): string {
  return (
    process.env.DATAHUB_WEBHOOK_SECRET ||
    process.env.DATAHUBGH_WEBHOOK_SECRET ||
    ""
  ).trim();
}

export function extractWebhookSecret(req: NextRequest, pathSecret?: string): string {
  if (pathSecret && pathSecret.trim()) return pathSecret.trim();
  const querySecret = req.nextUrl.searchParams.get("secret")?.trim();
  if (querySecret) return querySecret;
  const headerSecret = req.headers.get("x-webhook-secret")?.trim();
  if (headerSecret) return headerSecret;
  return "";
}

export async function verifyWebhookRequest(
  req: NextRequest,
  pathSecret?: string
): Promise<{ ok: boolean; reason?: string }> {
  const expected = getWebhookSecret();
  const provided = extractWebhookSecret(req, pathSecret);

  if (!expected) {
    const reason =
      "DATAHUB_WEBHOOK_SECRET is not configured on the server. Set it in Vercel Environment Variables and redeploy.";
    await Promise.all([
      updateProviderState({
        alertMessage: reason,
        alertAt: new Date().toISOString(),
        alertHttpStatus: 401,
      }).catch(() => {}),
      recordProviderCallLog({
        orderReference: null,
        endpoint: "/webhook",
        networkKey: null,
        maskedPhone: null,
        maskedApiKey: "(unset)",
        httpStatus: 401,
        success: false,
        providerStatus: "AUTH_MISSING",
        friendlyMessage: "Webhook rejected: DATAHUB_WEBHOOK_SECRET missing",
        internalError: reason,
        durationMs: 0,
      }),
    ]);
    return { ok: false, reason };
  }

  if (!constantTimeMatch(provided, expected)) {
    const reason = provided
      ? "Webhook rejected: secret mismatch. Verify DataHubGH Webhook URL matches Admin -> Provider Tools."
      : "Webhook rejected: missing secret in URL. Update DataHubGH Webhook URL to /api/webhooks/datahubgh/<secret>.";
    await recordProviderCallLog({
      orderReference: null,
      endpoint: "/webhook",
      networkKey: null,
      maskedPhone: null,
      maskedApiKey: maskSecret(provided),
      httpStatus: 401,
      success: false,
      providerStatus: "AUTH_FAILED",
      friendlyMessage: "Webhook secret rejected",
      internalError: reason,
      durationMs: 0,
    });
    return { ok: false, reason };
  }

  await updateProviderState({
    alertMessage: null,
    alertAt: null,
    alertHttpStatus: null,
  }).catch(() => {});

  return { ok: true };
}

function isTestWebhookPayload(
  req: NextRequest,
  payload: Record<string, unknown>,
  data: Record<string, unknown>,
  event: string,
  providerRef: string | null,
  orderNumber: string | null,
  phoneNumber: string | null
): boolean {
  if (!providerRef && !orderNumber && !phoneNumber) return true;
  if (req.headers.get("x-webhook-test")) return true;
  if (event.toLowerCase().includes("test")) return true;
  if (Boolean(payload.test || payload.isTest || data.test || data.isTest)) return true;
  const refUpper = (providerRef ?? "").toUpperCase();
  if (
    refUpper.includes("TEST") ||
    refUpper.startsWith("SAMPLE") ||
    refUpper === "GN_12345_1705316400000"
  ) {
    return true;
  }
  return false;
}

const DELIVERED_STATUSES = new Set(["SUCCESSFUL", "COMPLETED", "DELIVERED", "SUCCESS"]);
const PROCESSING_STATUSES = new Set(["INITIATED", "PENDING", "PROCESSING", "WAITING"]);

async function processWebhookUpdate(
  order: OrderRecord,
  remoteStatus: string,
  event: string,
  orderNumber: string | null,
  providerRef: string | null
) {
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

  // Already delivered or cancelled — ignore duplicate updates
  if (order.status === "DELIVERED" || order.status === "CANCELLED") {
    return;
  }

  if (DELIVERED_STATUSES.has(remoteStatus)) {
    const updated = await updateOrderRecord(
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
        details: `DataHubGH confirmed delivery (${remoteStatus}, orderNumber=${orderNumber ?? "N/A"}, ref=${providerRef ?? "N/A"})`,
      }
    );

    try {
      await sendOrderDeliverySms(updated ?? order);
    } catch (err) {
      console.error("[datahubgh webhook delivery sms error]", err);
    }
    return;
  }

  // Do not downgrade an already FAILED order to DELIVERING on late processing events
  if (order.status === "FAILED") {
    return;
  }

  if (PROCESSING_STATUSES.has(remoteStatus)) {
    const nextOrderNum = orderNumber ?? order.providerOrderNumber;
    const nextRef = providerRef ?? order.providerReference;
    if (
      order.providerStatus === remoteStatus &&
      order.status === "DELIVERING" &&
      order.providerOrderNumber === nextOrderNum &&
      order.providerReference === nextRef
    ) {
      return;
    }

    await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERING",
        providerStatus: remoteStatus,
        providerOrderNumber: nextOrderNum,
        providerReference: nextRef,
        customerMessage: "Your data bundle is being processed.",
      },
      {
        event: "WEBHOOK_STATUS_UPDATE",
        details: `DataHubGH (${event || "update"}): ${remoteStatus}`,
      }
    );
    return;
  }

  if (remoteStatus === "FAILED" || remoteStatus === "CANCELLED") {
    await updateOrderRecord(
      order.reference,
      {
        status: remoteStatus === "CANCELLED" ? "CANCELLED" : "FAILED",
        providerStatus: remoteStatus,
        providerOrderNumber: orderNumber ?? order.providerOrderNumber,
        providerReference: providerRef ?? order.providerReference,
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

export async function handleDatahubWebhookGet(req: NextRequest, pathSecret?: string) {
  const auth = await verifyWebhookRequest(req, pathSecret);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, endpoint: "datahubgh-webhook" }, { status: 200 });
}

export async function handleDatahubWebhookPost(req: NextRequest, pathSecret?: string) {
  const started = Date.now();
  const auth = await verifyWebhookRequest(req, pathSecret);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload" }, { status: 400 });
  }

  const event = String(payload.event ?? req.headers.get("x-webhook-event") ?? "");
  const data = (
    payload.data && typeof payload.data === "object" ? payload.data : payload
  ) as Record<string, unknown>;

  const rawOrderNum = data.orderNumber ?? data.order_number;
  const orderNumber =
    rawOrderNum !== undefined && rawOrderNum !== null && String(rawOrderNum).trim() !== ""
      ? String(rawOrderNum).trim()
      : null;
  const providerRef = data.reference ? String(data.reference).trim() : null;
  const phoneNumber = data.phoneNumber
    ? String(data.phoneNumber)
    : data.recipient
    ? String(data.recipient)
    : data.phone
    ? String(data.phone)
    : null;
  const bundleSize = data.bundleSize
    ? String(data.bundleSize)
    : data.capacity
    ? String(data.capacity)
    : data.dataAmount
    ? String(data.dataAmount)
    : null;
  const remoteStatus = String(data.status ?? "").trim().toUpperCase();

  if (
    isTestWebhookPayload(
      req,
      payload,
      data,
      event,
      providerRef,
      orderNumber,
      phoneNumber
    )
  ) {
    await recordProviderCallLog({
      orderReference: null,
      endpoint: "/webhook",
      networkKey: data.network ? String(data.network) : null,
      maskedPhone: phoneNumber ? maskPhone(phoneNumber) : null,
      maskedApiKey: "webhook-ok",
      httpStatus: 200,
      success: true,
      providerStatus: "TEST_ACK",
      friendlyMessage: "Webhook test ping acknowledged",
      internalError: null,
      durationMs: Date.now() - started,
    });

    return NextResponse.json(
      { ok: true, status: "test_acknowledged", event: event || "test" },
      { status: 200 }
    );
  }

  try {
    const order = await findOrderByWebhookIdentifier(
      orderNumber,
      providerRef,
      phoneNumber,
      bundleSize
    );

    if (!order) {
      await recordProviderCallLog({
        orderReference: providerRef ?? orderNumber ?? null,
        endpoint: "/webhook",
        networkKey: data.network ? String(data.network) : null,
        maskedPhone: phoneNumber ? maskPhone(phoneNumber) : null,
        maskedApiKey: "webhook-ok",
        httpStatus: 200,
        success: false,
        providerStatus: "IGNORED_UNMATCHED",
        friendlyMessage: "Webhook received but matching local order was not found",
        internalError: `Unmatched webhook: status=${remoteStatus}, orderNumber=${orderNumber ?? "none"}, ref=${providerRef ?? "none"}`,
        durationMs: Date.now() - started,
      });
      return NextResponse.json({ ok: true, status: "ignored" }, { status: 200 });
    }

    await processWebhookUpdate(order, remoteStatus, event, orderNumber, providerRef);

    await recordProviderCallLog({
      orderReference: order.reference,
      endpoint: "/webhook",
      networkKey: order.networkKey,
      maskedPhone: maskPhone(order.recipientPhone),
      maskedApiKey: "webhook-ok",
      httpStatus: 200,
      success: true,
      providerStatus: remoteStatus || "UPDATED",
      friendlyMessage: `Webhook processed (${remoteStatus || "update"})`,
      internalError: null,
      durationMs: Date.now() - started,
    });

    return NextResponse.json({ ok: true, status: "accepted" }, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[datahubgh webhook error]", err);
    await recordProviderCallLog({
      orderReference: providerRef ?? orderNumber ?? null,
      endpoint: "/webhook",
      networkKey: null,
      maskedPhone: phoneNumber ? maskPhone(phoneNumber) : null,
      maskedApiKey: "webhook-ok",
      httpStatus: 500,
      success: false,
      providerStatus: "ERROR",
      friendlyMessage: "Webhook processing error",
      internalError: msg,
      durationMs: Date.now() - started,
    });
    return NextResponse.json({ ok: false, message: "Webhook error" }, { status: 500 });
  }
}
