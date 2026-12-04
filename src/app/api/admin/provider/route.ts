import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  getProviderState,
  getRecentProviderCallLogs,
  getAdminOrders,
  flagStuckOrders,
} from "@/lib/firestore";
import { getProviderRateLimitUsage } from "@/lib/rate-limit-provider";
import { getProvider } from "@/lib/providers";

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

    const provider = getProvider();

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
        beneficiaryEndpointConfigured: Boolean(provider.submitBeneficiary),
        providerRefundConfigured: Boolean(provider.refundOrder),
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

/**
 * POST /api/admin/provider
 * Submit up to 30 Ghana phone numbers to DataHubGH POST /beneficiaries.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const rawInput = body.numbers;
    const rawList = Array.isArray(rawInput)
      ? rawInput.map(String)
      : typeof rawInput === "string"
      ? rawInput.split(/[\s,;]+/).filter(Boolean)
      : [];

    const provider = getProvider();
    if (!provider.submitBeneficiary) {
      return NextResponse.json(
        { success: false, error: "Active provider does not support beneficiary submission." },
        { status: 400 }
      );
    }

    const res = await provider.submitBeneficiary(rawList);
    return NextResponse.json(
      {
        success: res.success,
        message: res.message,
        submittedNumbers: res.submittedNumbers ?? [],
        invalidNumbers: res.invalidNumbers ?? [],
      },
      { status: res.success ? 200 : res.httpStatus || 400 }
    );
  } catch (err) {
    console.error("[api/admin/provider POST]", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit beneficiaries." },
      { status: 500 }
    );
  }
}
