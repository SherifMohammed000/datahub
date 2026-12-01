import { validateGhanaPhone } from "./phone";
import { generateRef } from "./ref";
import { getGateway } from "./gateways";
import { getProvider } from "./providers";
import {
  getBundleWithNetwork,
  createOrderRecord,
  getOrderByReference,
  updateOrderRecord,
  type OrderRecord,
} from "./firestore";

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
  const now = new Date().toISOString();

  const order: OrderRecord = {
    id: orderRef,
    reference: orderRef,
    userId: userId || null,
    customerPhone: validPayer.clean,
    recipientPhone: validRecipient.clean,
    networkCode: network.code,
    networkName: network.name,
    networkPrimaryColor: network.primaryColor,
    bundleId: bundle.id,
    bundleCode: bundle.code,
    bundleName: bundle.name,
    dataAmountMb: bundle.dataAmountMb,
    bundleValidity: bundle.validity,
    amountGhs: bundle.priceGhs,
    status: "PENDING",
    paymentGateway: gateway.name,
    gatewayReference: null,
    paidAt: null,
    dataProvider: provider.name,
    providerReference: null,
    fulfilledAt: null,
    failureReason: null,
    firebaseSynced: true,
    firebaseId: orderRef,
    logs: [
      {
        event: "ORDER_CREATED",
        details: `Order created for ${validRecipient.clean} (${network.name} ${bundle.name})${
          userId ? ` - Linked to User Account ${userId}` : " - Direct Purchase"
        }`,
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  await createOrderRecord(order);

  // Initialize Payment with Gateway
  const initResult = await gateway.initializePayment(
    order.reference,
    order.amountGhs,
    order.customerPhone,
    order.networkCode,
    callbackUrl
  );

  if (!initResult.success) {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        failureReason: initResult.instructions,
      },
      {
        event: "PAYMENT_INIT_FAILED",
        details: initResult.instructions,
      }
    );
    return { ok: false, error: initResult.instructions, reference: order.reference };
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

  // In Mock gateway mode, automatically verify & trigger fulfillment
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
  if (!order || order.status === "COMPLETED" || order.status === "PROCESSING") {
    return;
  }

  await updateOrderRecord(
    order.reference,
    {
      status: "PAID",
      paidAt: new Date().toISOString(),
      gatewayReference: gatewayRef ?? order.gatewayReference,
    },
    {
      event: "PAYMENT_CONFIRMED",
      details: `Paid GH₵ ${order.amountGhs.toFixed(2)} via ${order.paymentGateway}`,
    }
  );

  await fulfillOrder(order.reference);
}

export async function fulfillOrder(orderRef: string) {
  const order = await getOrderByReference(orderRef);
  if (!order) return;

  await updateOrderRecord(order.reference, { status: "PROCESSING" });

  const provider = getProvider(order.dataProvider);
  const result = await provider.fulfillBundle(
    order.recipientPhone,
    order.networkCode,
    order.bundleCode,
    order.dataAmountMb,
    order.reference
  );

  if (result.success && result.status === "COMPLETED") {
    await updateOrderRecord(
      order.reference,
      {
        status: "COMPLETED",
        fulfilledAt: new Date().toISOString(),
        providerReference: result.reference ?? null,
      },
      {
        event: "FULFILLMENT_SUCCESS",
        details: `Provider: ${result.message} (Ref: ${result.reference})`,
      }
    );
  } else if (result.success) {
    await updateOrderRecord(
      order.reference,
      {
        status: "PROCESSING",
        providerReference: result.reference ?? null,
      },
      {
        event: "FULFILLMENT_DISPATCHED",
        details: `Dispatched to ${order.dataProvider}: ${result.message} (Ref: ${result.reference})`,
      }
    );
  } else {
    await updateOrderRecord(
      order.reference,
      {
        status: "FAILED",
        failureReason: result.message,
        providerReference: result.reference ?? null,
      },
      {
        event: "FULFILLMENT_FAILED",
        details: `Provider error: ${result.message}`,
      }
    );
  }
}
