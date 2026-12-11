"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ChangePasswordModal from "@/components/ChangePasswordModal";
import { formatGhanaDateTime, formatGhanaShortDateTime } from "@/lib/format";

interface AdminOrder {
  id: string;
  reference: string;
  customerPhone: string;
  recipientPhone: string;
  network: string;
  networkCode: string;
  bundle: string;
  capacity?: string;
  costPrice?: number;
  sellingPrice?: number;
  amountGhs: number;
  status: string;
  providerStatus?: string | null;
  providerOrderNumber?: string | null;
  providerReference?: string | null;
  paymentGateway: string;
  gatewayReference?: string | null;
  paidAt?: string | null;
  fulfilledAt?: string | null;
  dataProvider: string;
  customerRefundStatus?: string;
  customerRefundReference?: string | null;
  customerRefundRequestedAt?: string | null;
  customerRefundReason?: string | null;
  providerRefundStatus?: string;
  needsAdminAttention?: boolean;
  isStuck?: boolean;
  flagReason?: string | null;
  failureReason?: string | null;
  purchaseSmsSentAt?: string | null;
  deliverySmsSentAt?: string | null;
  supportReported?: boolean;
  supportReportedAt?: string | null;
  supportMessage?: string | null;
  supportResolvedAt?: string | null;
  logs?: { event: string; details: string; createdAt: string }[];
  createdAt: string;
}

function getOrderStatusBadge(o: AdminOrder) {
  if (o.status === "DELIVERED") {
    return { label: "DELIVERED", cls: "bg-emerald-100 text-emerald-800", sub: null };
  }
  if (o.status === "FAILED" || o.status === "CANCELLED") {
    return { label: o.status, cls: "bg-red-100 text-red-800", sub: null };
  }
  if (o.status === "PENDING_PAYMENT") {
    return { label: "AWAITING PAY", cls: "bg-slate-100 text-slate-700", sub: null };
  }
  const hasPlacement = Boolean(o.providerOrderNumber || o.providerReference);
  return {
    label: "PENDING",
    cls: "bg-amber-100 text-amber-800",
    sub: hasPlacement ? "Waiting on provider" : "Queued for provider",
  };
}

function isRefundApprovalPending(o: AdminOrder): boolean {
  if (!o.paidAt) return false;
  if (o.status !== "FAILED") return false;
  return o.customerRefundStatus === "REQUESTED" || o.customerRefundStatus === "FAILED";
}

interface AdminBundle {
  id: string;
  network: string;
  networkKey: string;
  code: string;
  name: string;
  capacity: string;
  validity: string;
  costPrice: number;
  sellingPrice: number;
  marginGhs: number;
  marginPct: number;
  active: boolean;
  isPopular?: boolean;
}

interface NetworkDef {
  networkKey: string;
  name: string;
}

interface ProviderToolsData {
  providerState: {
    walletBalanceGhs: number | null;
    lastBalanceUpdateAt: string | null;
    lowBalanceThresholdGhs: number;
    isLowBalance: boolean;
    alertMessage: string | null;
    alertAt: string | null;
    alertHttpStatus: number | null;
  };
  rateLimitUsage: {
    minute: { used: number; limit: number };
    hour: { used: number; limit: number };
    day: { used: number; limit: number };
    endpointsPerMinute: { endpoint: string; used: number; limit: number }[];
  };
  callLogs: {
    id: string;
    orderReference: string | null;
    endpoint: string;
    networkKey: string | null;
    maskedPhone: string | null;
    maskedApiKey: string;
    httpStatus: number;
    success: boolean;
    providerStatus: string | null;
    friendlyMessage: string;
    internalError: string | null;
    durationMs: number;
    createdAt: string;
  }[];
  attentionOrders: AdminOrder[];
  capabilities: {
    balanceEndpointConfigured: boolean;
    statusPollingConfigured: boolean;
    productsSyncConfigured: boolean;
  };
  providerConfig?: {
    providerName: string;
    baseUrl: string;
    maskedApiKey: string;
  };
  providerProducts?: {
    code: string;
    name: string;
    network: string | null;
    networkKey: string | null;
    capacityGb: string | null;
    price: number;
    currency: string;
  }[];
  mnotifyStatus?: {
    configured: boolean;
    enabled?: boolean;
    baseUrl: string;
    sender: string;
    envSender?: string;
    hasOverride?: boolean;
    maskedApiKey: string;
  };
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"orders" | "bundles" | "provider">("orders");

  // Orders state
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterNetwork, setFilterNetwork] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string>("");
  const [selectedOrderLogs, setSelectedOrderLogs] = useState<AdminOrder | null>(null);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  // Bundles state
  const [bundles, setBundles] = useState<AdminBundle[]>([]);
  const [networks, setNetworks] = useState<NetworkDef[]>([]);
  const [loadingBundles, setLoadingBundles] = useState(false);
  const [editingBundleId, setEditingBundleId] = useState<string | null>(null);
  const [bundleForm, setBundleForm] = useState({
    networkKey: "YELLO",
    capacity: "",
    name: "",
    validity: "Non-Expiry",
    costPrice: "",
    sellingPrice: "",
    active: true,
    isPopular: false,
  });
  const [savingBundle, setSavingBundle] = useState(false);

  // Provider tools state
  const [providerData, setProviderData] = useState<ProviderToolsData | null>(null);
  const [loadingProvider, setLoadingProvider] = useState(false);
  const [refreshingBalance, setRefreshingBalance] = useState(false);
  const [syncingProducts, setSyncingProducts] = useState(false);
  const [testSmsPhone, setTestSmsPhone] = useState("");
  const [sendingTestSms, setSendingTestSms] = useState(false);
  const [senderIdInput, setSenderIdInput] = useState("");
  const [savingSenderId, setSavingSenderId] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const url = filterStatus ? `/api/admin/orders?status=${filterStatus}` : "/api/admin/orders";
      const res = await fetch(url);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setOrders(data.orders);
        setSelectedOrderLogs((prev) =>
          prev
            ? data.orders.find((x: AdminOrder) => x.reference === prev.reference) ?? prev
            : null
        );
      }
    } catch {
      //
    } finally {
      setLoadingOrders(false);
    }
  }, [filterStatus, router]);

  const fetchBundles = useCallback(async () => {
    setLoadingBundles(true);
    try {
      const res = await fetch("/api/admin/bundles");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setBundles(data.bundles);
        setNetworks(data.networks);
      }
    } catch {
      //
    } finally {
      setLoadingBundles(false);
    }
  }, [router]);

  const fetchProviderTools = useCallback(async () => {
    setLoadingProvider(true);
    try {
      const res = await fetch("/api/admin/provider");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setProviderData(data);
        setSenderIdInput((prev) => prev || data.mnotifyStatus?.sender || "");
      }
    } catch {
      //
    } finally {
      setLoadingProvider(false);
    }
  }, [router]);

  useEffect(() => {
    if (activeTab === "orders") fetchOrders();
    if (activeTab === "bundles") fetchBundles();
    if (activeTab === "provider") fetchProviderTools();
  }, [activeTab, fetchOrders, fetchBundles, fetchProviderTools]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchNetwork = !filterNetwork || o.networkCode === filterNetwork;
      const query = searchQuery.trim().toLowerCase();
      const matchSearch =
        !query ||
        o.reference.toLowerCase().includes(query) ||
        (o.providerOrderNumber ?? "").toLowerCase().includes(query) ||
        o.recipientPhone.includes(query) ||
        o.customerPhone.includes(query) ||
        o.bundle.toLowerCase().includes(query);

      return matchNetwork && matchSearch;
    });
  }, [orders, filterNetwork, searchQuery]);

  const kpis = useMemo(() => {
    const totalOrders = orders.length;
    const delivered = orders.filter((o) => o.status === "DELIVERED");
    const supportReports = orders.filter(
      (o) => Boolean(o.supportReported) && !o.supportResolvedAt
    );
    const flagged = orders.filter(
      (o) =>
        o.status === "FAILED" ||
        o.status === "CANCELLED" ||
        o.isStuck ||
        o.needsAdminAttention ||
        (Boolean(o.supportReported) && !o.supportResolvedAt)
    );
    const inFlight = orders.filter((o) =>
      ["DELIVERING", "QUEUED", "PAID"].includes(o.status)
    );
    const totalRevenueGhs = delivered.reduce((sum, o) => sum + o.amountGhs, 0);
    const successRate = totalOrders > 0 ? Math.round((delivered.length / totalOrders) * 100) : 100;

    return {
      totalOrders,
      totalRevenueGhs,
      successRate,
      deliveredCount: delivered.length,
      flaggedCount: flagged.length,
      supportCount: supportReports.length,
      inFlightCount: inFlight.length,
    };
  }, [orders]);

  const runOrderAction = async (
    orderId: string,
    action:
      | "check_status"
      | "retry_fulfillment"
      | "refund_customer"
      | "mark_customer_refunded"
      | "resolve_support"
      | "resend_purchase_sms"
      | "resend_delivery_sms"
  ) => {
    setActionBusyId(`${orderId}:${action}`);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "Action completed" : "Action failed")
      );
      await Promise.all([
        fetchOrders(),
        activeTab === "provider" ? fetchProviderTools() : Promise.resolve(),
      ]);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleSmsEnabled = async (nextEnabled: boolean) => {
    setSavingSenderId(true);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_sms", enabled: nextEnabled }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "SMS setting updated." : "Update failed.")
      );
      if (activeTab === "provider") {
        await fetchProviderTools();
      }
    } catch {
      setActionFeedback("Failed to update SMS status.");
    } finally {
      setSavingSenderId(false);
    }
  };

  const handleSaveSenderId = async (checkOnly = false) => {
    setSavingSenderId(true);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: checkOnly ? "check_sender_status" : "save_sender_id",
          senderId: senderIdInput.trim(),
        }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "Sender updated." : "Sender check failed.")
      );
      if (!checkOnly && res.ok && data.sender) {
        setSenderIdInput(data.sender);
      }
      if (activeTab === "provider") {
        await fetchProviderTools();
      }
    } catch {
      setActionFeedback("Failed to update or check mNotify Sender ID.");
    } finally {
      setSavingSenderId(false);
    }
  };

  const handleSendTestSms = async () => {
    if (!testSmsPhone.trim()) {
      setActionFeedback("Enter a 10-digit Ghana phone number to test mNotify SMS.");
      return;
    }
    setSendingTestSms(true);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_sms",
          phone: testSmsPhone.trim(),
          senderId: senderIdInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "Test SMS sent." : "Test SMS failed.")
      );
      if (activeTab === "provider") {
        await fetchProviderTools();
      }
    } catch {
      setActionFeedback("Failed to send test SMS.");
    } finally {
      setSendingTestSms(false);
    }
  };

  const handleRefreshBalance = async () => {
    setRefreshingBalance(true);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_balance" }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "Balance refreshed." : "Failed to refresh balance.")
      );
      if (activeTab === "provider") {
        await fetchProviderTools();
      }
    } catch {
      setActionFeedback("Failed to refresh DataflowGH balance.");
    } finally {
      setRefreshingBalance(false);
    }
  };

  const handleSyncProducts = async () => {
    setSyncingProducts(true);
    setActionFeedback("");
    try {
      const res = await fetch("/api/admin/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_products" }),
      });
      const data = await res.json();
      setActionFeedback(
        data.message || data.error || (res.ok ? "Catalog synced." : "Catalog sync failed.")
      );
      await Promise.all([
        activeTab === "provider" ? fetchProviderTools() : Promise.resolve(),
        fetchBundles(),
      ]);
    } catch {
      setActionFeedback("Failed to sync catalog from DataflowGH.");
    } finally {
      setSyncingProducts(false);
    }
  };

  const handleSaveBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBundle(true);
    setActionFeedback("");
    try {
      const payload = {
        ...(editingBundleId ? { id: editingBundleId } : {}),
        networkKey: bundleForm.networkKey,
        capacity: bundleForm.capacity,
        name: bundleForm.name,
        validity: bundleForm.validity,
        costPrice: Number(bundleForm.costPrice),
        sellingPrice: Number(bundleForm.sellingPrice),
        active: bundleForm.active,
        isPopular: bundleForm.isPopular,
      };
      const res = await fetch("/api/admin/bundles", {
        method: editingBundleId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setEditingBundleId(null);
        setBundleForm({
          networkKey: bundleForm.networkKey,
          capacity: "",
          name: "",
          validity: "Non-Expiry",
          costPrice: "",
          sellingPrice: "",
          active: true,
          isPopular: false,
        });
        await fetchBundles();
      } else {
        setActionFeedback(data.error || "Failed to save bundle");
      }
    } finally {
      setSavingBundle(false);
    }
  };

  const handleToggleBundleActive = async (b: AdminBundle) => {
    await fetch("/api/admin/bundles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: b.id, active: !b.active }),
    });
    await fetchBundles();
  };

  const handleDeleteBundle = async (id: string) => {
    if (!confirm("Delete this bundle permanently?")) return;
    await fetch(`/api/admin/bundles?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await fetchBundles();
  };

  const startEditBundle = (b: AdminBundle) => {
    setEditingBundleId(b.id);
    setBundleForm({
      networkKey: b.networkKey,
      capacity: b.capacity,
      name: b.name,
      validity: b.validity,
      costPrice: String(b.costPrice),
      sellingPrice: String(b.sellingPrice),
      active: b.active,
      isPopular: Boolean(b.isPopular),
    });
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.assign("/login");
  };

  const formMargin =
    Number(bundleForm.sellingPrice || 0) - Number(bundleForm.costPrice || 0);

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Top Navigation Tabs */}
      <div className="bg-white rounded-3xl p-3 sm:p-4 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "orders", label: "Orders & Fulfillment" },
            { id: "bundles", label: "Bundles & Margins" },
            { id: "provider", label: "Provider Tools" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as "orders" | "bundles" | "provider")}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-extrabold transition-all ${
                activeTab === t.id
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsChangePasswordOpen(true)}
            className="min-h-[44px] text-xs font-bold px-4 py-2 rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition-colors"
          >
            Change Password
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] text-xs font-bold px-4 py-2 rounded-2xl bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold px-4 py-3 rounded-2xl flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button
            type="button"
            onClick={() => setActionFeedback("")}
            className="min-w-[36px] min-h-[36px] font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* ────────────────── TAB 1: ORDERS ────────────────── */}
      {activeTab === "orders" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Sales
              </span>
              <div className="text-xl sm:text-2xl font-black text-slate-900">
                GH₵ {kpis.totalRevenueGhs.toFixed(2)}
              </div>
              <p className="text-[11px] text-slate-500">{kpis.deliveredCount} delivered</p>
            </div>

            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Success Rate
              </span>
              <div className="text-xl sm:text-2xl font-black text-slate-900">
                {kpis.successRate}%
              </div>
              <p className="text-[11px] text-slate-500">{kpis.totalOrders} total orders</p>
            </div>

            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Pending Delivery
              </span>
              <div className="text-xl sm:text-2xl font-black text-amber-600">
                {kpis.inFlightCount}
              </div>
              <p className="text-[11px] text-slate-500">Waiting on provider</p>
            </div>

            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Support / Failed
              </span>
              <div className="text-xl sm:text-2xl font-black text-red-600">
                {kpis.flaggedCount}
              </div>
              <p className="text-[11px] text-slate-500">{kpis.supportCount} open support report(s)</p>
            </div>
          </div>

          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <input
                type="text"
                placeholder="Search reference, orderNumber, phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full lg:max-w-md min-h-[44px] px-4 py-2 rounded-2xl border border-slate-300 text-base font-medium focus:outline-none focus:border-blue-600 bg-slate-50"
              />

              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { code: "", label: "All Nets" },
                  { code: "YELLO", label: "MTN" },
                  { code: "mtn_xpress", label: "XPRESS" },
                  { code: "AT_PREMIUM", label: "AT iShare" },
                  { code: "AT_BIGTIME", label: "AT Big" },
                  { code: "TELECEL", label: "Telecel" },
                ].map((n) => (
                  <button
                    key={n.code}
                    type="button"
                    onClick={() => setFilterNetwork(n.code)}
                    className={`min-h-[44px] px-3 py-1.5 rounded-xl font-bold transition-colors ${
                      filterNetwork === n.code
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {n.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={fetchOrders}
                className="min-h-[44px] text-xs font-bold px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                ↻ Refresh
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 text-xs">
              {[
                { code: "", label: "All Statuses" },
                { code: "DELIVERED", label: "DELIVERED" },
                { code: "PENDING", label: "PENDING" },
                { code: "FAILED", label: "FAILED" },
                { code: "SUPPORT", label: "SUPPORT REPORTS" },
                { code: "CANCELLED", label: "CANCELLED" },
              ].map((s) => (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => setFilterStatus(s.code)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-xl font-bold transition-colors ${
                    filterStatus === s.code
                      ? "bg-blue-600 text-white"
                      : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {loadingOrders ? (
            <div className="py-16 text-center bg-white rounded-3xl border border-slate-200">
              <div className="inline-block w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 text-center text-slate-500 border border-slate-200 text-xs">
              No orders match your filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="px-4 py-3.5">Reference</th>
                        <th className="px-4 py-3.5">Date / Time</th>
                        <th className="px-4 py-3.5">Recipient</th>
                        <th className="px-4 py-3.5">Network / Bundle</th>
                        <th className="px-4 py-3.5">Amount</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5">Support</th>
                        <th className="px-4 py-3.5">Provider Order#</th>
                        <th className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.map((o) => {
                        const badge = getOrderStatusBadge(o);
                        const hasOpenSupport = Boolean(o.supportReported) && !o.supportResolvedAt;
                        return (
                        <tr key={o.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3.5 font-mono font-bold text-slate-900">
                            {o.reference}
                            {o.isStuck && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                                STUCK
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] text-slate-600 whitespace-nowrap">
                            {formatGhanaDateTime(o.createdAt)}
                          </td>
                          <td className="px-4 py-3.5 font-mono font-semibold">{o.recipientPhone}</td>
                          <td className="px-4 py-3.5">
                            <span className="font-bold text-slate-800">{o.network}</span>
                            <span className="text-slate-500 block text-[11px]">{o.bundle}</span>
                          </td>
                          <td className="px-4 py-3.5 font-black text-blue-700">
                            GH₵ {o.amountGhs.toFixed(2)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-block text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {(badge.sub || o.providerStatus) && (
                              <span className="block text-[10px] text-slate-400 mt-0.5">
                                {badge.sub || `Prov: ${o.providerStatus}`}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[11px] max-w-[200px]">
                            {hasOpenSupport ? (
                              <div className="space-y-0.5">
                                <span className="inline-block px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-extrabold text-[10px]">
                                  SUPPORT REPORT
                                </span>
                                {o.supportMessage && (
                                  <p className="text-slate-600 truncate" title={o.supportMessage}>
                                    {o.supportMessage}
                                  </p>
                                )}
                              </div>
                            ) : o.supportReported ? (
                              <span className="text-emerald-700 font-semibold">Resolved ✓</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600">
                            {o.providerOrderNumber || o.providerReference || "—"}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                            {isRefundApprovalPending(o) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => runOrderAction(o.reference, "refund_customer")}
                                  disabled={actionBusyId === `${o.reference}:refund_customer`}
                                  title="Approve customer refund request via Paystack"
                                  className="min-h-[36px] px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg disabled:opacity-50"
                                >
                                  Approve Refund
                                </button>
                                <button
                                  type="button"
                                  onClick={() => runOrderAction(o.reference, "mark_customer_refunded")}
                                  disabled={actionBusyId === `${o.reference}:mark_customer_refunded`}
                                  title="Approve and mark refunded after manual MoMo transfer"
                                  className="min-h-[36px] px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-lg disabled:opacity-50"
                                >
                                  Mark Refunded
                                </button>
                              </>
                            )}
                            {o.customerRefundStatus === "REQUESTED" && (
                              <span className="inline-block text-[10px] font-bold px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                Refund Req
                              </span>
                            )}
                            {o.customerRefundStatus === "REFUNDED" && (
                              <span className="inline-block text-[10px] font-bold px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Refunded
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedOrderLogs(o)}
                              className="min-h-[36px] px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="lg:hidden space-y-3">
                {filteredOrders.map((o) => {
                  const badge = getOrderStatusBadge(o);
                  const hasOpenSupport = Boolean(o.supportReported) && !o.supportResolvedAt;
                  return (
                  <div
                    key={o.id}
                    className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-900 block truncate">
                          {o.reference}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {formatGhanaDateTime(o.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasOpenSupport && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                            SUPPORT
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-2xl p-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Recipient
                        </span>
                        <span className="font-mono font-bold text-slate-900">{o.recipientPhone}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Package
                        </span>
                        <span className="font-semibold text-slate-900">{o.network} • {o.bundle}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Amount
                        </span>
                        <span className="font-black text-blue-700">GH₵ {o.amountGhs.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Provider Stage
                        </span>
                        <span className="font-semibold text-slate-700">
                          {badge.sub || o.providerStatus || "—"}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Provider Order#
                        </span>
                        <span className="font-mono font-semibold text-slate-700">
                          {o.providerOrderNumber || o.providerReference || "None (Not placed on provider)"}
                        </span>
                      </div>
                    </div>

                    {hasOpenSupport && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-900 text-[11px] rounded-xl font-medium">
                        <strong className="block">Customer Support Report:</strong>
                        {o.supportMessage || "Customer reported bundle not received."}
                      </div>
                    )}

                    {o.flagReason && !hasOpenSupport && (
                      <div className="p-2.5 bg-red-50 text-red-700 text-[11px] rounded-xl font-medium">
                        {o.flagReason}
                      </div>
                    )}

                    {o.customerRefundStatus && o.customerRefundStatus !== "NONE" && (
                      <div className={`p-2 border text-[11px] rounded-xl font-bold ${
                        o.customerRefundStatus === "REQUESTED"
                          ? "bg-amber-50 border-amber-200 text-amber-900"
                          : o.customerRefundStatus === "FAILED"
                          ? "bg-red-50 border-red-200 text-red-800"
                          : "bg-emerald-50 border-emerald-200 text-emerald-800"
                      }`}>
                        Customer Refund: {o.customerRefundStatus}
                        {o.customerRefundStatus === "REQUESTED" ? " (Needs Approval)" : ""}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {isRefundApprovalPending(o) && (
                        <>
                          <button
                            type="button"
                            onClick={() => runOrderAction(o.reference, "refund_customer")}
                            disabled={actionBusyId === `${o.reference}:refund_customer`}
                            className="min-h-[44px] flex-1 px-3 py-2 bg-red-600 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                          >
                            Approve Refund
                          </button>
                          <button
                            type="button"
                            onClick={() => runOrderAction(o.reference, "mark_customer_refunded")}
                            disabled={actionBusyId === `${o.reference}:mark_customer_refunded`}
                            className="min-h-[44px] flex-1 px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold disabled:opacity-50"
                          >
                            Mark Refunded
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOrderLogs(o)}
                        className="min-h-[44px] flex-1 px-3 py-2 bg-slate-100 text-slate-800 rounded-xl text-xs font-bold"
                      >
                        View Details & Timeline
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ────────────────── TAB 2: BUNDLES & MARGINS ────────────────── */}
      {activeTab === "bundles" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveBundle}
            className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-black text-slate-900">
                {editingBundleId ? "Edit Bundle" : "Add New Bundle"}
              </h2>
              {editingBundleId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBundleId(null);
                    setBundleForm({
                      networkKey: "YELLO",
                      capacity: "",
                      name: "",
                      validity: "Non-Expiry",
                      costPrice: "",
                      sellingPrice: "",
                      active: true,
                      isPopular: false,
                    });
                  }}
                  className="min-h-[44px] px-3 py-1.5 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Network
                </label>
                <select
                  value={bundleForm.networkKey}
                  onChange={(e) => setBundleForm({ ...bundleForm, networkKey: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                >
                  {(networks.length > 0
                    ? networks
                    : [
                        { networkKey: "YELLO", name: "MTN" },
                        { networkKey: "mtn_xpress", name: "MTN XPRESS" },
                        { networkKey: "AT_PREMIUM", name: "AirtelTigo iShare" },
                        { networkKey: "AT_BIGTIME", name: "AirtelTigo Bigtime" },
                        { networkKey: "TELECEL", name: "Telecel" },
                      ]
                  ).map((n) => (
                    <option key={n.networkKey} value={n.networkKey}>
                      {n.name} ({n.networkKey})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Capacity (GB, string)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 1 or 2.5"
                  value={bundleForm.capacity}
                  onChange={(e) => setBundleForm({ ...bundleForm, capacity: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Display Name (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1 GB Non-Expiry"
                  value={bundleForm.name}
                  onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Validity
                </label>
                <input
                  type="text"
                  value={bundleForm.validity}
                  onChange={(e) => setBundleForm({ ...bundleForm, validity: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Cost Price (GH₵)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={bundleForm.costPrice}
                  onChange={(e) => setBundleForm({ ...bundleForm, costPrice: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Selling Price (GH₵)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={bundleForm.sellingPrice}
                  onChange={(e) => setBundleForm({ ...bundleForm, sellingPrice: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                <label className="min-h-[44px] flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bundleForm.active}
                    onChange={(e) => setBundleForm({ ...bundleForm, active: e.target.checked })}
                    className="w-5 h-5"
                  />
                  <span>Active (Visible)</span>
                </label>
                <label className="min-h-[44px] flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bundleForm.isPopular}
                    onChange={(e) => setBundleForm({ ...bundleForm, isPopular: e.target.checked })}
                    className="w-5 h-5"
                  />
                  <span>Popular Badge</span>
                </label>
                <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 font-bold">
                  Margin: GH₵ {Number.isFinite(formMargin) ? formMargin.toFixed(2) : "0.00"}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingBundle}
                className="min-h-[44px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs rounded-xl shadow-md disabled:opacity-50"
              >
                {savingBundle ? "Saving..." : editingBundleId ? "Update Bundle" : "Add Bundle"}
              </button>
            </div>
          </form>

          {loadingBundles ? (
            <div className="py-12 text-center bg-white rounded-3xl border border-slate-200">
              <div className="inline-block w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : bundles.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 text-center text-slate-500 border border-slate-200 text-xs">
              No bundles configured yet. Use the form above to add your bundles and real prices.
            </div>
          ) : (
            <>
              {/* Desktop Bundles Table */}
              <div className="hidden lg:block bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="px-4 py-3.5">Network</th>
                        <th className="px-4 py-3.5">Capacity</th>
                        <th className="px-4 py-3.5">Name / Validity</th>
                        <th className="px-4 py-3.5">Cost</th>
                        <th className="px-4 py-3.5">Selling</th>
                        <th className="px-4 py-3.5">Margin</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bundles.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3.5 font-bold">
                            {b.network}
                            <span className="block font-mono text-[10px] text-slate-400">
                              {b.networkKey}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-extrabold">{b.capacity} GB</td>
                          <td className="px-4 py-3.5">
                            <span className="font-semibold text-slate-800">{b.name}</span>
                            <span className="block text-[11px] text-slate-400">{b.validity}</span>
                          </td>
                          <td className="px-4 py-3.5 font-mono">GH₵ {b.costPrice.toFixed(2)}</td>
                          <td className="px-4 py-3.5 font-mono font-bold text-blue-700">
                            GH₵ {b.sellingPrice.toFixed(2)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`font-bold ${
                                b.marginGhs >= 0 ? "text-emerald-700" : "text-red-600"
                              }`}
                            >
                              GH₵ {b.marginGhs.toFixed(2)} ({b.marginPct}%)
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                                b.active
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {b.active ? "Active" : "Hidden"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => startEditBundle(b)}
                              className="min-h-[36px] px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBundleActive(b)}
                              className="min-h-[36px] px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-lg"
                            >
                              {b.active ? "Hide" : "Show"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBundle(b.id)}
                              className="min-h-[36px] px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Bundles Stacked Cards */}
              <div className="lg:hidden space-y-3">
                {bundles.map((b) => (
                  <div
                    key={b.id}
                    className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-slate-900 text-sm">
                          {b.network} • {b.capacity} GB
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          {b.networkKey} • {b.validity}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                          b.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {b.active ? "Active" : "Hidden"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Cost</span>
                        <span className="font-bold">GH₵ {b.costPrice.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Sell</span>
                        <span className="font-bold text-blue-700">GH₵ {b.sellingPrice.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Margin</span>
                        <span className={`font-bold ${b.marginGhs >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                          GH₵ {b.marginGhs.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => startEditBundle(b)}
                        className="min-h-[44px] flex-1 bg-slate-100 font-bold rounded-xl"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBundleActive(b)}
                        className="min-h-[44px] flex-1 bg-amber-100 text-amber-900 font-bold rounded-xl"
                      >
                        {b.active ? "Hide" : "Show"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBundle(b.id)}
                        className="min-h-[44px] flex-1 bg-red-50 text-red-700 font-bold rounded-xl"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ────────────────── TAB 3: PROVIDER TOOLS ────────────────── */}
      {activeTab === "provider" && (
        <div className="space-y-6">
          {loadingProvider || !providerData ? (
            <div className="py-16 text-center bg-white rounded-3xl border border-slate-200">
              <div className="inline-block w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {/* Wallet Balance & Alerts */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  className={`rounded-3xl p-5 border shadow-sm space-y-2 ${
                    providerData.providerState.isLowBalance
                      ? "bg-red-50 border-red-300"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      DataflowGH Wallet Balance
                    </span>
                    <div className="flex items-center gap-2">
                      {providerData.providerState.isLowBalance && (
                        <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-red-600 text-white">
                          Low Balance Warning
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleRefreshBalance}
                        disabled={refreshingBalance || !providerData.capabilities.balanceEndpointConfigured}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold disabled:opacity-50"
                      >
                        {refreshingBalance ? "Syncing..." : "↻ Refresh"}
                      </button>
                    </div>
                  </div>
                  <div className="text-3xl font-black text-slate-900">
                    {providerData.providerState.walletBalanceGhs !== null
                      ? `GH₵ ${providerData.providerState.walletBalanceGhs.toFixed(2)}`
                      : "Not synced yet"}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Alert threshold: GH₵ {providerData.providerState.lowBalanceThresholdGhs.toFixed(2)} •{" "}
                    {providerData.providerState.lastBalanceUpdateAt
                      ? `Updated ${formatGhanaDateTime(providerData.providerState.lastBalanceUpdateAt)}`
                      : "Fetched from DataflowGH GET /balance"}
                  </p>
                </div>

                {/* Provider Status & Endpoints */}
                <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-2.5 text-xs">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                    Provider Status & Endpoints
                  </span>
                  {providerData.providerState.alertMessage && (
                    <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-xl font-semibold">
                      Alert: {providerData.providerState.alertMessage}
                    </div>
                  )}
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Active Provider / Key</span>
                    <span className="font-mono font-bold text-slate-800">
                      {providerData.providerConfig?.providerName || "unknown"} ({providerData.providerConfig?.maskedApiKey || "—"})
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">GET /balance & /products</span>
                    {providerData.capabilities.balanceEndpointConfigured ? (
                      <span className="font-bold text-emerald-700">Active (Bearer Auth)</span>
                    ) : (
                      <span className="font-bold text-amber-700">Not supported</span>
                    )}
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">GET /orders/&#123;reference&#125;</span>
                    {providerData.capabilities.statusPollingConfigured ? (
                      <span className="font-bold text-emerald-700">Auto-polling Active</span>
                    ) : (
                      <span className="font-bold text-amber-700">Not supported</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 pt-1">
                    DataflowGH polls status via <code className="font-mono">GET /orders/&#123;ref&#125;</code> and automatically refunds failed orders to your DataflowGH wallet.
                  </p>
                </div>
              </div>

              {/* mNotify SMS Diagnostics & Test */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                      mNotify SMS Notifications
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sender ID is case-sensitive and must match an approved Sender ID under the mNotify account for your API key.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`px-2.5 py-1 rounded-full font-bold ${
                        providerData.mnotifyStatus?.configured
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {providerData.mnotifyStatus?.configured
                        ? `Key Configured (${providerData.mnotifyStatus.maskedApiKey})`
                        : "MNOTIFY_API_KEY Missing"}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-mono font-bold">
                      Active Sender: {providerData.mnotifyStatus?.sender || "MashaHub"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleSmsEnabled(!(providerData.mnotifyStatus?.enabled !== false))
                      }
                      disabled={savingSenderId}
                      className={`min-h-[36px] px-3 py-1 rounded-full font-bold transition-colors ${
                        providerData.mnotifyStatus?.enabled !== false
                          ? "bg-emerald-600 text-white hover:bg-emerald-700"
                          : "bg-amber-500 text-white hover:bg-amber-600"
                      }`}
                    >
                      {providerData.mnotifyStatus?.enabled !== false
                        ? "SMS Active (Click to Pause)"
                        : "SMS Paused (Click to Resume)"}
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                  <div className="font-bold text-slate-700">
                    Clean Anti-Spam Order SMS Templates (for mNotify compliance review):
                  </div>
                  <div className="font-mono">
                    Purchase: {providerData.mnotifyStatus?.sender || "MASHUB"}: Order [REF] for [BUNDLE] has been received and is now processing.
                  </div>
                  <div className="font-mono">
                    Delivery: {providerData.mnotifyStatus?.sender || "MASHUB"}: Order [REF] for [BUNDLE] has been completed. Thank you for your patronage.
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={11}
                    value={senderIdInput}
                    onChange={(e) => setSenderIdInput(e.target.value)}
                    placeholder="Approved Sender ID (max 11 chars, exact casing)"
                    className="flex-1 px-4 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveSenderId(false)}
                    disabled={savingSenderId || !providerData.mnotifyStatus?.configured}
                    className="min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-colors disabled:opacity-50 shrink-0"
                  >
                    {savingSenderId ? "Checking..." : "Save Sender ID"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSenderId(true)}
                    disabled={savingSenderId || !providerData.mnotifyStatus?.configured}
                    className="min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-colors disabled:opacity-50 shrink-0"
                  >
                    Check Status
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="tel"
                    value={testSmsPhone}
                    onChange={(e) => setTestSmsPhone(e.target.value)}
                    placeholder="Test phone e.g. 0241234567"
                    className="flex-1 px-4 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSendTestSms}
                    disabled={sendingTestSms || !providerData.mnotifyStatus?.configured}
                    className="min-h-[44px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold rounded-xl transition-colors disabled:opacity-50 shrink-0"
                  >
                    {sendingTestSms ? "Sending..." : "Send Test SMS"}
                  </button>
                </div>
              </div>

              {/* DataflowGH Catalog & Wholesale Cost Sync */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                      DataflowGH Catalog & Wholesale Sync
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sync product codes and wholesale prices from DataflowGH <code className="font-mono">GET /products</code> (deactivates unsupported bundles; new sizes import inactive until you set selling prices).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSyncProducts}
                    disabled={syncingProducts || !providerData.capabilities.productsSyncConfigured}
                    className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-colors disabled:opacity-50 shrink-0"
                  >
                    {syncingProducts ? "Syncing Catalog..." : "Sync Products & Costs"}
                  </button>
                </div>

                {providerData.providerProducts && providerData.providerProducts.length > 0 && (
                  <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px] sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">Network</th>
                          <th className="px-3 py-2">Bundle</th>
                          <th className="px-3 py-2 text-right">Wholesale Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {providerData.providerProducts.map((p) => (
                          <tr key={p.code}>
                            <td className="px-3 py-1.5 font-mono font-bold text-slate-800">{p.code}</td>
                            <td className="px-3 py-1.5 text-slate-600">{p.network || p.networkKey || "—"}</td>
                            <td className="px-3 py-1.5 text-slate-700">{p.name}</td>
                            <td className="px-3 py-1.5 text-right font-bold text-slate-900">
                              GH₵ {p.price.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Rate-Limit Usage */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                    Rate-Limit Usage
                  </h2>
                  <button
                    type="button"
                    onClick={fetchProviderTools}
                    className="min-h-[44px] px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-200 hover:bg-slate-50"
                  >
                    ↻ Refresh
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {[
                    { label: "Overall / Min", ...providerData.rateLimitUsage.minute },
                    { label: "Overall / Hour", ...providerData.rateLimitUsage.hour },
                    { label: "Overall / Day", ...providerData.rateLimitUsage.day },
                  ].map((item) => {
                    const pct = Math.min(100, Math.round((item.used / item.limit) * 100));
                    return (
                      <div key={item.label} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex justify-between font-bold">
                          <span>{item.label}</span>
                          <span>{item.used} / {item.limit}</span>
                        </div>
                        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {providerData.rateLimitUsage.endpointsPerMinute.map((ep) => (
                    <div key={ep.endpoint} className="p-3 rounded-2xl border border-slate-200 flex justify-between">
                      <span className="font-mono font-bold text-slate-700">{ep.endpoint}</span>
                      <span className="font-black text-slate-900">{ep.used}/{ep.limit}/m</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Support Reports, Failed & Pending Attention Orders */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Support Reports & Attention Orders ({providerData.attentionOrders.length})
                </h2>

                {providerData.attentionOrders.length === 0 ? (
                  <p className="text-xs text-slate-500">No support reports or failed orders right now.</p>
                ) : (
                  <div className="space-y-2.5">
                    {providerData.attentionOrders.map((o) => {
                      const badge = getOrderStatusBadge(o);
                      const hasOpenSupport = Boolean(o.supportReported) && !o.supportResolvedAt;
                      return (
                      <div
                        key={o.reference}
                        className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">{o.reference}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                              {o.isStuck ? "PENDING (STUCK)" : badge.label}
                            </span>
                            {hasOpenSupport && (
                              <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold">
                                SUPPORT REPORT
                              </span>
                            )}
                            {o.customerRefundStatus === "REQUESTED" && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                REFUND REQUESTED
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600">
                            {o.network} • {o.bundle} • {o.recipientPhone} • GH₵ {o.amountGhs.toFixed(2)}
                          </p>
                          {hasOpenSupport && (
                            <p className="text-amber-900 font-semibold">
                              Customer Report: {o.supportMessage || "Bundle not received"}
                            </p>
                          )}
                          {o.flagReason && !hasOpenSupport && (
                            <p className="text-red-700 font-semibold">{o.flagReason}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {isRefundApprovalPending(o) && (
                            <>
                              <button
                                type="button"
                                onClick={() => runOrderAction(o.reference, "refund_customer")}
                                disabled={actionBusyId === `${o.reference}:refund_customer`}
                                className="min-h-[44px] px-3.5 py-2 bg-red-600 text-white rounded-xl font-bold disabled:opacity-50"
                              >
                                Approve Refund
                              </button>
                              <button
                                type="button"
                                onClick={() => runOrderAction(o.reference, "mark_customer_refunded")}
                                disabled={actionBusyId === `${o.reference}:mark_customer_refunded`}
                                className="min-h-[44px] px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-bold disabled:opacity-50"
                              >
                                Mark Refunded
                              </button>
                            </>
                          )}
                          {o.status === "DELIVERING" && o.providerReference && (
                            <button
                              type="button"
                              onClick={() => runOrderAction(o.reference, "check_status")}
                              disabled={actionBusyId === `${o.reference}:check_status`}
                              className="min-h-[44px] px-3.5 py-2 bg-blue-600 text-white rounded-xl font-bold disabled:opacity-50"
                            >
                              Check Status
                            </button>
                          )}
                          {Boolean(o.paidAt) &&
                            (o.status === "QUEUED" ||
                              (o.status === "FAILED" && (!o.providerReference || o.providerStatus === "FAILED"))) && (
                              <button
                                type="button"
                                onClick={() => runOrderAction(o.reference, "retry_fulfillment")}
                                disabled={actionBusyId === `${o.reference}:retry_fulfillment`}
                                className="min-h-[44px] px-3.5 py-2 bg-amber-600 text-white rounded-xl font-bold disabled:opacity-50"
                              >
                                Retry Delivery
                              </button>
                            )}
                          {hasOpenSupport && (
                            <button
                              type="button"
                              onClick={() => runOrderAction(o.reference, "resolve_support")}
                              disabled={actionBusyId === `${o.reference}:resolve_support`}
                              className="min-h-[44px] px-3.5 py-2 bg-emerald-600 text-white rounded-xl font-bold disabled:opacity-50"
                            >
                              Mark Support Resolved
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrderLogs(o);
                              setActiveTab("orders");
                            }}
                            className="min-h-[44px] px-3.5 py-2 bg-slate-200 text-slate-800 rounded-xl font-bold"
                          >
                            Inspect
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Masked Provider Call Log */}
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Masked Provider Call Log
                </h2>

                {providerData.callLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No provider API calls recorded yet.</p>
                ) : (
                  <>
                    <div className="hidden lg:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-3">Time</th>
                            <th className="px-3 py-3">Endpoint</th>
                            <th className="px-3 py-3">Order</th>
                            <th className="px-3 py-3">Phone (Masked)</th>
                            <th className="px-3 py-3">API Key</th>
                            <th className="px-3 py-3">HTTP</th>
                            <th className="px-3 py-3">Status / Message</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {providerData.callLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                                {formatGhanaShortDateTime(log.createdAt)}
                              </td>
                              <td className="px-3 py-2.5 font-mono font-bold">{log.endpoint}</td>
                              <td className="px-3 py-2.5 font-mono">{log.orderReference || "—"}</td>
                              <td className="px-3 py-2.5 font-mono">{log.maskedPhone || "—"}</td>
                              <td className="px-3 py-2.5 font-mono text-slate-500">{log.maskedApiKey}</td>
                              <td className="px-3 py-2.5 font-bold">{log.httpStatus}</td>
                              <td className="px-3 py-2.5">
                                <span className={log.success ? "text-emerald-700 font-semibold" : "text-red-700 font-semibold"}>
                                  {log.internalError || log.providerStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="lg:hidden space-y-2.5">
                      {providerData.callLogs.map((log) => (
                        <div key={log.id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                          <div className="flex justify-between font-bold">
                            <span className="font-mono">{log.endpoint}</span>
                            <span>HTTP {log.httpStatus}</span>
                          </div>
                          <div className="text-slate-500 font-mono text-[11px]">
                            {formatGhanaShortDateTime(log.createdAt)} • Phone: {log.maskedPhone || "—"} • Key: {log.maskedApiKey}
                          </div>
                          <div className={log.success ? "text-emerald-700 font-semibold" : "text-red-700 font-semibold"}>
                            {log.internalError || log.providerStatus}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Order Inspector Modal */}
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
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Recipient:</span>
                <span className="font-mono font-bold">{selectedOrderLogs.recipientPhone}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Network / Bundle:</span>
                <span className="font-bold">{selectedOrderLogs.network} — {selectedOrderLogs.bundle}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Provider Order #:</span>
                <span className="font-mono font-bold">{selectedOrderLogs.providerOrderNumber || "N/A"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Provider Ref:</span>
                <span className="font-mono">{selectedOrderLogs.providerReference || "N/A"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer Refund:</span>
                <span className="font-bold">{selectedOrderLogs.customerRefundStatus ?? "NONE"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Provider Refund:</span>
                <span className="font-bold">{selectedOrderLogs.providerRefundStatus ?? "NONE"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Order Created (GMT):</span>
                <span className="font-bold">{formatGhanaDateTime(selectedOrderLogs.createdAt)}</span>
              </div>
              {selectedOrderLogs.paidAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Paid At (GMT):</span>
                  <span className="font-bold">{formatGhanaDateTime(selectedOrderLogs.paidAt)}</span>
                </div>
              )}
              {selectedOrderLogs.fulfilledAt && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Delivered At (GMT):</span>
                  <span className="font-bold">{formatGhanaDateTime(selectedOrderLogs.fulfilledAt)}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Purchase SMS:</span>
                <span className="font-bold">
                  {selectedOrderLogs.purchaseSmsSentAt
                    ? `Sent (${formatGhanaDateTime(selectedOrderLogs.purchaseSmsSentAt)})`
                    : "Not sent"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Delivery SMS:</span>
                <span className="font-bold">
                  {selectedOrderLogs.deliverySmsSentAt
                    ? `Sent (${formatGhanaDateTime(selectedOrderLogs.deliverySmsSentAt)})`
                    : "Not sent"}
                </span>
              </div>
              {selectedOrderLogs.supportReported && (
                <div
                  className={`p-3.5 rounded-2xl border space-y-2 ${
                    selectedOrderLogs.supportResolvedAt
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-amber-50 border-amber-200 text-amber-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold uppercase text-[11px]">
                      {selectedOrderLogs.supportResolvedAt
                        ? "Customer Support Report (Resolved ✓)"
                        : "Customer Support Report (Open)"}
                    </span>
                    {selectedOrderLogs.supportReportedAt && (
                      <span className="text-[10px]">
                        {formatGhanaDateTime(selectedOrderLogs.supportReportedAt)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs">
                    {selectedOrderLogs.supportMessage ||
                      "Customer reported bundle has not been received."}
                  </p>
                  <p className="text-[11px] font-mono">
                    Customer Payer Phone: {selectedOrderLogs.customerPhone}
                  </p>
                  {!selectedOrderLogs.supportResolvedAt && (
                    <button
                      type="button"
                      onClick={() => runOrderAction(selectedOrderLogs.reference, "resolve_support")}
                      disabled={actionBusyId === `${selectedOrderLogs.reference}:resolve_support`}
                      className="min-h-[44px] w-full px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      Mark Support Issue Resolved
                    </button>
                  )}
                </div>
              )}
              {selectedOrderLogs.failureReason && (
                <div className="p-3 bg-red-50 text-red-700 rounded-xl font-medium">
                  Internal Error: {selectedOrderLogs.failureReason}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedOrderLogs.status === "DELIVERING" && selectedOrderLogs.providerReference && (
                <button
                  type="button"
                  onClick={() => runOrderAction(selectedOrderLogs.reference, "check_status")}
                  disabled={actionBusyId === `${selectedOrderLogs.reference}:check_status`}
                  className="min-h-[44px] flex-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  Check Provider Status
                </button>
              )}
              {Boolean(selectedOrderLogs.paidAt) &&
                (selectedOrderLogs.status === "QUEUED" ||
                  (selectedOrderLogs.status === "FAILED" &&
                    (!selectedOrderLogs.providerReference || selectedOrderLogs.providerStatus === "FAILED"))) && (
                  <button
                    type="button"
                    onClick={() => runOrderAction(selectedOrderLogs.reference, "retry_fulfillment")}
                    disabled={actionBusyId === `${selectedOrderLogs.reference}:retry_fulfillment`}
                    className="min-h-[44px] flex-1 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                  >
                    Retry Delivery
                  </button>
                )}
            </div>

            {isRefundApprovalPending(selectedOrderLogs) && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => runOrderAction(selectedOrderLogs.reference, "refund_customer")}
                  disabled={actionBusyId === `${selectedOrderLogs.reference}:refund_customer`}
                  className="min-h-[44px] flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  Approve Refund (Paystack)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runOrderAction(selectedOrderLogs.reference, "mark_customer_refunded")
                  }
                  disabled={
                    actionBusyId === `${selectedOrderLogs.reference}:mark_customer_refunded`
                  }
                  className="min-h-[44px] flex-1 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  Mark Manual Refunded
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => runOrderAction(selectedOrderLogs.reference, "resend_purchase_sms")}
                disabled={actionBusyId === `${selectedOrderLogs.reference}:resend_purchase_sms`}
                className="min-h-[44px] flex-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                Resend Purchase SMS
              </button>
              <button
                type="button"
                onClick={() => runOrderAction(selectedOrderLogs.reference, "resend_delivery_sms")}
                disabled={actionBusyId === `${selectedOrderLogs.reference}:resend_delivery_sms`}
                className="min-h-[44px] flex-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                Resend Delivery SMS
              </button>
            </div>

            {selectedOrderLogs.logs && selectedOrderLogs.logs.length > 0 && (
              <div className="space-y-2 pt-1">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Order Event Timeline
                </h4>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {selectedOrderLogs.logs.map((entry, idx) => (
                    <div
                      key={`${entry.createdAt}-${idx}`}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px]"
                    >
                      <div className="flex justify-between gap-2 font-bold text-slate-800">
                        <span className="font-mono">{entry.event}</span>
                        <span className="text-slate-400 font-normal shrink-0">
                          {formatGhanaShortDateTime(entry.createdAt)} GMT
                        </span>
                      </div>
                      <p className="text-slate-600 mt-0.5 break-words">{entry.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Link
                href={`/order/${selectedOrderLogs.reference}`}
                target="_blank"
                className="min-h-[44px] flex-1 flex items-center justify-center bg-blue-600 text-white rounded-xl text-xs font-bold"
              >
                Customer Tracking View
              </Link>
              <button
                type="button"
                onClick={() => setSelectedOrderLogs(null)}
                className="min-h-[44px] flex-1 bg-slate-900 text-white rounded-xl text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        title="Change Admin Password"
        endpoint="/api/admin/change-password"
        minPasswordLength={8}
        includeRecoveryPhone
      />
    </div>
  );
}
