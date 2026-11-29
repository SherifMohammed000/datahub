"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
    router.push("/");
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
    const completed = orders.filter((o) => o.status === "COMPLETED");
    const totalSpend = completed.reduce((sum, o) => sum + o.amountGhs, 0);
    const syncedCount = orders.filter((o) => o.firebaseSynced).length;

    return {
      totalPurchases: orders.length,
      completedCount: completed.length,
      totalSpendGhs: totalSpend,
      syncedCount,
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

        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            className="flex-1 sm:flex-none text-xs font-bold px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20 transition-all text-center"
          >
            + Buy New Data Bundle
          </Link>
          <button
            onClick={handleLogout}
            className="text-xs font-bold px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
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

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Cloud Backup</span>
            <span className="text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full text-[10px] font-bold">
              Firebase
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-1.5">
            <span>☁️</span>
            <span className="text-lg">Synced</span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Saved to your Firestore profile</p>
        </div>
      </div>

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
              className="w-full pl-3.5 pr-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/70"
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
              href="/"
              className="inline-block text-xs font-bold px-4 py-2 bg-blue-600 text-white rounded-xl shadow-md hover:bg-blue-700 transition-colors"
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
                    <th className="px-4 py-3.5">Cloud</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-900">{o.reference}</td>
                      <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                        {new Date(o.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-900">
                        {o.recipientPhone}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-block font-extrabold text-[10px] px-2 py-0.5 rounded-md ${
                          o.networkCode === "mtn"
                            ? "bg-[#FFCC00]/20 text-amber-900"
                            : o.networkCode === "telecel"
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
                          o.status === "COMPLETED"
                            ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                            : o.status === "FAILED"
                            ? "bg-red-100 text-red-800 border border-red-200"
                            : "bg-amber-100 text-amber-800 border border-amber-200"
                        }`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                          <span>🔥</span> Firebase
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-2">
                        <Link
                          href={`/order/${o.reference}`}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          Track
                        </Link>
                        <Link
                          href="/"
                          className="text-xs font-semibold px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                        >
                          Reorder
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredOrders.map((o) => (
                <div
                  key={o.id}
                  className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{o.reference}</span>
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                      o.status === "COMPLETED"
                        ? "bg-emerald-100 text-emerald-800"
                        : o.status === "FAILED"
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

                  <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">
                      {new Date(o.createdAt).toLocaleDateString()} • ☁️ Firebase
                    </span>
                    <div className="space-x-2">
                      <Link
                        href={`/order/${o.reference}`}
                        className="text-xs font-bold text-blue-600 hover:underline"
                      >
                        Track Delivery →
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

    </div>
  );
}
