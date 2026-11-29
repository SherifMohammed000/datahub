"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface AdminOrder {
  id: string;
  reference: string;
  customerPhone: string;
  recipientPhone: string;
  network: string;
  networkCode: string;
  bundle: string;
  amountGhs: number;
  status: string;
  paymentGateway: string;
  gatewayReference?: string;
  dataProvider: string;
  providerReference?: string;
  failureReason?: string;
  createdAt: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [filter, setFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const url = filter ? `/api/admin/orders?status=${filter}` : "/api/admin/orders";
      const res = await fetch(url);
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setOrders(data.orders);
      }
    } catch {
      //
    } finally {
      setLoading(false);
    }
  }, [filter, router]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleRetry = async (orderId: string) => {
    setRetryingId(orderId);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (res.ok) {
        await fetchOrders();
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-3xl p-6 shadow-sm border border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Orders Management Portal
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time transaction monitoring, MoMo audit logs, and manual telco dispatch retry
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="text-xs font-bold text-slate-600 hover:text-blue-600 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            ← Storefront
          </Link>
          <button
            onClick={handleLogout}
            className="text-xs font-bold text-red-600 hover:bg-red-50 px-3.5 py-2 rounded-xl border border-red-200 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 text-xs">
        {["", "COMPLETED", "PROCESSING", "PAID", "PENDING", "FAILED"].map((s) => {
          const isActive = filter === s;
          const label = s === "" ? "All Orders" : s;
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors ${
                isActive
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-20 text-center bg-white rounded-3xl border border-slate-200">
          <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-medium mt-3">Loading orders feed...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center text-slate-500 border border-slate-200 text-sm">
          No orders match this status filter.
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE VIEW (Visible on md and larger screens) */}
          <div className="hidden md:block bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-5 py-4">Reference</th>
                    <th className="px-4 py-4">Date & Time</th>
                    <th className="px-4 py-4">Recipient</th>
                    <th className="px-4 py-4">Network</th>
                    <th className="px-4 py-4">Package</th>
                    <th className="px-4 py-4">Amount</th>
                    <th className="px-4 py-4">Status</th>
                    <th className="px-4 py-4">Gateway / Provider</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4 font-mono font-bold text-slate-900">{o.reference}</td>
                      <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                        {new Date(o.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-4 font-mono font-semibold text-slate-900">
                        {o.recipientPhone}
                      </td>
                      <td className="px-4 py-4 font-bold text-slate-800">{o.network}</td>
                      <td className="px-4 py-4 font-medium text-slate-800">{o.bundle}</td>
                      <td className="px-4 py-4 font-black text-blue-700 whitespace-nowrap">
                        GH₵ {o.amountGhs.toFixed(2)}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <span
                          className={`inline-block text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                            o.status === "COMPLETED"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : o.status === "FAILED"
                              ? "bg-red-100 text-red-800 border border-red-200"
                              : o.status === "PAID"
                              ? "bg-blue-100 text-blue-800 border border-blue-200"
                              : "bg-amber-100 text-amber-800 border border-amber-200"
                          }`}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-slate-500 text-[11px] whitespace-nowrap">
                        {o.paymentGateway.toUpperCase()} / {o.dataProvider.toUpperCase()}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap space-x-2">
                        {o.status !== "COMPLETED" && (
                          <button
                            onClick={() => handleRetry(o.id)}
                            disabled={retryingId === o.id}
                            className="text-xs font-bold px-2.5 py-1 bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-50"
                          >
                            {retryingId === o.id ? "Retrying..." : "Retry"}
                          </button>
                        )}
                        <Link
                          href={`/order/${o.reference}`}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE CARDS VIEW (Visible only on small screens) */}
          <div className="md:hidden space-y-3">
            {orders.map((o) => (
              <div
                key={o.id}
                className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-slate-900">{o.reference}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      o.status === "COMPLETED"
                        ? "bg-emerald-100 text-emerald-800"
                        : o.status === "FAILED"
                        ? "bg-red-100 text-red-800"
                        : o.status === "PAID"
                        ? "bg-blue-100 text-blue-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {o.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-2xl p-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Recipient
                    </span>
                    <span className="font-semibold text-slate-800 font-mono">{o.recipientPhone}</span>
                    <span className="text-[10px] text-slate-500 block">({o.network})</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Bundle</span>
                    <span className="font-semibold text-slate-800">{o.bundle}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Amount</span>
                    <span className="font-bold text-blue-700">GH₵ {o.amountGhs.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Gateway</span>
                    <span className="font-medium text-slate-700">{o.paymentGateway.toUpperCase()}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-[11px] text-slate-400">
                    {new Date(o.createdAt).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-2">
                    {o.status !== "COMPLETED" && (
                      <button
                        onClick={() => handleRetry(o.id)}
                        disabled={retryingId === o.id}
                        className="text-xs font-bold px-2.5 py-1 bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-50"
                      >
                        {retryingId === o.id ? "Retrying..." : "Retry"}
                      </button>
                    )}
                    <Link
                      href={`/order/${o.reference}`}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      View →
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
