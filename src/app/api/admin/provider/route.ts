import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  getProviderState,
  getRecentProviderCallLogs,
  getAdminOrders,
  flagStuckOrders,
  saveSmsSettings,
  updateProviderState,
} from "@/lib/firestore";
import { getProviderRateLimitUsage } from "@/lib/rate-limit-provider";
import { getProvider } from "@/lib/providers";
import {
  checkMnotifySenderStatus,
  getMnotifyStatusSummary,
  sendMnotifySms,
} from "@/lib/notifications/mnotify";
import { getWebhookSecret } from "@/lib/datahub-webhook";
import { reconcilePreviousOrders } from "@/lib/order-service";
import { maskSecret } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    await reconcilePreviousOrders();
    await flagStuckOrders(30);

    const [providerState, rateLimitUsage, callLogs, allOrders] = await Promise.all([
      getProviderState(),
      getProviderRateLimitUsage(),
      getRecentProviderCallLogs(50),
      getAdminOrders(),
    ]);

    const webhookSecret = getWebhookSecret();
    let cleanedProviderState = providerState;
    const stateFixes: Record<string, unknown> = {};

    if (
      webhookSecret &&
      providerState.alertMessage &&
      providerState.alertMessage.toUpperCase().includes("WEBHOOK_SECRET")
    ) {
      cleanedProviderState = {
        ...cleanedProviderState,
        alertMessage: null,
        alertAt: null,
        alertHttpStatus: null,
      };
      stateFixes.alertMessage = null;
      stateFixes.alertAt = null;
      stateFixes.alertHttpStatus = null;
    }

    // Clear false 0.00 balance saved via the reverted manual Sync input
    if (
      cleanedProviderState.walletBalanceGhs === 0 &&
      !cleanedProviderState.balanceKnownFromProvider
    ) {
      cleanedProviderState = {
        ...cleanedProviderState,
        walletBalanceGhs: null,
        lastBalanceUpdateAt: null,
      };
      stateFixes.walletBalanceGhs = null;
      stateFixes.lastBalanceUpdateAt = null;
    }

    if (Object.keys(stateFixes).length > 0) {
      await updateProviderState(stateFixes).catch(() => {});
    }

    const lowBalanceThreshold = Number(process.env.DATAHUB_LOW_BALANCE_GHS ?? 50);
    const isLowBalance =
      cleanedProviderState.walletBalanceGhs !== null &&
      cleanedProviderState.walletBalanceGhs <= lowBalanceThreshold;

    const attentionOrders = allOrders.filter(
      (o) =>
        o.status === "FAILED" ||
        o.status === "CANCELLED" ||
        o.status === "QUEUED" ||
        o.isStuck ||
        o.needsAdminAttention ||
        (Boolean(o.supportReported) && !o.supportResolvedAt)
    );

    const provider = getProvider();
    const proto = req.headers.get("x-forwarded-proto") ?? "https";
    const host = req.headers.get("host") ?? "your-domain.com";
    const origin = `${proto}://${host}`;
    const baseWebhookUrl = `${origin}/api/webhooks/datahubgh`;
    const webhookUrl = webhookSecret
      ? `${baseWebhookUrl}/${webhookSecret}`
      : `${baseWebhookUrl}/<SET_DATAHUB_WEBHOOK_SECRET>`;

    return NextResponse.json({
      success: true,
      providerState: {
        ...cleanedProviderState,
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
      datahubConfig: {
        providerName: provider.name,
        baseUrl: (process.env.DATAHUBGH_BASE_URL || "https://app.datahubgh.com/api/external").trim(),
        maskedApiKey: maskSecret(process.env.DATAHUBGH_API_KEY ?? ""),
      },
      webhookConfig: {
        configured: Boolean(webhookSecret),
        webhookUrl,
        baseWebhookUrl,
      },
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
 * - action === "test_sms": Send a live test SMS via mNotify Ghana v2
 * - default: Submit up to 30 Ghana phone numbers to DataHubGH POST /beneficiaries
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();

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
      { success: false, error: "Provider tools request failed." },
      { status: 500 }
    );
  }
}
