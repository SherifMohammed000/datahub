import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/user-auth";
import { prisma } from "@/lib/db";
import { priceLabel, volumeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orders = await prisma.order.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        network: true,
        bundle: true,
      },
    });

    return NextResponse.json({
      success: true,
      orders: orders.map((o) => ({
        id: o.id,
        reference: o.reference,
        recipientPhone: o.recipientPhone,
        customerPhone: o.customerPhone,
        network: o.network.name,
        networkCode: o.network.code,
        bundle: o.bundle.name,
        volumeLabel: volumeLabel(o.bundle.dataAmountMb),
        amountGhs: Number(o.amountGhs),
        amountFormatted: priceLabel(Number(o.amountGhs)),
        status: o.status,
        paymentGateway: o.paymentGateway,
        dataProvider: o.dataProvider,
        firebaseSynced: o.firebaseSynced,
        firebaseId: o.firebaseId,
        createdAt: o.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch purchase history" },
      { status: 500 }
    );
  }
}
