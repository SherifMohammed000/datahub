import { validateGhanaPhone } from "./phone";
import { generateRef } from "./ref";
import { getGateway } from "./gateways";
import { getProvider } from "./providers";
import {
  getBundleWithNetwork,
  createOrderRecord,
  getOrderByReference,
  getAdminOrders,
  getRecentProviderCallLogs,
  updateOrderRecord,
  claimOrderForDelivery,
  type OrderRecord,
} from "./firestore";
import {
  sendOrderPurchaseSms,
  sendOrderDeliverySms,
} from "./notifications/mnotify";

export interface CreateOrderParams {
  bundleId: string | number;
  customerPhone: string;
  recipientPhone?: string;
  callbackUrl?: string;
  userId?: string;
}

export async function createOrder(params: CreateOrderParams) {
  const { bundleId, customerPhone, recipientPhone = customerPhone, callbackUrl = "", userId } = params;

  const validPayer = validateGhanaPhone(customerPhone);
  if (!validPayer.ok) {
    return { ok: false, error: validPayer.error };
  }

  const validRecipient = validateGhanaPhone(recipientPhone);
  if (!validRecipient.ok) {
    return { ok: false, error: validRecipient.error };
  }

  const found = await getBundleWithNetwork(bundleId);
  if (!found) {
    return { ok: false, error: "The selected data package is currently unavailable." };
  }

  const { bundle, network } = found;
  const gateway = getGateway();
  const provider = getProvider();
  const orderRef = generateRef("ORD");

  // Pre-payment verification for MTN ("YELLO") and MTN XPRESS ("mtn_xpress")
  if (
    (network.networkKey === "YELLO" || network.networkKey === "mtn_xpress") &&
    provider.verifyNumber
  ) {
    const verifyRes = await provider.verifyNumber(
      network.networkKey,
      validRecipient.clean,
      true,
      orderRef
    );

    if (!verifyRes.success || !verifyRes.verified) {
      if (
        verifyRes.errorCategory === "UNVERIFIED_RECIPIENT" &&
        provider.submitBeneficiary
      ) {
        const subRes = await provider.submitBeneficiary(
          [validRecipient.clean],
          orderRef
        );
        if (subRes.success) {
          return {
            ok: false,
            error:
              "This MTN number is not yet approved on our beneficiary list. We have automatically submitted it for approval — please try again shortly. No payment was taken.",
            beneficiarySubmitted: true,
          };
        }
      }

      return {
        ok: false,
        error: verifyRes.friendlyMessage,
        beneficiaryNotConfigured: true,
      };
    }
  }

  const now = new Date().toISOString();
  const order: OrderRecord = {
    id: orderRef,
    reference: orderRef,
    userId: userId || null,
    customerPhone: validPayer.clean,
    recipientPhone: validRecipient.clean,
    networkKey: network.networkKey,
    networkName: network.name,
    networkPrimaryColor: network.primaryColor,
    bundleId: bundle.id,
    bundleCode: bundle.code,
    bundleName: bundle.name,
    capacity: bundle.capacity,
    dataAmountMb: bundle.dataAmountMb,
    bundleValidity: bundle.validity,
    costPrice: bundle.costPrice,
    sellingPrice: bundle.sellingPrice,
    amountGhs: bundle.sellingPrice,
    status: "PENDING_PAYMENT",
    providerStatus: null,
    providerOrderNumber: null,
    providerReference: null,
    paymentGateway: gateway.name,
    gatewayReference: null,
    paidAt: null,
    dataProvider: provider.name,
    dispatchedAt: null,
    fulfilledAt: null,
    deliveryDispatched: false,
    deliveryAttempts: 0,
    customerRefundStatus: "NONE",
    customerRefundReference: null,
    providerRefundStatus: "NONE",
    needsAdminAttention: false,
    isStuck: false,
    flagReason: null,
    customerMessage: "Awaiting Mobile Money payment confirmation.",
    failureReason: null,
    firebaseSynced: true,
    firebaseId: orderRef,
    logs: [
      {
        event: "ORDER_CREATED",
        details: `Order created for ${validRecipient.clean} (${network.name} ${bundle.capacity}GB)${
          userId ? ` - User ${userId}` : " - Guest"
        }`,
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  await createOrderRecord(order);

  const resolvedCallbackUrl = callbackUrl.includes("CALLBACK_REF")
    ? callbackUrl.replace("CALLBACK_REF", encodeURIComponent(order.reference))
    : callbackUrl;

  // Initialize Payment with Gateway
  const initResult = await gateway.initializePayment(
    order.reference,
    order.amountGhs,
    order.customerPhone,
    order.networkKey,
    resolvedCallbackUrl
  );

  if (!initResult.success) {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        failureReason: initResult.instructions,
        customerMessage: "Payment could not be initialized. Please try again.",
      },
      {
        event: "PAYMENT_INIT_FAILED",
        details: initResult.instructions,
      }
    );
    return { ok: false, error: "Payment could not be initialized. Please try again.", reference: order.reference };
  }

  await updateOrderRecord(
    order.reference,
    {
      gatewayReference: initResult.gatewayReference,
    },
    {
      event: "PAYMENT_INITIALIZED",
      details: `Ref: ${initResult.gatewayReference} via ${gateway.name}`,
    }
  );

  if (gateway.name === "mock") {
    await processPaymentSuccess(order.reference, initResult.gatewayReference);
  }

  return {
    ok: true,
    orderReference: order.reference,
    amountGhs: order.amountGhs,
    paymentUrl: initResult.paymentUrl,
    requiresRedirect: initResult.requiresRedirect,
    instructions: initResult.instructions,
    networkName: network.name,
    bundleName: bundle.name,
    recipient: order.recipientPhone,
    userId: order.userId,
  };
}

export async function processPaymentSuccess(orderRef: string, gatewayRef?: string) {
  const order = await getOrderByReference(orderRef);
  if (!order) return;

  // Idempotency: ignore if already beyond PENDING_PAYMENT
  if (order.status !== "PENDING_PAYMENT") {
    return;
  }

  await updateOrderRecord(
    order.reference,
    {
      status: "PAID",
      paidAt: new Date().toISOString(),
      gatewayReference: gatewayRef ?? order.gatewayReference,
      customerMessage: "Payment confirmed. Dispatching your data bundle...",
    },
    {
      event: "PAYMENT_CONFIRMED",
      details: `Paid GH₵ ${order.amountGhs.toFixed(2)} via ${order.paymentGateway}`,
    }
  );

  // Dispatch bundle first so SMS errors or slow responses never delay delivery
  await fulfillOrder(order.reference, false);

  // Best-effort purchase confirmation SMS (never blocks fulfillment)
  try {
    await sendOrderPurchaseSms(order);
  } catch (err) {
    console.error("[mnotify purchase sms error]", err);
  }
}

/**
 * Verify a PENDING_PAYMENT order directly with the payment gateway (e.g., Paystack redirect callback).
 */
export async function verifyAndSyncOrderPayment(orderRef: string): Promise<void> {
  const order = await getOrderByReference(orderRef);
  if (!order || order.status !== "PENDING_PAYMENT") return;
  if (order.paymentGateway === "mock") return;

  const gateway = getGateway(order.paymentGateway);
  const verifyRef = order.gatewayReference || order.reference;
  const verifyRes = await gateway.verifyPayment(verifyRef);

  if (verifyRes.success && verifyRes.status === "PAID") {
    const paidGhs = verifyRes.amountPaidGhs ?? 0;
    if (paidGhs + 0.01 < order.amountGhs) {
      await updateOrderRecord(
        order.reference,
        {
          status: "FAILED",
          needsAdminAttention: true,
          flagReason: `Underpaid Paystack amount: expected GH₵ ${order.amountGhs}, got GH₵ ${paidGhs}`,
          failureReason: "Payment amount mismatch",
          customerMessage: "Payment amount did not match the bundle price. Contact support.",
        },
        {
          event: "PAYMENT_AMOUNT_MISMATCH",
          details: `Expected ${order.amountGhs}, received ${paidGhs}`,
        }
      );
      return;
    }

    await processPaymentSuccess(order.reference, verifyRes.gatewayReference);
    return;
  }

  if (verifyRes.status === "FAILED") {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        failureReason: verifyRes.message,
        customerMessage: "Payment was not completed. You have not been charged.",
      },
      {
        event: "PAYMENT_FAILED",
        details: verifyRes.message,
      }
    );
  }
}

/**
 * Refund customer payment via the payment gateway (independent of provider wallet refund).
 */
export async function refundCustomerViaGateway(
  orderRef: string,
  reason = "Order fulfillment failed"
): Promise<{ ok: boolean; status: string; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, status: "FAILED", message: "Order not found" };

  if (order.customerRefundStatus === "REFUNDED") {
    return { ok: true, status: "REFUNDED", message: "Customer already refunded" };
  }

  if (!order.gatewayReference || !order.paidAt) {
    return { ok: false, status: "FAILED", message: "No confirmed gateway payment to refund" };
  }

  const gateway = getGateway(order.paymentGateway);
  const res = await gateway.refundPayment(order.gatewayReference, order.amountGhs, reason);

  const nextRefundStatus = res.success
    ? res.status === "REFUNDED"
      ? "REFUNDED"
      : "PENDING"
    : "FAILED";

  await updateOrderRecord(
    order.reference,
    {
      customerRefundStatus: nextRefundStatus,
      customerRefundReference: res.refundReference ?? order.customerRefundReference,
      ...(res.success && order.status !== "DELIVERED" && order.status !== "FAILED"
        ? { status: "CANCELLED", isStuck: false, needsAdminAttention: false }
        : {}),
      customerMessage: res.success
        ? "Your payment is being refunded to your wallet."
        : order.customerMessage,
    },
    {
      event: res.success ? "CUSTOMER_REFUND_INITIATED" : "CUSTOMER_REFUND_FAILED",
      details: res.message,
    }
  );

  return { ok: res.success, status: nextRefundStatus, message: res.message };
}

/**
 * Record a manual customer refund (for example, direct MoMo transfer when Paystack MoMo API refund is unsupported).
 */
export async function markCustomerManuallyRefunded(
  orderRef: string,
  note = "Refunded manually by administrator"
): Promise<{ ok: boolean; status: string; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, status: "FAILED", message: "Order not found" };

  if (!order.paidAt) {
    return {
      ok: false,
      status: "FAILED",
      message: "Order has no confirmed payment to mark refunded.",
    };
  }

  if (order.customerRefundStatus === "REFUNDED") {
    return { ok: true, status: "REFUNDED", message: "Customer already marked refunded" };
  }

  await updateOrderRecord(
    order.reference,
    {
      customerRefundStatus: "REFUNDED",
      customerRefundReference: order.customerRefundReference ?? `MANUAL-${order.reference}`,
      ...(order.status !== "DELIVERED" && order.status !== "FAILED"
        ? { status: "CANCELLED", isStuck: false }
        : {}),
      needsAdminAttention: false,
      supportResolvedAt: order.supportReported ? new Date().toISOString() : order.supportResolvedAt,
      customerMessage: "Your payment has been refunded.",
    },
    {
      event: "CUSTOMER_REFUND_MANUAL",
      details: note,
    }
  );

  return { ok: true, status: "REFUNDED", message: "Customer refund marked as completed." };
}

/**
 * Self-refund an eligible PROCESSING/WAITING wallet order via DataHubGH /refund.
 */
export async function refundProviderViaClient(
  orderRef: string
): Promise<{ ok: boolean; notConfigured?: boolean; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, message: "Order not found" };

  if (order.providerRefundStatus === "REFUNDED") {
    return { ok: true, message: "Provider wallet already refunded for this order." };
  }

  const provider = getProvider(order.dataProvider);
  if (!provider.refundOrder) {
    return { ok: false, notConfigured: true, message: "Provider refund not supported." };
  }

  if (!order.providerReference && !order.providerOrderNumber) {
    return {
      ok: false,
      message: "Order has no provider reference or order number (may not have reached DataHubGH).",
    };
  }

  const res = await provider.refundOrder(
    {
      reference: order.providerReference,
      orderNumber: order.providerOrderNumber,
    },
    order.reference
  );

  if (res.notConfigured) {
    return { ok: false, notConfigured: true, message: res.message };
  }

  await updateOrderRecord(
    order.reference,
    {
      providerRefundStatus: res.success ? "REFUNDED" : "FAILED",
      ...(res.success ? { providerStatus: "REFUNDED" } : {}),
    },
    {
      event: res.success ? "PROVIDER_REFUND_SUCCESS" : "PROVIDER_REFUND_FAILED",
      details: res.message,
    }
  );

  return { ok: res.success, message: res.message };
}

const FAILURE_LOG_EVENTS = new Set([
  "PAYMENT_INIT_FAILED",
  "PAYMENT_FAILED",
  "PAYMENT_AMOUNT_MISMATCH",
  "WEBHOOK_AMOUNT_MISMATCH",
  "FULFILLMENT_FAILED",
  "FULFILLMENT_422_UNVERIFIED",
  "FULFILLMENT_AMBIGUOUS_ERROR",
  "WEBHOOK_FAILED",
  "WEBHOOK_CANCELLED",
]);

export function hasSuccessfulProviderPlacement(order: OrderRecord): boolean {
  if (Boolean(order.providerOrderNumber)) return true;
  if (
    Boolean(order.providerReference) &&
    order.providerReference !== order.reference &&
    !String(order.providerReference).startsWith("MOCK-")
  ) {
    return true;
  }
  return (order.logs ?? []).some((l) => {
    if (l.event !== "FULFILLMENT_DISPATCHED") return false;
    const details = l.details || "";
    const hasNum = /OrderNumber:\s*(?!N\/A)[^\s,]+/i.test(details);
    const refMatch = details.match(/Ref:\s*([^\s,()]+)/i);
    const extractedRef = refMatch?.[1];
    const hasRealRef =
      Boolean(extractedRef) &&
      extractedRef !== "N/A" &&
      extractedRef !== order.reference;
    return hasNum || hasRealRef;
  });
}

/**
 * Check previous unresolved/stuck orders so orders that failed without reaching the provider
 * accurately show FAILED, while orders successfully placed on the provider show PENDING
 * (awaiting provider delivery webhook).
 */
export async function reconcilePreviousOrders(ordersInput?: OrderRecord[]): Promise<void> {
  const [orders, recentCalls] = await Promise.all([
    ordersInput ? Promise.resolve(ordersInput) : getAdminOrders(),
    getRecentProviderCallLogs(100).catch(() => []),
  ]);
  const now = Date.now();

  // Map latest /data-purchase call log per order reference
  const latestPurchaseCallByOrder = new Map<string, (typeof recentCalls)[number]>();
  for (const call of recentCalls) {
    if (call.endpoint !== "/data-purchase" || !call.orderReference) continue;
    if (!latestPurchaseCallByOrder.has(call.orderReference)) {
      latestPurchaseCallByOrder.set(call.orderReference, call);
    }
  }

  // 1. Verify at most 4 recent (<2h) Paystack PENDING_PAYMENT orders in parallel to stay fast
  const pendingPaystackToVerify = orders
    .filter((o) => {
      if (o.status !== "PENDING_PAYMENT" || o.paymentGateway !== "paystack") return false;
      const createdMs = Date.parse(o.createdAt);
      const ageMs = Number.isFinite(createdMs) ? now - createdMs : 0;
      return ageMs > 90_000 && ageMs < 2 * 60 * 60_000;
    })
    .slice(0, 4);

  if (pendingPaystackToVerify.length > 0) {
    await Promise.allSettled(
      pendingPaystackToVerify.map((o) => verifyAndSyncOrderPayment(o.reference))
    );
  }

  let dispatchAttempts = 0;

  for (const o of orders) {
    try {
      if (o.status === "DELIVERED" || o.status === "CANCELLED") continue;
      if (o.customerRefundStatus === "REFUNDED" || o.customerRefundStatus === "PENDING") continue;

      const createdMs = Date.parse(o.createdAt);
      const ageMs = Number.isFinite(createdMs) ? now - createdMs : 0;

      // Expire stale unpaid PENDING_PAYMENT orders
      if (o.status === "PENDING_PAYMENT") {
        const refreshed = pendingPaystackToVerify.some((p) => p.reference === o.reference)
          ? await getOrderByReference(o.reference)
          : o;
        if (refreshed && refreshed.status !== "PENDING_PAYMENT") continue;

        const expireAfterMs = o.paymentGateway === "mock" ? 5 * 60_000 : 15 * 60_000;
        if (ageMs > expireAfterMs) {
          await updateOrderRecord(
            o.reference,
            {
              status: "FAILED",
              providerStatus: "FAILED",
              failureReason: o.failureReason || "Payment was not completed before timeout.",
              customerMessage: "Payment was not completed for this order.",
            },
            {
              event: "ORDER_EXPIRED_UNPAID",
              details: "No confirmed payment received and no order was placed with provider.",
            }
          );
        }
        continue;
      }

      const placed = hasSuccessfulProviderPlacement(o);
      const hasFailureLog = (o.logs ?? []).some((l) => FAILURE_LOG_EVENTS.has(l.event));

      // 2. Paid/Queued/Pending orders -> ensure accurately classified
      if (o.status === "DELIVERING" || o.status === "PAID" || o.status === "QUEUED") {
        if (!o.paidAt || (!placed && hasFailureLog)) {
          await updateOrderRecord(
            o.reference,
            {
              status: "FAILED",
              providerStatus: "FAILED",
              failureReason: o.failureReason || "Order placement did not reach provider.",
              customerMessage: "We could not complete order placement with the provider.",
            },
            {
              event: "RECONCILE_MARKED_FAILED",
              details: "Previous order had no successful provider placement and was marked FAILED.",
            }
          );
          continue;
        }

        if (placed) {
          const cleanProviderStatus =
            !o.providerStatus ||
            o.providerStatus === "ERROR" ||
            o.providerStatus === "Order placed successfully"
              ? "PENDING"
              : o.providerStatus;
          if (o.status !== "DELIVERING" || cleanProviderStatus !== o.providerStatus) {
            await updateOrderRecord(o.reference, {
              status: "DELIVERING",
              providerStatus: cleanProviderStatus,
              customerMessage: "Order placed with provider — waiting for bundle delivery.",
            });
          }
          continue;
        }

        const dispatchAgeMs = Date.parse(o.dispatchedAt || o.paidAt || o.createdAt);
        const staleWithoutPlacement =
          Number.isFinite(dispatchAgeMs) && now - dispatchAgeMs > 2 * 60_000;
        const purchaseCall = latestPurchaseCallByOrder.get(o.reference);

        if (purchaseCall && !purchaseCall.success && purchaseCall.httpStatus !== 429) {
          await updateOrderRecord(
            o.reference,
            {
              status: "FAILED",
              providerStatus: "FAILED",
              failureReason:
                o.failureReason || purchaseCall.internalError || "Provider rejected order placement.",
              needsAdminAttention: true,
              flagReason: purchaseCall.internalError || "Order placement failed on DataHubGH.",
              customerMessage: "Order placement failed with the provider.",
            },
            {
              event: "RECONCILE_MARKED_FAILED",
              details: `Provider call log showed HTTP ${purchaseCall.httpStatus}: ${purchaseCall.internalError || "Error"}`,
            }
          );
        } else if (
          (!purchaseCall || purchaseCall.httpStatus === 429) &&
          Number.isFinite(dispatchAgeMs) &&
          now - dispatchAgeMs > 45_000 &&
          dispatchAttempts < 5
        ) {
          // Paid order never sent to DataHubGH (or previously queued on 429) -> dispatch now
          dispatchAttempts++;
          await fulfillOrder(o.reference, true).catch(() => {});
        } else if (staleWithoutPlacement) {
          await updateOrderRecord(
            o.reference,
            {
              status: "FAILED",
              providerStatus: "FAILED",
              failureReason:
                o.failureReason || "Order dispatch did not receive a provider confirmation.",
              customerMessage: "Order placement failed before reaching provider.",
            },
            {
              event: "RECONCILE_MARKED_FAILED",
              details: "Order stayed in dispatch > 2m with no provider reference or orderNumber.",
            }
          );
        }
        continue;
      }

      // 3. Previously FAILED orders that actually had a valid provider placement and no provider failure
      if (
        o.status === "FAILED" &&
        placed &&
        o.providerStatus !== "FAILED" &&
        o.providerStatus !== "CANCELLED" &&
        o.providerRefundStatus !== "REFUNDED"
      ) {
        await updateOrderRecord(
          o.reference,
          {
            status: "DELIVERING",
            providerStatus:
              !o.providerStatus || o.providerStatus === "ERROR" ? "PENDING" : o.providerStatus,
            customerMessage: "Order placed with provider — waiting for bundle delivery.",
          },
          {
            event: "RECONCILE_RESTORED_PENDING",
            details:
              "Previous order has valid provider reference/orderNumber; restored to PENDING while awaiting provider delivery.",
          }
        );
      }
    } catch (err) {
      console.error("[reconcilePreviousOrders item error]", o.reference, err);
    }
  }
}

/**
 * Record a customer support issue report when bundle has not been received after waiting.
 */
export async function reportOrderSupportIssue(
  orderRef: string,
  note?: string
): Promise<{ ok: boolean; status: number; message: string; supportReportedAt?: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) {
    return { ok: false, status: 404, message: "Order not found." };
  }

  if (order.status === "PENDING_PAYMENT" && !order.paidAt) {
    return {
      ok: false,
      status: 400,
      message: "Payment for this order has not been confirmed yet.",
    };
  }

  const cleanNote = (note ?? "").trim().slice(0, 400);
  const now = new Date().toISOString();
  const reportText =
    cleanNote || "Customer reported bundle has not been received after waiting.";

  await updateOrderRecord(
    order.reference,
    {
      supportReported: true,
      supportReportedAt: now,
      supportMessage: reportText,
      supportResolvedAt: null,
      needsAdminAttention: true,
      flagReason: `Support report: ${reportText}`,
    },
    {
      event: "CUSTOMER_SUPPORT_REPORTED",
      details: reportText,
    }
  );

  return {
    ok: true,
    status: 200,
    supportReportedAt: now,
    message: "Your report has been sent to support and flagged for our team.",
  };
}

/**
 * Mark a customer support report as resolved on the Admin side.
 */
export async function resolveOrderSupportReport(
  orderRef: string,
  note = "Support report reviewed and resolved by administrator"
): Promise<{ ok: boolean; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, message: "Order not found." };

  const now = new Date().toISOString();
  await updateOrderRecord(
    order.reference,
    {
      supportResolvedAt: now,
      needsAdminAttention: false,
      flagReason: null,
    },
    {
      event: "ADMIN_SUPPORT_RESOLVED",
      details: note,
    }
  );

  return { ok: true, message: "Customer support report marked as resolved." };
}

/**
 * Manually send or resend purchase/delivery SMS for an order from Admin Inspector.
 */
export async function resendOrderSmsByAdmin(
  orderRef: string,
  stage: "purchase" | "delivery"
): Promise<{ ok: boolean; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, message: "Order not found" };

  const res =
    stage === "purchase"
      ? await sendOrderPurchaseSms(order, true)
      : await sendOrderDeliverySms(order, true);

  return {
    ok: res.ok,
    message: res.ok
      ? `${stage === "purchase" ? "Purchase" : "Delivery"} SMS sent successfully.`
      : res.message,
  };
}

/**
 * Idempotent delivery dispatch to the active data provider.
 */
export async function fulfillOrder(orderRef: string, allowRetryFromFailed = false) {
  const { claimed, order } = await claimOrderForDelivery(orderRef, allowRetryFromFailed);
  if (!claimed || !order) {
    return { ok: false, skipped: true, message: "Order already dispatched or in final state." };
  }

  const provider = getProvider(order.dataProvider);
  const result = await provider.fulfillBundle(
    order.recipientPhone,
    order.networkKey,
    order.bundleCode,
    order.dataAmountMb,
    order.reference,
    order.capacity
  );

  // 1. Immediate synchronous completion (e.g. mock provider)
  if (result.success && result.status === "COMPLETED") {
    await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERED",
        providerStatus: "SUCCESSFUL",
        providerOrderNumber: result.orderNumber ?? order.providerOrderNumber,
        providerReference: result.reference ?? order.providerReference,
        fulfilledAt: new Date().toISOString(),
        needsAdminAttention: false,
        isStuck: false,
        flagReason: null,
        customerMessage: "Your data bundle has been delivered!",
      },
      {
        event: "FULFILLMENT_SUCCESS",
        details: `Provider ${order.dataProvider} delivered (Ref: ${result.reference})`,
      }
    );
    try {
      await sendOrderDeliverySms(order);
    } catch (err) {
      console.error("[mnotify delivery sms error]", err);
    }
    return { ok: true, status: "DELIVERED" };
  }

  // 2. Async in-progress (DataHubGH returned INITIATED / PENDING / PROCESSING)
  if (result.success) {
    await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERING",
        providerStatus: result.message || "PROCESSING",
        providerOrderNumber: result.orderNumber ?? order.providerOrderNumber,
        providerReference: result.reference ?? order.providerReference,
        customerMessage: "Order placed with provider — waiting for bundle delivery.",
      },
      {
        event: "FULFILLMENT_DISPATCHED",
        details: `OrderNumber: ${result.orderNumber ?? "N/A"}, Ref: ${result.reference ?? "N/A"} (${result.message})`,
      }
    );
    return { ok: true, status: "DELIVERING" };
  }

  // 3. Rate limited (429 / local rate limit) -> mark QUEUED, release deliveryDispatched lock
  if (result.errorCategory === "RATE_LIMIT") {
    await updateOrderRecord(
      order.reference,
      {
        status: "QUEUED",
        deliveryDispatched: false,
        customerMessage:
          result.friendlyMessage ||
          "High traffic right now — your paid order is queued and will be delivered shortly.",
      },
      {
        event: "ORDER_QUEUED_RATE_LIMIT",
        details: result.message,
      }
    );
    return { ok: false, queued: true, status: "QUEUED" };
  }

  // 4. Post-payment 422 -> refund customer through payment gateway & flag order
  if (result.errorCategory === "UNVERIFIED_RECIPIENT") {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        providerStatus: "FAILED",
        failureReason: result.message,
        needsAdminAttention: true,
        flagReason: "Post-payment 422: MTN recipient not on beneficiary list. Customer refund triggered.",
        customerMessage:
          "This MTN number is not eligible on our beneficiary list. A refund has been initiated to your payment wallet.",
      },
      {
        event: "FULFILLMENT_422_UNVERIFIED",
        details: result.message,
      }
    );
    await refundCustomerViaGateway(order.reference, "MTN recipient 422 unverified");
    return { ok: false, status: "FAILED" };
  }

  // 5. HTTP 500 / Timeout -> ambiguous state, flag admin to verify before retry so nothing delivers twice
  if (result.errorCategory === "SERVER_ERROR" || result.errorCategory === "TIMEOUT") {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        failureReason: result.message,
        needsAdminAttention: true,
        flagReason:
          "Ambiguous 500/Timeout — check DataHubGH dashboard to confirm whether purchase went through before retrying.",
        customerMessage:
          "We are verifying your delivery status with the provider. Please check back shortly.",
      },
      {
        event: "FULFILLMENT_AMBIGUOUS_ERROR",
        details: result.message,
      }
    );
    return { ok: false, status: "FAILED" };
  }

  // 6. Auth (401/403) / Bad Request (400) / Other failures -> Flag admin, never auto-retry
  await updateOrderRecord(
    order.reference,
    {
      status: "FAILED",
      providerStatus: "FAILED",
      failureReason: result.message,
      needsAdminAttention: true,
      flagReason:
        result.errorCategory === "AUTH"
          ? `Provider Auth Error (401/403) — ${result.message}`
          : result.message,
      customerMessage:
        result.friendlyMessage ||
        "We could not complete delivery right now. Our team has been notified.",
    },
    {
      event: "FULFILLMENT_FAILED",
      details: result.message,
    }
  );
  return { ok: false, status: "FAILED" };
}
