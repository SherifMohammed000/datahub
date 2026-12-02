"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

interface OrderData {
  reference: string;
  customerPhone: string;
  recipientPhone: string;
  status: "Processing" | "Delivered" | "Failed";
  internalStage: string;
  customerMessage: string;
  customerRefundStatus: string;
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
      if (order?.status === "Processing") {
        fetchStatus();
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchStatus, order?.status]);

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
  const isPaidOrBeyond = order.internalStage !== "PENDING_PAYMENT";
  const isDeliveringOrDone = ["QUEUED", "DELIVERING", "DELIVERED"].includes(order.internalStage);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 text-center space-y-3">
        <div
          className={`w-16 h-16 sm:w-20 sm:h-20 mx-auto rounded-full flex items-center justify-center text-2xl sm:text-3xl shadow-inner ${
            isDelivered
              ? "bg-emerald-100 text-emerald-600"
              : isFailed
              ? "bg-red-100 text-red-600"
              : "bg-blue-100 text-blue-600 animate-pulse"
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
                : "bg-indigo-100 text-indigo-800 border border-indigo-300"
            }`}
          >
            {order.status}
          </span>

          {order.customerRefundStatus !== "NONE" && (
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
              Refund: {order.customerRefundStatus}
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
                  isDeliveringOrDone ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600"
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
                    ? "Delivery could not be completed"
                    : "Processing with network"}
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
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Total Amount:</span>
              <span className="font-black text-blue-700 text-sm">{order.amountFormatted}</span>
            </div>
          </div>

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
