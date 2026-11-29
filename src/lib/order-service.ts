import { prisma } from "./db";
import { validateGhanaPhone } from "./phone";
import { generateRef } from "./ref";
import { getGateway } from "./gateways";
import { getProvider } from "./providers";

export interface CreateOrderParams {
  bundleId: number;
  customerPhone: string;
  recipientPhone?: string;
  callbackUrl?: string;
}

export async function createOrder(params: CreateOrderParams) {
  const { bundleId, customerPhone, recipientPhone = customerPhone, callbackUrl = "" } = params;

  // Validate phones
  const validPayer = validateGhanaPhone(customerPhone);
  if (!validPayer.ok) {
    return { ok: false, error: validPayer.error };
  }

  const validRecipient = validateGhanaPhone(recipientPhone);
  if (!validRecipient.ok) {
    return { ok: false, error: validRecipient.error };
  }

  // Look up bundle
  const bundle = await prisma.bundle.findUnique({
    where: { id: bundleId },
    include: { network: true },
  });

  if (!bundle || !bundle.isActive || !bundle.network.isActive) {
    return { ok: false, error: "The selected data package is currently unavailable." };
  }

  const gateway = getGateway();
  const provider = getProvider();
  const orderRef = generateRef("ORD");

  // Create Order in DB
  const order = await prisma.order.create({
    data: {
      reference: orderRef,
      customerPhone: validPayer.clean,
      recipientPhone: validRecipient.clean,
      networkId: bundle.networkId,
      bundleId: bundle.id,
      amountGhs: bundle.priceGhs,
      status: "PENDING",
      paymentGateway: gateway.name,
      dataProvider: provider.name,
      logs: {
        create: {
          event: "ORDER_CREATED",
          details: `Order created for ${validRecipient.clean} (${bundle.network.name} ${bundle.name})`,
        },
      },
    },
    include: { network: true, bundle: true },
  });

  // Initialize Payment with Gateway
  const initResult = await gateway.initializePayment(
    order.reference,
    Number(order.amountGhs),
    order.customerPhone,
    order.network.code,
    callbackUrl
  );

  if (!initResult.success) {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "FAILED",
        failureReason: initResult.instructions,
        logs: {
          create: {
            event: "PAYMENT_INIT_FAILED",
            details: initResult.instructions,
          },
        },
      },
    });
    return { ok: false, error: initResult.instructions, reference: order.reference };
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      gatewayReference: initResult.gatewayReference,
      logs: {
        create: {
          event: "PAYMENT_INITIALIZED",
          details: `Ref: ${initResult.gatewayReference} via ${gateway.name}`,
        },
      },
    },
  });

  // In Mock gateway mode, automatically verify & trigger fulfillment
  if (gateway.name === "mock") {
    await processPaymentSuccess(order.reference, initResult.gatewayReference);
  }

  return {
    ok: true,
    orderReference: order.reference,
    amountGhs: Number(order.amountGhs),
    paymentUrl: initResult.paymentUrl,
    requiresRedirect: initResult.requiresRedirect,
    instructions: initResult.instructions,
    networkName: order.network.name,
    bundleName: order.bundle.name,
    recipient: order.recipientPhone,
  };
}

export async function processPaymentSuccess(orderRef: string, gatewayRef?: string) {
  const order = await prisma.order.findUnique({
    where: { reference: orderRef },
    include: { network: true, bundle: true },
  });

  if (!order || order.status === "COMPLETED" || order.status === "PROCESSING") {
    return;
  }

  // Update order to PAID
  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: "PAID",
      paidAt: new Date(),
      gatewayReference: gatewayRef ?? order.gatewayReference,
      logs: {
        create: {
          event: "PAYMENT_CONFIRMED",
          details: `Paid GH₵ ${Number(order.amountGhs).toFixed(2)} via ${order.paymentGateway}`,
        },
      },
    },
  });

  // Fulfill data bundle
  await fulfillOrder(order.id);
}

export async function fulfillOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { network: true, bundle: true },
  });

  if (!order) return;

  await prisma.order.update({
    where: { id: order.id },
    data: { status: "PROCESSING" },
  });

  const provider = getProvider(order.dataProvider);
  const result = await provider.fulfillBundle(
    order.recipientPhone,
    order.network.code,
    order.bundle.code,
    order.bundle.dataAmountMb,
    order.reference
  );

  if (result.success) {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "COMPLETED",
        fulfilledAt: new Date(),
        providerReference: result.reference,
        logs: {
          create: {
            event: "FULFILLMENT_SUCCESS",
            details: `Provider: ${result.message} (Ref: ${result.reference})`,
          },
        },
      },
    });
  } else {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "FAILED",
        failureReason: result.message,
        providerReference: result.reference,
        logs: {
          create: {
            event: "FULFILLMENT_FAILED",
            details: `Provider error: ${result.message}`,
          },
        },
      },
    });
  }
}
