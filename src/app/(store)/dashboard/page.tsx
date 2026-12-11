"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ChangePasswordModal from "@/components/ChangePasswordModal";
import { formatGhanaDateTime } from "@/lib/format";
import { buildWhatsAppSupportUrl, normalizeSupportPhone } from "@/lib/support";
import { WhatsAppIcon } from "@/components/WhatsAppSupportWidget";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  createdAt: string;
}

interface UserOrder {
  id: string;
  reference: string;
  recipientPhone: string;
  customerPhone: string;
  network: string;
  networkCode: string;
  bundle: string;
  volumeLabel: string;
  amountGhs: number;
  amountFormatted: string;
  status: string;
  internalStage?: string;
  paidAt?: string | null;
  customerRefundStatus?: string;
  customerRefundRequestedAt?: string | null;
  supportReported?: boolean;
  supportReportedAt?: string | null;
  supportMessage?: string | null;
  supportResolvedAt?: string | null;
  paymentGateway: string;
  dataProvider: string;
  firebaseSynced: boolean;
  firebaseId?: string | null;
  createdAt: string;
}

export default function UserDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<UserOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [supportOrder, setSupportOrder] = useState<UserOrder | null>(null);
  const [supportNote, setSupportNote] = useState("");
  const [submittingSupport, setSubmittingSupport] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState("");
  const [requestingRefundRef, setRequestingRefundRef] = useState<string | null>(null);
  const supportContact = normalizeSupportPhone();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Check me
      const resMe = await fetch("/api/user/me");
      const dataMe = await resMe.json();

      if (!dataMe.authenticated) {
        router.push("/login");
        return;
      }
      setUser(dataMe.user);

      // 2. Fetch user purchases
      const resOrders = await fetch("/api/user/orders");
      const dataOrders = await resOrders.json();
      if (dataOrders.success) {
        setOrders(dataOrders.orders);
      }
    } catch {
      //
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/");
  };

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportOrder) return;
    setSubmittingSupport(true);
    setSupportFeedback("");
    try {
      const res = await fetch(`/api/orders/${supportOrder.reference}/support`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: supportNote }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSupportFeedback(data.message || "Support notified.");
        setSupportOrder(null);
        setSupportNote("");
        await fetchData();
      } else {
        setSupportFeedback(data.error || "Failed to submit support report.");
      }
    } catch {
      setSupportFeedback("Network error submitting support report.");
    } finally {
      setSubmittingSupport(false);
    }
  };

  const handleRequestRefund = async (orderRef: string) => {
    setRequestingRefundRef(orderRef);
    setSupportFeedback("");
    try {
      const res = await fetch(`/api/orders/${orderRef}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      setSupportFeedback(
        data.message || data.error || (res.ok ? "Refund request submitted." : "Refund request failed.")
      );
      await fetchData();
    } catch {
      setSupportFeedback("Network error submitting refund request.");
    } finally {
      setRequestingRefundRef(null);
    }
  };

  // Filtered orders
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.reference.toLowerCase().includes(q) ||
        o.recipientPhone.includes(q) ||
        o.network.toLowerCase().includes(q) ||
        o.bundle.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  // Summary stats
  const stats = useMemo(() => {
    const completed = orders.filter(
      (o) => o.status === "Delivered" || o.status === "COMPLETED"
    );
    const totalSpend = completed.reduce((sum, o) => sum + o.amountGhs, 0);

    return {
      totalPurchases: orders.length,
      completedCount: completed.length,
      totalSpendGhs: totalSpend,
    };
  }, [orders]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-500 font-medium mt-3">Loading your dashboard & purchases...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* User Header Profile Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white flex items-center justify-center font-black text-xl shadow-md shadow-blue-500/20">
            {user?.name?.slice(0, 2).toUpperCase() || "GH"}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Welcome, {user?.name}
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                Verified Account
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {user?.email} {user?.phone ? `• ${user.phone}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/buy"
            className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center text-xs font-bold px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20 transition-all text-center"
          >
            + Buy New Data Bundle
          </Link>
          <a
            href={buildWhatsAppSupportUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>WhatsApp Support</span>
          </a>
          <a
            href={supportContact.telHref}
            className="min-h-[44px] inline-flex items-center text-xs font-bold px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Call {supportContact.display}
          </a>
          <button
            type="button"
            onClick={() => setIsChangePasswordOpen(true)}
            className="min-h-[44px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Change Password
          </button>
          <button
            onClick={handleLogout}
            className="min-h-[44px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Orders
          </span>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            {stats.totalPurchases}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">All-time bundle topups</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Spent
          </span>
          <div className="text-2xl font-black text-blue-700 tracking-tight">
            GH₵ {stats.totalSpendGhs.toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Delivered data value</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Delivered
          </span>
          <div className="text-2xl font-black text-emerald-600 tracking-tight">
            {stats.completedCount}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Active on recipient phones</p>
        </div>
      </div>

      {supportFeedback && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold px-4 py-3 rounded-2xl flex items-center justify-between gap-2">
          <span>{supportFeedback}</span>
          <button
            type="button"
            onClick={() => setSupportFeedback("")}
            className="min-w-[36px] min-h-[36px] font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Purchases History Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              My Purchase History
            </h2>
            <p className="text-xs text-slate-500">
              Track live data deliveries, inspect transaction IDs, and re-order instantly
            </p>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <input
              type="text"
              placeholder="Search reference or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] pl-3.5 pr-4 py-2 rounded-xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/70"
            />
          </div>
        </div>

        {/* Empty State */}
        {filteredOrders.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xl">
              📦
            </div>
            <h3 className="text-sm font-extrabold text-slate-800">No purchases found</h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              You haven&apos;t bought any data bundles with this account yet. Purchase data directly anytime.
            </p>
            <Link
              href="/buy"
              className="min-h-[44px] inline-flex items-center justify-center text-xs font-bold px-4 py-2 bg-blue-600 text-white rounded-xl shadow-md hover:bg-blue-700 transition-colors"
            >
              Buy First Bundle Now
            </Link>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-3.5">Reference</th>
                    <th className="px-4 py-3.5">Date</th>
                    <th className="px-4 py-3.5">Recipient</th>
                    <th className="px-4 py-3.5">Network</th>
                    <th className="px-4 py-3.5">Package</th>
                    <th className="px-4 py-3.5">Amount</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredOrders.map((o) => {
                    const isDelivered = o.status === "Delivered" || o.status === "COMPLETED";
                    const isFailed = o.status === "Failed" || o.status === "FAILED";
                    const isMtn =
                      o.networkCode === "YELLO" ||
                      o.networkCode === "mtn_xpress" ||
                      o.networkCode === "mtn";
                    const isTelecel =
                      o.networkCode === "TELECEL" || o.networkCode === "telecel";

                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3.5 font-mono font-bold text-slate-900">{o.reference}</td>
                        <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                          {formatGhanaDateTime(o.createdAt)}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-slate-900">
                          {o.recipientPhone}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-block font-extrabold text-[10px] px-2 py-0.5 rounded-md ${
                            isMtn
                              ? "bg-[#FFCC00]/20 text-amber-900"
                              : isTelecel
                              ? "bg-red-50 text-red-700"
                              : "bg-blue-50 text-blue-700"
                          }`}>
                            {o.network}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-800">{o.bundle}</td>
                        <td className="px-4 py-3.5 font-black text-blue-700 whitespace-nowrap">
                          {o.amountFormatted}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className={`inline-block text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                            isDelivered
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : isFailed
                              ? "bg-red-100 text-red-800 border border-red-200"
                              : "bg-amber-100 text-amber-800 border border-amber-200"
                          }`}>
                            {o.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-2">
                          {Boolean(o.paidAt) &&
                            (o.internalStage ? o.internalStage === "FAILED" : isFailed) &&
                            (o.customerRefundStatus === "REQUESTED" ? (
                              <span className="inline-flex items-center min-h-[36px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200">
                                Refund Requested
                              </span>
                            ) : o.customerRefundStatus === "PENDING" ? (
                              <span className="inline-flex items-center min-h-[36px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 border border-blue-200">
                                Refund Processing
                              </span>
                            ) : o.customerRefundStatus === "REFUNDED" ? (
                              <span className="inline-flex items-center min-h-[36px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                                Refunded ✓
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRequestRefund(o.reference)}
                                disabled={requestingRefundRef === o.reference}
                                className="inline-flex items-center min-h-[36px] text-xs font-bold px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                              >
                                {requestingRefundRef === o.reference ? "Requesting..." : "Request Refund"}
                              </button>
                            ))}
                          {Boolean(o.paidAt) && !isDelivered && (
                            <button
                              type="button"
                              onClick={() => {
                                setSupportOrder(o);
                                setSupportNote(o.supportMessage || "");
                              }}
                              className={`inline-flex items-center min-h-[36px] text-xs font-bold px-2.5 py-1 rounded-lg transition-colors ${
                                o.supportReported && !o.supportResolvedAt
                                  ? "bg-amber-100 text-amber-800 border border-amber-200"
                                  : "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200"
                              }`}
                            >
                              {o.supportReported && !o.supportResolvedAt
                                ? "Reported ✓"
                                : "Report Support"}
                            </button>
                          )}
                          <Link
                            href={`/order/${o.reference}`}
                            className="inline-flex items-center min-h-[36px] text-xs font-bold text-blue-600 hover:underline"
                          >
                            Track
                          </Link>
                          <Link
                            href={`/buy?network=${encodeURIComponent(o.networkCode)}&phone=${encodeURIComponent(o.recipientPhone)}`}
                            className="inline-flex items-center min-h-[36px] text-xs font-semibold px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                          >
                            Reorder
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredOrders.map((o) => {
                const isDelivered = o.status === "Delivered" || o.status === "COMPLETED";
                const isFailed = o.status === "Failed" || o.status === "FAILED";

                return (
                  <div
                    key={o.id}
                    className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{o.reference}</span>
                      <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                        isDelivered
                          ? "bg-emerald-100 text-emerald-800"
                          : isFailed
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-100 text-amber-800"
                      }`}>
                        {o.status}
                      </span>
                    </div>

                    <div className="flex justify-between text-slate-600">
                      <span>Package:</span>
                      <span className="font-bold text-slate-900">{o.bundle} ({o.network})</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Recipient:</span>
                      <span className="font-mono font-bold text-slate-900">{o.recipientPhone}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Amount:</span>
                      <span className="font-black text-blue-700 text-sm">{o.amountFormatted}</span>
                    </div>

                    <div className="border-t border-slate-200 pt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">
                        {formatGhanaDateTime(o.createdAt)}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {Boolean(o.paidAt) &&
                          (o.internalStage ? o.internalStage === "FAILED" : isFailed) &&
                          (o.customerRefundStatus === "REQUESTED" ? (
                            <span className="min-h-[44px] inline-flex items-center text-xs font-bold px-3 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200">
                              Refund Requested
                            </span>
                          ) : o.customerRefundStatus === "PENDING" ? (
                            <span className="min-h-[44px] inline-flex items-center text-xs font-bold px-3 py-1 rounded-lg bg-blue-100 text-blue-800 border border-blue-200">
                              Refund Processing
                            </span>
                          ) : o.customerRefundStatus === "REFUNDED" ? (
                            <span className="min-h-[44px] inline-flex items-center text-xs font-bold px-3 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                              Refunded ✓
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRequestRefund(o.reference)}
                              disabled={requestingRefundRef === o.reference}
                              className="min-h-[44px] inline-flex items-center text-xs font-bold px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                            >
                              {requestingRefundRef === o.reference ? "Requesting..." : "Request Refund"}
                            </button>
                          ))}
                        {Boolean(o.paidAt) && !isDelivered && (
                          <button
                            type="button"
                            onClick={() => {
                              setSupportOrder(o);
                              setSupportNote(o.supportMessage || "");
                            }}
                            className={`min-h-[44px] inline-flex items-center text-xs font-bold px-3 py-1 rounded-lg ${
                              o.supportReported && !o.supportResolvedAt
                                ? "bg-amber-100 text-amber-800 border border-amber-200"
                                : "bg-red-50 text-red-700 border border-red-200"
                            }`}
                          >
                            {o.supportReported && !o.supportResolvedAt
                              ? "Reported ✓"
                              : "Report Support"}
                          </button>
                        )}
                        <Link
                          href={`/buy?network=${encodeURIComponent(o.networkCode)}&phone=${encodeURIComponent(o.recipientPhone)}`}
                          className="min-h-[44px] inline-flex items-center text-xs font-semibold px-3 py-1 bg-white border border-slate-200 text-slate-700 rounded-lg"
                        >
                          Reorder
                        </Link>
                        <Link
                          href={`/order/${o.reference}`}
                          className="min-h-[44px] inline-flex items-center text-xs font-bold text-blue-600 hover:underline"
                        >
                          Track →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {supportOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">Report Undelivered Bundle</h3>
                <p className="text-xs font-mono text-slate-500">{supportOrder.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setSupportOrder(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Report {supportOrder.bundle} ({supportOrder.network}) for {supportOrder.recipientPhone} so our admin support team can check it immediately.
            </p>
            <form onSubmit={handleSubmitSupport} className="space-y-3">
              <textarea
                value={supportNote}
                onChange={(e) => setSupportNote(e.target.value)}
                rows={3}
                placeholder="Describe what happened (e.g. Paid 40 mins ago, bundle still not received)..."
                className="w-full px-4 py-3 text-base sm:text-sm rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submittingSupport}
                  className="min-h-[44px] flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold disabled:opacity-50"
                >
                  {submittingSupport ? "Sending..." : "Send Support Report"}
                </button>
                <button
                  type="button"
                  onClick={() => setSupportOrder(null)}
                  className="min-h-[44px] px-4 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
                >
                  Cancel
                </button>
              </div>
            </form>
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Or reach support directly:</span>
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildWhatsAppSupportUrl({
                    orderRef: supportOrder.reference,
                    networkName: supportOrder.network,
                    bundleName: supportOrder.bundle,
                    recipientPhone: supportOrder.recipientPhone,
                    status: supportOrder.status,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-colors"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={supportContact.telHref}
                  className="min-h-[38px] inline-flex items-center px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold transition-colors"
                >
                  Call {supportContact.display}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        title="Change Account Password"
        endpoint="/api/auth/change-password"
        minPasswordLength={6}
      />
    </div>
  );
}
