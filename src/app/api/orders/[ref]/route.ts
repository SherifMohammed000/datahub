import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { priceLabel, volumeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { ref: string } }
) {
  const { ref } = params;

  try {
    const order = await prisma.order.findUnique({
      where: { reference: ref },
      include: {
        network: true,
        bundle: true,
        logs: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        reference: order.reference,
        customerPhone: order.customerPhone,
        recipientPhone: order.recipientPhone,
        status: order.status,
        amountGhs: Number(order.amountGhs),
        amountFormatted: priceLabel(Number(order.amountGhs)),
        paymentGateway: order.paymentGateway,
        gatewayReference: order.gatewayReference,
        dataProvider: order.dataProvider,
        providerReference: order.providerReference,
        failureReason: order.failureReason,
        paidAt: order.paidAt?.toISOString() ?? null,
        fulfilledAt: order.fulfilledAt?.toISOString() ?? null,
        createdAt: order.createdAt.toISOString(),
        network: {
          code: order.network.code,
          name: order.network.name,
          primaryColor: order.network.primaryColor,
        },
        bundle: {
          name: order.bundle.name,
          volumeLabel: volumeLabel(order.bundle.dataAmountMb),
          validity: order.bundle.validity,
        },
        logs: order.logs.map((log) => ({
          event: log.event,
          details: log.details,
          createdAt: log.createdAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch order status" },
      { status: 500 }
    );
  }
}
