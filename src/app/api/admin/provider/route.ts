import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  getProviderState,
  getRecentProviderCallLogs,
  getAdminOrders,
  flagStuckOrders,
  saveSmsSettings,
  syncCatalogWithDataflowProducts,
  updateProviderState,
} from "@/lib/firestore";
import { getProviderRateLimitUsage } from "@/lib/rate-limit-provider";
import { getProvider } from "@/lib/providers";
import {
  checkMnotifySenderStatus,
  getMnotifyStatusSummary,
  sendMnotifySms,
} from "@/lib/notifications/mnotify";
import { reconcilePreviousOrders } from "@/lib/order-service";
import { maskSecret } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const provider = getProvider();

    await reconcilePreviousOrders();
    await flagStuckOrders(30);

    // Refresh live wallet balance directly from DataflowGH GET /balance when available
    if (provider.fetchBalance) {
      await provider.fetchBalance().catch(() => {});
    }

    const [providerState, rateLimitUsage, callLogs, allOrders, products] = await Promise.all([
      getProviderState(),
      getProviderRateLimitUsage(),
      getRecentProviderCallLogs(50),
      getAdminOrders(),
      provider.fetchProducts ? provider.fetchProducts().catch(() => []) : Promise.resolve([]),
    ]);

    const lowBalanceThreshold = Number(process.env.DATAFLOW_LOW_BALANCE_GHS ?? 50);
    const isLowBalance =
      providerState.walletBalanceGhs !== null &&
      providerState.walletBalanceGhs <= lowBalanceThreshold;

    const attentionOrders = allOrders.filter(
      (o) =>
        o.status === "FAILED" ||
        o.status === "CANCELLED" ||
        o.status === "QUEUED" ||
        o.customerRefundStatus === "REQUESTED" ||
        o.isStuck ||
        o.needsAdminAttention ||
        (Boolean(o.supportReported) && !o.supportResolvedAt)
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
        balanceEndpointConfigured: Boolean(provider.fetchBalance),
        statusPollingConfigured: Boolean(provider.checkStatus),
        productsSyncConfigured: Boolean(provider.fetchProducts),
      },
      providerConfig: {
        providerName: provider.name,
        baseUrl: (process.env.DATAFLOWGH_BASE_URL || "https://www.dataflowgh.app/api/v1").trim(),
        maskedApiKey: maskSecret(process.env.DATAFLOWGH_API_KEY ?? ""),
      },
      providerProducts: products,
      mnotifyStatus: await getMnotifyStatusSummary(),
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
 * - action === "refresh_balance": Fetch live DataflowGH wallet balance
 * - action === "sync_products": Sync Firestore catalog wholesale costs & availability with DataflowGH /products
 * - action === "toggle_sms" / "save_sender_id" / "check_sender_status" / "test_sms": mNotify SMS controls
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();

    if (body.action === "refresh_balance") {
      const provider = getProvider();
      if (!provider.fetchBalance) {
        return NextResponse.json(
          { success: false, error: "Active provider does not support wallet balance lookup." },
          { status: 400 }
        );
      }
      const res = await provider.fetchBalance();
      return NextResponse.json(
        {
          success: res.success,
          balanceGhs: res.balanceGhs,
          message: res.success && res.balanceGhs !== null
            ? `Live DataflowGH balance synced: GH₵ ${res.balanceGhs.toFixed(2)}`
            : res.message,
        },
        { status: res.success ? 200 : res.httpStatus || 400 }
      );
    }

    if (body.action === "sync_products") {
      const provider = getProvider();
      if (!provider.fetchProducts) {
        return NextResponse.json(
          { success: false, error: "Active provider does not expose a products catalog." },
          { status: 400 }
        );
      }
      const products = await provider.fetchProducts();
      const summary = await syncCatalogWithDataflowProducts(products);
      return NextResponse.json({
        success: true,
        ...summary,
        totalProviderProducts: products.length,
        message: `Synced with DataflowGH: ${summary.updated} updated, ${summary.created} new (inactive until priced), ${summary.deactivated} unavailable deactivated.`,
      });
    }

    if (body.action === "toggle_sms") {
      const enabled = Boolean(body.enabled);
      await saveSmsSettings({ enabled });
      if (enabled) {
        const current = await getProviderState();
        if (current.alertMessage?.includes("mNotify SMS auto-paused")) {
          await updateProviderState({
            alertMessage: null,
            alertAt: null,
            alertHttpStatus: null,
          }).catch(() => {});
        }
      }
      return NextResponse.json({
        success: true,
        enabled,
        message: enabled
          ? "SMS notifications resumed."
          : "SMS notifications paused (no automatic SMS will be sent).",
      });
    }

    if (body.action === "save_sender_id") {
      const rawSender = String(body.senderId ?? "").trim().slice(0, 11);
      await saveSmsSettings({ senderId: rawSender || null });
      const statusCheck = await checkMnotifySenderStatus(rawSender || undefined);
      const summary = await getMnotifyStatusSummary();

      return NextResponse.json({
        success: true,
        sender: summary.sender,
        senderApproved: statusCheck.ok,
        message: rawSender
          ? `Saved Sender ID "${summary.sender}". ${statusCheck.message}`
          : `Cleared custom override; reverted to "${summary.sender}". ${statusCheck.message}`,
      });
    }

    if (body.action === "check_sender_status") {
      const candidate = body.senderId ? String(body.senderId).trim().slice(0, 11) : undefined;
      const check = await checkMnotifySenderStatus(candidate);
      return NextResponse.json({
        success: check.ok,
        sender: check.sender,
        senderStatus: check.senderStatus,
        message: check.message,
      });
    }

    if (body.action === "test_sms") {
      const phone = String(body.phone ?? "").trim();
      const senderOverride = body.senderId ? String(body.senderId).trim().slice(0, 11) : undefined;
      const summary = await getMnotifyStatusSummary();
      const activePrefix = senderOverride || summary.sender;
      const message =
        String(body.message ?? "").trim() ||
        `${activePrefix}: Order test message. Thank you for your patronage.`;

      const res = await sendMnotifySms({
        recipients: [phone],
        message,
        stageLabel: "TEST",
        senderOverride,
      });

      return NextResponse.json(
        {
          success: res.ok,
          message: res.ok
            ? `Test SMS accepted by mNotify${
                res.creditLeft !== undefined ? ` (credit left: ${res.creditLeft})` : ""
              }.`
            : res.message,
          creditLeft: res.creditLeft,
          campaignId: res.campaignId,
        },
        { status: res.ok ? 200 : res.httpStatus && res.httpStatus >= 400 ? res.httpStatus : 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Unsupported provider action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/admin/provider POST]", err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Provider tools request failed." },
      { status: 500 }
    );
  }
}
