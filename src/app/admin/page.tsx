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
    <div className="px-4 py-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Admin Portal</h1>
          <p className="text-xs text-slate-500">Live order management & telco retry</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleLogout}
            className="text-xs font-semibold text-slate-600 hover:text-red-600 px-2.5 py-1.5 rounded-lg border border-slate-200"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        {["", "COMPLETED", "PROCESSING", "PAID", "PENDING", "FAILED"].map((s) => {
          const isActive = filter === s;
          const label = s === "" ? "All" : s;
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                isActive
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="py-16 text-center">
          <div className="inline-block w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center text-slate-500 border border-slate-200 text-xs">
          No orders match this filter.
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <div
              key={o.id}
              className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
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
                <span className="text-xs font-black text-blue-700">GH₵ {o.amountGhs.toFixed(2)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3">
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
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Gateway</span>
                  <span className="font-medium text-slate-700">{o.paymentGateway.toUpperCase()}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Provider</span>
                  <span className="font-medium text-slate-700">{o.dataProvider.toUpperCase()}</span>
                </div>
              </div>

              {o.failureReason && (
                <div className="p-2 bg-red-50 text-red-700 text-[11px] rounded-lg">
                  Reason: {o.failureReason}
                </div>
              )}

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[11px] text-slate-400">
                  {new Date(o.createdAt).toLocaleString()}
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
      )}
    </div>
  );
}
