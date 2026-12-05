import { validateGhanaPhone } from "./phone";
import { generateRef } from "./ref";
import { getGateway } from "./gateways";
import { getProvider } from "./providers";
import {
  getBundleWithNetwork,
  createOrderRecord,
  getOrderByReference,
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

  // Best-effort purchase confirmation SMS (never blocks fulfillment)
  try {
    await sendOrderPurchaseSms(order);
  } catch (err) {
    console.error("[mnotify purchase sms error]", err);
  }

  await fulfillOrder(order.reference, false);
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
      needsAdminAttention: false,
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

/**
 * Manually mark a paid order as DELIVERED when confirmed delivered on DataHubGH
 * (e.g. missed/unconfigured webhook) and trigger delivery SMS if not yet sent.
 */
export async function markOrderDeliveredByAdmin(
  orderRef: string,
  note = "Confirmed delivered and marked by administrator"
): Promise<{ ok: boolean; status: string; message: string }> {
  const order = await getOrderByReference(orderRef);
  if (!order) return { ok: false, status: "FAILED", message: "Order not found" };

  if (!order.paidAt) {
    return {
      ok: false,
      status: order.status,
      message: "Order has no confirmed payment yet and cannot be marked delivered.",
    };
  }

  let targetOrder = order;
  if (order.status !== "DELIVERED") {
    const updated = await updateOrderRecord(
      order.reference,
      {
        status: "DELIVERED",
        providerStatus: "SUCCESSFUL",
        fulfilledAt: order.fulfilledAt ?? new Date().toISOString(),
        isStuck: false,
        needsAdminAttention: false,
        flagReason: null,
        customerMessage: "Your data bundle has been delivered!",
      },
      {
        event: "ADMIN_MARK_DELIVERED",
        details: note,
      }
    );
    if (updated) targetOrder = updated;
  }

  const smsRes = await sendOrderDeliverySms(targetOrder, false);
  const smsSuffix = smsRes.skipped
    ? smsRes.ok
      ? " (delivery SMS was already sent)"
      : ` (delivery SMS skipped: ${smsRes.message})`
    : smsRes.ok
    ? " and delivery SMS sent"
    : ` (delivery SMS failed: ${smsRes.message})`;

  return {
    ok: true,
    status: "DELIVERED",
    message: `Order marked DELIVERED${smsSuffix}.`,
  };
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
        customerMessage: "Your data bundle is being processed and will arrive shortly.",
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
          ? "Provider Auth Error (401/403) — check API key; never auto-retry."
          : result.errorCategory === "BAD_REQUEST"
          ? "Provider 400 Bad Request — fix request parameters; never retry unchanged."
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
