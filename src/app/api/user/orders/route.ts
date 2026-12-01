import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/user-auth";
import { getOrdersByUserId, type OrderStatus } from "@/lib/firestore";
import { priceLabel, volumeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

function toCustomerStatus(status: OrderStatus): "Processing" | "Delivered" | "Failed" {
  if (status === "DELIVERED") return "Delivered";
  if (status === "FAILED" || status === "CANCELLED") return "Failed";
  return "Processing";
}

export async function GET() {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orders = await getOrdersByUserId(session.id);

    return NextResponse.json({
      success: true,
      orders: orders.map((o) => ({
        id: o.id,
        reference: o.reference,
        recipientPhone: o.recipientPhone,
        customerPhone: o.customerPhone,
        network: o.networkName,
        networkCode: o.networkKey,
        bundle: o.bundleName,
        volumeLabel: volumeLabel(o.dataAmountMb),
        amountGhs: o.amountGhs,
        amountFormatted: priceLabel(o.amountGhs),
        status: toCustomerStatus(o.status),
        customerRefundStatus: o.customerRefundStatus,
        firebaseSynced: o.firebaseSynced,
        firebaseId: o.firebaseId,
        createdAt: o.createdAt,
      })),
    });
  } catch (err) {
    console.error("[api/user/orders]", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch purchase history" },
      { status: 500 }
    );
  }
}
