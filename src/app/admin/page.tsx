"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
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
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterNetwork, setFilterNetwork] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [selectedOrderLogs, setSelectedOrderLogs] = useState<AdminOrder | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const url = filterStatus ? `/api/admin/orders?status=${filterStatus}` : "/api/admin/orders";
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
  }, [filterStatus, router]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Client-side search and network filtering
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchNetwork = !filterNetwork || o.networkCode === filterNetwork;
      const query = searchQuery.trim().toLowerCase();
      const matchSearch =
        !query ||
        o.reference.toLowerCase().includes(query) ||
        o.recipientPhone.includes(query) ||
        o.customerPhone.includes(query) ||
        o.bundle.toLowerCase().includes(query);

      return matchNetwork && matchSearch;
    });
  }, [orders, filterNetwork, searchQuery]);

  // Calculate live KPIs
  const kpis = useMemo(() => {
    const totalOrders = orders.length;
    const completed = orders.filter((o) => o.status === "COMPLETED");
    const failed = orders.filter((o) => o.status === "FAILED");
    const inFlight = orders.filter((o) => ["PROCESSING", "PAID", "PENDING"].includes(o.status));

    const totalRevenueGhs = completed.reduce((sum, o) => sum + o.amountGhs, 0);
    const successRate = totalOrders > 0 ? Math.round((completed.length / totalOrders) * 100) : 100;

    return {
      totalOrders,
      totalRevenueGhs,
      successRate,
      completedCount: completed.length,
      failedCount: failed.length,
      inFlightCount: inFlight.length,
    };
  }, [orders]);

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
      
      {/* KPI Stats Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Revenue */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Sales</span>
            <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full text-[10px] font-bold">
              Settled
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            GH₵ {kpis.totalRevenueGhs.toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            {kpis.completedCount} fulfilled orders
          </p>
        </div>

        {/* Success Rate */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Telco Delivery</span>
            <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full text-[10px] font-bold">
              {kpis.successRate}% Success
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            {kpis.completedCount} <span className="text-sm font-semibold text-slate-400">/ {kpis.totalOrders}</span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            Automatic telco fulfillment
          </p>
        </div>

        {/* In-Flight Orders */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">In-Flight Queue</span>
            <span className="text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full text-[10px] font-bold">
              Pending
            </span>
          </div>
          <div className="text-2xl font-black text-amber-600 tracking-tight">
            {kpis.inFlightCount}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            Awaiting MoMo / Telco ACK
          </p>
        </div>

        {/* Failed Orders */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Requires Action</span>
            <span className="text-red-600 bg-red-50 px-2 py-0.5 rounded-full text-[10px] font-bold">
              Failed
            </span>
          </div>
          <div className="text-2xl font-black text-red-600 tracking-tight">
            {kpis.failedCount}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">
            Manual retry available
          </p>
        </div>

      </div>

      {/* Control Panel: Search & Filters */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search reference, recipient or payer phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-blue-600 bg-slate-50"
            />
          </div>

          {/* Quick Network Selector */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
            <span className="text-slate-400 font-bold uppercase text-[10px] mr-1">Network:</span>
            {[
              { code: "", label: "All" },
              { code: "mtn", label: "MTN" },
              { code: "telecel", label: "Telecel" },
              { code: "at", label: "AT" },
            ].map((n) => (
              <button
                key={n.code}
                onClick={() => setFilterNetwork(n.code)}
                className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                  filterNetwork === n.code
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>

          {/* Refresh & Logout */}
          <div className="flex items-center gap-2">
            <button
              onClick={fetchOrders}
              className="text-xs font-bold px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
            >
              <span>↻ Refresh</span>
            </button>
            <button
              onClick={handleLogout}
              className="text-xs font-bold px-3.5 py-2 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 transition-colors"
            >
              Sign Out
            </button>
          </div>

        </div>

        {/* Status Filter Badges */}
        <div className="flex gap-2 overflow-x-auto pt-1 text-xs border-t border-slate-100">
          <span className="text-slate-400 font-bold uppercase text-[10px] self-center mr-1">Status:</span>
          {["", "COMPLETED", "PROCESSING", "PAID", "PENDING", "FAILED"].map((s) => {
            const isActive = filterStatus === s;
            const label = s === "" ? "All" : s;
            return (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors ${
                  isActive
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders Operations Table */}
      {loading ? (
        <div className="py-20 text-center bg-white rounded-3xl border border-slate-200">
          <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-medium mt-3">Querying transaction records...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center text-slate-500 border border-slate-200 text-xs">
          No transactions match your search or filter criteria.
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE VIEW */}
          <div className="hidden lg:block bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-5 py-4">Reference</th>
                    <th className="px-4 py-4">Time</th>
                    <th className="px-4 py-4">Recipient</th>
                    <th className="px-4 py-4">Payer Phone</th>
                    <th className="px-4 py-4">Telco</th>
                    <th className="px-4 py-4">Package</th>
                    <th className="px-4 py-4">Amount</th>
                    <th className="px-4 py-4">Status</th>
                    <th className="px-4 py-4">Provider Ref</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4 font-mono font-bold text-slate-900">{o.reference}</td>
                      <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                        {new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-4 py-4 font-mono font-bold text-slate-900">
                        {o.recipientPhone}
                      </td>
                      <td className="px-4 py-4 font-mono text-slate-500">
                        {o.customerPhone}
                      </td>
                      <td className="px-4 py-4">
                        <span className={`inline-block font-extrabold text-[11px] px-2 py-0.5 rounded-md ${
                          o.networkCode === 'mtn'
                            ? 'bg-[#FFCC00]/20 text-amber-900'
                            : o.networkCode === 'telecel'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}>
                          {o.network}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-semibold text-slate-800">{o.bundle}</td>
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
                      <td className="px-4 py-4 font-mono text-slate-500 text-[11px] truncate max-w-[120px]">
                        {o.providerReference || "—"}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap space-x-2">
                        {o.status !== "COMPLETED" && (
                          <button
                            onClick={() => handleRetry(o.id)}
                            disabled={retryingId === o.id}
                            className="text-xs font-bold px-2.5 py-1 bg-amber-500 text-white rounded-xl hover:bg-amber-600 disabled:opacity-50 transition-colors"
                          >
                            {retryingId === o.id ? "Retrying..." : "Retry"}
                          </button>
                        )}
                        <button
                          onClick={() => setSelectedOrderLogs(o)}
                          className="text-xs font-semibold px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors"
                        >
                          Details
                        </button>
                        <Link
                          href={`/order/${o.reference}`}
                          target="_blank"
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          Tracking
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE CARDS VIEW */}
          <div className="lg:hidden space-y-3">
            {filteredOrders.map((o) => (
              <div
                key={o.id}
                className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-3"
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

                {o.failureReason && (
                  <div className="p-2.5 bg-red-50 text-red-700 text-[11px] rounded-xl font-medium">
                    Failure: {o.failureReason}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-[11px] text-slate-400">
                    {new Date(o.createdAt).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-2">
                    {o.status !== "COMPLETED" && (
                      <button
                        onClick={() => handleRetry(o.id)}
                        disabled={retryingId === o.id}
                        className="text-xs font-bold px-3 py-1 bg-amber-500 text-white rounded-xl hover:bg-amber-600 disabled:opacity-50"
                      >
                        {retryingId === o.id ? "Retrying..." : "Retry"}
                      </button>
                    )}
                    <button
                      onClick={() => setSelectedOrderLogs(o)}
                      className="text-xs font-semibold px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Audit Log / Order Inspection Drawer Modal */}
      {selectedOrderLogs && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">Order Inspector</h3>
                <p className="text-xs font-mono text-slate-500">{selectedOrderLogs.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderLogs(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Recipient Phone:</span>
                <span className="font-mono font-bold text-slate-900">{selectedOrderLogs.recipientPhone}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payer Phone (MoMo):</span>
                <span className="font-mono font-bold text-slate-900">{selectedOrderLogs.customerPhone}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Network:</span>
                <span className="font-bold text-slate-900">{selectedOrderLogs.network}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Data Package:</span>
                <span className="font-bold text-slate-900">{selectedOrderLogs.bundle}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount Charged:</span>
                <span className="font-bold text-blue-700">GH₵ {selectedOrderLogs.amountGhs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment Gateway:</span>
                <span className="font-mono">{selectedOrderLogs.paymentGateway} (Ref: {selectedOrderLogs.gatewayReference || "N/A"})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Fulfillment Provider:</span>
                <span className="font-mono">{selectedOrderLogs.dataProvider} (Ref: {selectedOrderLogs.providerReference || "N/A"})</span>
              </div>
              {selectedOrderLogs.failureReason && (
                <div className="p-3 bg-red-50 text-red-700 rounded-xl font-medium mt-2">
                  Failure Reason: {selectedOrderLogs.failureReason}
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setSelectedOrderLogs(null)}
                className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
