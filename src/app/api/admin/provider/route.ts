import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  getProviderState,
  getRecentProviderCallLogs,
  getAdminOrders,
  flagStuckOrders,
} from "@/lib/firestore";
import { getProviderRateLimitUsage } from "@/lib/rate-limit-provider";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    await flagStuckOrders(30);

    const [providerState, rateLimitUsage, callLogs, allOrders] = await Promise.all([
      getProviderState(),
      getProviderRateLimitUsage(),
      getRecentProviderCallLogs(50),
      getAdminOrders(),
    ]);

    const lowBalanceThreshold = Number(process.env.DATAHUB_LOW_BALANCE_GHS ?? 50);
    const isLowBalance =
      providerState.walletBalanceGhs !== null &&
      providerState.walletBalanceGhs <= lowBalanceThreshold;

    const attentionOrders = allOrders.filter(
      (o) =>
        o.status === "FAILED" ||
        o.status === "CANCELLED" ||
        o.status === "QUEUED" ||
        o.isStuck ||
        o.needsAdminAttention
    );

    return NextResponse.json({
      success: true,
      providerState: {
        ...providerState,
        lowBalanceThresholdGhs: lowBalanceThreshold,
        isLowBalance,
      },
      rateLimitUsage,
      callLogs,
      attentionOrders,
      capabilities: {
        beneficiaryEndpointConfigured: false,
        providerRefundConfigured: false,
      },
    });
  } catch (err) {
    console.error("[api/admin/provider]", err);
    return NextResponse.json(
      { success: false, error: "Failed to load provider tools data" },
      { status: 500 }
    );
  }
}
