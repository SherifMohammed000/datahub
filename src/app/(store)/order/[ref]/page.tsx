"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatGhanaDateTime } from "@/lib/format";
import { buildWhatsAppSupportUrl, normalizeSupportPhone } from "@/lib/support";
import { WhatsAppIcon } from "@/components/WhatsAppSupportWidget";

interface OrderData {
  reference: string;
  customerPhone: string;
  recipientPhone: string;
  status: "Pending" | "Delivered" | "Failed";
  internalStage: string;
  customerMessage: string;
  customerRefundStatus: string;
  customerRefundRequestedAt?: string | null;
  supportReported?: boolean;
  supportReportedAt?: string | null;
  supportMessage?: string | null;
  supportResolvedAt?: string | null;
  paidAt?: string | null;
  amountFormatted: string;
  paymentGateway: string;
  createdAt: string;
  network: { name: string; primaryColor: string };
  bundle: { name: string; capacity: string; volumeLabel: string; validity: string };
}

export default function OrderStatusPage() {
  const params = useParams();
  const ref = params?.ref as string;

  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isSignedIn, setIsSignedIn] = useState(false);

  const [showSupportForm, setShowSupportForm] = useState(false);
  const [supportNote, setSupportNote] = useState("");
  const [submittingSupport, setSubmittingSupport] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState("");
  const [requestingRefund, setRequestingRefund] = useState(false);
  const [refundFeedback, setRefundFeedback] = useState("");

  const supportContact = normalizeSupportPhone();

  useEffect(() => {
    fetch("/api/user/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated) setIsSignedIn(true);
      })
      .catch(() => {});
  }, []);

  const fetchStatus = useCallback(async () => {
    if (!ref) return;
    try {
      const res = await fetch(`/api/orders/${ref}`);
      const data = await res.json();
      if (data.success && data.order) {
        setOrder(data.order);
      } else {
        setError(data.error || "Order not found");
      }
    } catch {
      setError("Unable to connect to order service.");
    } finally {
      setLoading(false);
    }
  }, [ref]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(() => {
      if (order?.status === "Pending") {
        fetchStatus();
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchStatus, order?.status]);

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setSubmittingSupport(true);
    setSupportFeedback("");
    try {
      const res = await fetch(`/api/orders/${order.reference}/support`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: supportNote }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSupportFeedback(data.message || "Support notified.");
        setShowSupportForm(false);
        setSupportNote("");
        await fetchStatus();
      } else {
        setSupportFeedback(data.error || "Could not send support report.");
      }
    } catch {
      setSupportFeedback("Network error submitting support report.");
    } finally {
      setSubmittingSupport(false);
    }
  };

  const handleRequestRefund = async () => {
    if (!order) return;
    setRequestingRefund(true);
    setRefundFeedback("");
    try {
      const res = await fetch(`/api/orders/${order.reference}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      setRefundFeedback(
        data.message || data.error || (res.ok ? "Refund request submitted." : "Could not request refund.")
      );
      await fetchStatus();
    } catch {
      setRefundFeedback("Network error submitting refund request.");
    } finally {
      setRequestingRefund(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="inline-block w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 font-medium mt-3">Loading order details...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-md mx-auto py-12 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-full bg-red-100 text-red-600 flex items-center justify-center text-2xl font-bold">
          ✕
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">Order Not Found</h2>
        <p className="text-xs text-slate-500">{error || "Could not find reference."}</p>
        <Link
          href={isSignedIn ? "/dashboard" : "/"}
          className="min-h-[44px] inline-flex items-center px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-md"
        >
          {isSignedIn ? "Return to Dashboard" : "Return Home"}
        </Link>
      </div>
    );
  }

  const isDelivered = order.status === "Delivered";
  const isFailed = order.status === "Failed";
  const isPaidOrBeyond = order.internalStage !== "PENDING_PAYMENT" || Boolean(order.paidAt);
  const isPendingOrDone = ["QUEUED", "DELIVERING", "DELIVERED"].includes(order.internalStage);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 text-center space-y-3">
        <div
          className={`w-16 h-16 sm:w-20 sm:h-20 mx-auto rounded-full flex items-center justify-center text-2xl sm:text-3xl shadow-inner ${
            isDelivered
              ? "bg-emerald-100 text-emerald-600"
              : isFailed
              ? "bg-red-100 text-red-600"
              : "bg-amber-100 text-amber-600 animate-pulse"
          }`}
        >
          {isDelivered ? "✓" : isFailed ? "✕" : "⏳"}
        </div>

        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Order Reference
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-mono tracking-tight">
            {order.reference}
          </h1>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <span
            className={`inline-block text-xs font-black uppercase px-3.5 py-1 rounded-full tracking-wider ${
              isDelivered
                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                : isFailed
                ? "bg-red-100 text-red-800 border border-red-300"
                : "bg-amber-100 text-amber-800 border border-amber-300"
            }`}
          >
            {order.status}
          </span>

          {order.supportReported && (
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
              {order.supportResolvedAt ? "Support Resolved ✓" : "Support Notified ✓"}
            </span>
          )}

          {order.customerRefundStatus === "REQUESTED" && (
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
              Refund Requested (Awaiting Approval)
            </span>
          )}
          {order.customerRefundStatus === "PENDING" && (
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
              Refund Approved (Processing)
            </span>
          )}
          {order.customerRefundStatus === "REFUNDED" && (
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
              Refunded ✓
            </span>
          )}
        </div>

        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          {order.customerMessage}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-5">
            Delivery Progress
          </h2>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            <div className="relative flex items-start gap-3">
              <div className="absolute -left-6 mt-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">
                ✓
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Order Created</p>
                <p className="text-[11px] text-slate-500">{order.reference}</p>
              </div>
            </div>

            <div className="relative flex items-start gap-3">
              <div
                className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isPaidOrBeyond ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {isPaidOrBeyond ? "✓" : "2"}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Mobile Money Payment</p>
                <p className="text-[11px] text-slate-500">
                  {isPaidOrBeyond
                    ? `Payment of ${order.amountFormatted} confirmed`
                    : "Awaiting Mobile Money approval"}
                </p>
              </div>
            </div>

            <div className="relative flex items-start gap-3">
              <div
                className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isPendingOrDone ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {isDelivered ? "✓" : "3"}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {order.network.name} Delivery
                </p>
                <p className="text-[11px] text-slate-500">
                  {isDelivered
                    ? "Data bundle credited to recipient"
                    : isFailed
                    ? "Order placement did not complete"
                    : "Pending — waiting for provider to issue data"}
                </p>
              </div>
            </div>

            <div className="relative flex items-start gap-3">
              <div
                className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isDelivered ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {isDelivered ? "✓" : "4"}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Bundle Active</p>
                <p className="text-[11px] text-slate-500">Ready for use on {order.recipientPhone}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-3 text-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Transaction Details
            </h2>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Network:</span>
              <span className="font-bold text-slate-900">{order.network.name}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Package:</span>
              <span className="font-bold text-slate-900">
                {order.bundle.name} ({order.bundle.validity})
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Recipient Phone:</span>
              <span className="font-bold font-mono text-slate-900">{order.recipientPhone}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Payment Wallet:</span>
              <span className="font-bold font-mono text-slate-900">{order.customerPhone}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Order Time (GMT):</span>
              <span className="font-bold text-slate-900">{formatGhanaDateTime(order.createdAt)}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Total Amount:</span>
              <span className="font-black text-blue-700 text-sm">{order.amountFormatted}</span>
            </div>
          </div>

          {/* Customer Support Report Section for Paid Non-Delivered Orders */}
          {Boolean(order.paidAt) && !isDelivered && (
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-3">
              <div className="space-y-1">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Customer Support
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {order.supportReported
                    ? `You reported this order on ${
                        order.supportReportedAt
                          ? formatGhanaDateTime(order.supportReportedAt)
                          : "record"
                      }. Our team can see your report on this order.`
                    : "Waited a long time and still haven't received your bundle? Report it directly to our support team."}
                </p>
              </div>

              {supportFeedback && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                  {supportFeedback}
                </div>
              )}

              {refundFeedback && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                  {refundFeedback}
                </div>
              )}

              {order.internalStage === "FAILED" && (
                <div className="space-y-2">
                  {order.customerRefundStatus === "REQUESTED" ? (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                      Refund request submitted{order.customerRefundRequestedAt ? ` (${formatGhanaDateTime(order.customerRefundRequestedAt)})` : ""} — waiting for admin approval.
                    </div>
                  ) : order.customerRefundStatus === "PENDING" ? (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold">
                      Your refund has been approved and is currently being processed.
                    </div>
                  ) : order.customerRefundStatus === "REFUNDED" ? (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                      Your payment has been refunded.
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestRefund}
                      disabled={requestingRefund}
                      className="min-h-[44px] w-full px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-extrabold transition-colors disabled:opacity-50"
                    >
                      {requestingRefund
                        ? "Submitting Refund Request..."
                        : order.customerRefundStatus === "FAILED"
                        ? "Retry Refund Request"
                        : "Request Refund"}
                    </button>
                  )}
                </div>
              )}

              {order.supportReported && order.supportMessage && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  <span className="font-bold block">Reported Issue:</span>
                  <span>{order.supportMessage}</span>
                </div>
              )}

              {!showSupportForm ? (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppSupportUrl({
                      orderRef: order.reference,
                      networkName: order.network.name,
                      bundleName: order.bundle.name,
                      recipientPhone: order.recipientPhone,
                      status: order.status,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition-colors"
                  >
                    <WhatsAppIcon className="w-4 h-4 shrink-0" />
                    <span>WhatsApp Support</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowSupportForm(true)}
                    className="min-h-[44px] flex-1 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors"
                  >
                    {order.supportReported
                      ? "Update Support Report"
                      : "Report Bundle Not Received"}
                  </button>
                  <a
                    href={supportContact.telHref}
                    className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold"
                  >
                    Call {supportContact.display}
                  </a>
                </div>
              ) : (
                <form onSubmit={handleSubmitSupport} className="space-y-2.5">
                  <textarea
                    value={supportNote}
                    onChange={(e) => setSupportNote(e.target.value)}
                    rows={3}
                    placeholder="Optional details (e.g. Waited 45 mins, still not credited)..."
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={submittingSupport}
                      className="min-h-[44px] flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      {submittingSupport ? "Sending..." : "Send Report to Support"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSupportForm(false)}
                      className="min-h-[44px] px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {(!Boolean(order.paidAt) || isDelivered) && (
            <div className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-extrabold text-slate-800 block">Need help with this order?</span>
                <span className="text-[11px] text-slate-500">
                  Contact us directly on WhatsApp or phone: <strong className="font-mono text-slate-700">{supportContact.display}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildWhatsAppSupportUrl({
                    orderRef: order.reference,
                    networkName: order.network.name,
                    bundleName: order.bundle.name,
                    recipientPhone: order.recipientPhone,
                    status: order.status,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-colors"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={supportContact.telHref}
                  className="min-h-[40px] inline-flex items-center px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold transition-colors"
                >
                  Call {supportContact.display}
                </a>
              </div>
            </div>
          )}

          <Link
            href={isSignedIn ? "/buy" : "/"}
            className="min-h-[48px] flex items-center justify-center w-full py-3.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm text-center rounded-2xl shadow-lg shadow-blue-500/25 transition-all"
          >
            Buy Another Bundle
          </Link>

          {isSignedIn && (
            <Link
              href="/dashboard"
              className="min-h-[44px] flex items-center justify-center w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs text-center rounded-2xl transition-colors"
            >
              ← Back to My Dashboard
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
