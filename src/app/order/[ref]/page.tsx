"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface OrderData {
  reference: string;
  customerPhone: string;
  recipientPhone: string;
  status: string;
  amountFormatted: string;
  paymentGateway: string;
  gatewayReference?: string;
  dataProvider: string;
  providerReference?: string;
  failureReason?: string;
  createdAt: string;
  network: { name: string; primaryColor: string };
  bundle: { name: string; volumeLabel: string; validity: string };
  logs: { event: string; details: string; createdAt: string }[];
}

export default function OrderStatusPage() {
  const params = useParams();
  const ref = params?.ref as string;

  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
      if (order?.status !== "COMPLETED" && order?.status !== "FAILED") {
        fetchStatus();
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [fetchStatus, order?.status]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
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
          href="/"
          className="inline-block px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-md"
        >
          Return Home
        </Link>
      </div>
    );
  }

  const isCompleted = order.status === "COMPLETED";
  const isFailed = order.status === "FAILED";
  const isPaidOrBeyond = ["PAID", "PROCESSING", "COMPLETED"].includes(order.status);
  const isProcessingOrBeyond = ["PROCESSING", "COMPLETED"].includes(order.status);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Status Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 text-center space-y-3">
        <div
          className={`w-16 h-16 sm:w-20 sm:h-20 mx-auto rounded-full flex items-center justify-center text-2xl sm:text-3xl shadow-inner ${
            isCompleted
              ? "bg-emerald-100 text-emerald-600"
              : isFailed
              ? "bg-red-100 text-red-600"
              : "bg-blue-100 text-blue-600 animate-pulse"
          }`}
        >
          {isCompleted ? "✓" : isFailed ? "✕" : "⏳"}
        </div>

        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Order Reference
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-mono tracking-tight">
            {order.reference}
          </h1>
        </div>

        <div>
          <span
            className={`inline-block text-xs font-black uppercase px-3.5 py-1 rounded-full tracking-wider ${
              isCompleted
                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                : isFailed
                ? "bg-red-100 text-red-800 border border-red-300"
                : isPaidOrBeyond
                ? "bg-indigo-100 text-indigo-800 border border-indigo-300"
                : "bg-amber-100 text-amber-800 border border-amber-300"
            }`}
          >
            {order.status}
          </span>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          {isCompleted ? (
            <>
              Data bundle has been successfully credited to{" "}
              <strong>{order.recipientPhone}</strong> on {order.network.name}!
            </>
          ) : isFailed ? (
            order.failureReason || "Payment or fulfillment could not be completed."
          ) : isPaidOrBeyond ? (
            "Payment received. Delivering data bundle to recipient..."
          ) : (
            `Please check your handset for the Mobile Money prompt to approve ${order.amountFormatted}.`
          )}
        </p>
      </div>

      {/* 2-Column Responsive Layout on Tablets and Desktop */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Step Progress Stepper */}
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-5">
            Delivery Stepper
          </h2>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {/* Step 1 */}
            <div className="relative flex items-start gap-3">
              <div className="absolute -left-6 mt-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold">
                ✓
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Order Initiated</p>
                <p className="text-[11px] text-slate-500">{order.reference} registered</p>
              </div>
            </div>

            {/* Step 2 */}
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
                    : "Awaiting USSD PIN approval on phone"}
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="relative flex items-start gap-3">
              <div
                className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isProcessingOrBeyond ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {isCompleted ? "✓" : "3"}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {order.network.name} Telco Delivery
                </p>
                <p className="text-[11px] text-slate-500">
                  {isCompleted
                    ? `Telco credit applied (Ref: ${order.providerReference || "Active"})`
                    : isProcessingOrBeyond
                    ? `Sending topup command to ${order.network.name}`
                    : "Queued for dispatch"}
                </p>
              </div>
            </div>

            {/* Step 4 */}
            <div className="relative flex items-start gap-3">
              <div
                className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isCompleted ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {isCompleted ? "✓" : "4"}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Bundle Active</p>
                <p className="text-[11px] text-slate-500">
                  Recipient can check balance via telco shortcode
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Transaction Summary Card & Actions */}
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
              <span className="text-slate-500">Total Amount:</span>
              <span className="font-black text-blue-700 text-sm">{order.amountFormatted}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Gateway / Provider:</span>
              <span className="font-semibold text-slate-700">
                {order.paymentGateway.toUpperCase()} / {order.dataProvider.toUpperCase()}
              </span>
            </div>
          </div>

          <Link
            href="/"
            className="block w-full py-3.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm text-center rounded-2xl shadow-lg shadow-blue-500/25 transition-all"
          >
            Buy Another Bundle
          </Link>
        </div>
      </div>
    </div>
  );
}
