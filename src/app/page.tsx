"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { detectNetwork } from "@/lib/phone";

interface Bundle {
  id: number;
  code: string;
  name: string;
  volumeLabel: string;
  validity: string;
  priceGhs: number;
  priceFormatted: string;
  isPopular?: boolean;
}

const NETWORKS = [
  { code: "mtn", name: "MTN", label: "Yellow", color: "#FFCC00", tabClass: "network-tab-mtn" },
  { code: "telecel", name: "Telecel", label: "Vodafone", color: "#E60000", tabClass: "network-tab-telecel" },
  { code: "at", name: "AT", label: "AirtelTigo", color: "#005696", tabClass: "network-tab-at" },
];

export default function HomePage() {
  const router = useRouter();

  const [currentNetwork, setCurrentNetwork] = useState("mtn");
  const [phone, setPhone] = useState("");
  const [detectedNet, setDetectedNet] = useState<string | null>(null);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedBundle, setSelectedBundle] = useState<Bundle | null>(null);

  // Modal checkout state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sameAsRecipient, setSameAsRecipient] = useState(true);
  const [payerPhone, setPayerPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  // Load bundles whenever currentNetwork changes
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedBundle(null);

    fetch(`/api/bundles?network=${currentNetwork}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success && data.bundles) {
          setBundles(data.bundles);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentNetwork]);

  // Handle phone input changes & auto prefix detection
  const handlePhoneChange = (val: string) => {
    const raw = val.replace(/\D/g, "");
    setPhone(raw);

    const detected = detectNetwork(raw);
    setDetectedNet(detected);

    if (detected && detected !== currentNetwork) {
      setCurrentNetwork(detected);
    }
  };

  const handleStartCheckout = () => {
    if (!selectedBundle) {
      alert("Please choose a data bundle package.");
      return;
    }
    const clean = phone.replace(/\D/g, "");
    if (clean.length !== 10) {
      alert("Please enter a valid 10-digit Ghana mobile number (e.g. 0244123456).");
      return;
    }
    setCheckoutError("");
    setIsModalOpen(true);
  };

  const handleConfirmPurchase = async () => {
    const recipient = phone.replace(/\D/g, "");
    const payer = sameAsRecipient ? recipient : payerPhone.replace(/\D/g, "");

    if (payer.length !== 10) {
      setCheckoutError("Payment phone must be a 10-digit Ghana mobile number.");
      return;
    }

    setSubmitting(true);
    setCheckoutError("");

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundleId: selectedBundle?.id,
          customerPhone: payer,
          recipientPhone: recipient,
        }),
      });

      const data = await res.json();

      if (res.status === 429) {
        setCheckoutError(data.error || "Rate limit reached. Please wait a moment.");
        return;
      }

      if (data.success) {
        if (data.requiresRedirect && data.paymentUrl) {
          window.location.href = data.paymentUrl;
        } else {
          router.push(`/order/${data.orderReference}`);
        }
      } else {
        setCheckoutError(data.error || "Payment initialization failed.");
      }
    } catch {
      setCheckoutError("Network error. Please check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="px-4 py-4 space-y-4">
      {/* Promo Banner */}
      <div className="bg-gradient-to-r from-blue-700 to-indigo-800 rounded-2xl p-4 text-white shadow-lg relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full backdrop-blur-sm">
              Ghana Direct Telco Gateway
            </span>
            <span className="flex items-center gap-1.5 text-xs text-emerald-300 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              Instant Topup
            </span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight mt-1">Get Data Bundles Fast</h1>
          <p className="text-xs text-blue-100 mt-0.5">
            Non-expiry and monthly data delivered in seconds via Mobile Money.
          </p>
        </div>
        <div className="absolute -right-6 -bottom-8 w-32 h-32 bg-white/10 rounded-full blur-xl pointer-events-none" />
      </div>

      {/* Step 1: Recipient Phone */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between mb-2">
          <label htmlFor="phone" className="text-xs font-bold uppercase tracking-wider text-slate-500">
            1. Recipient Phone Number
          </label>
          {detectedNet && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              {detectedNet.toUpperCase()} Detected
            </span>
          )}
        </div>

        <div className="relative rounded-xl border border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <span className="text-lg">🇬🇭</span>
            <span className="ml-2 text-sm font-semibold text-slate-400">+233</span>
          </div>
          <input
            id="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={10}
            placeholder="024 412 3456"
            value={phone}
            onChange={(e) => handlePhoneChange(e.target.value)}
            className="block w-full pl-24 pr-4 py-3 rounded-xl text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
        </div>
        <p className="text-[11px] text-slate-400 mt-1.5 font-medium">
          Auto-detects network (MTN: 024, 055 • Telecel: 020, 050 • AT: 027, 026)
        </p>
      </div>

      {/* Step 2: Network Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            2. Select Network
          </span>
          <span className="text-[11px] text-slate-400 font-medium">All Ghana Networks</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {NETWORKS.map((net) => {
            const isActive = currentNetwork === net.code;
            return (
              <button
                key={net.code}
                type="button"
                onClick={() => setCurrentNetwork(net.code)}
                className={`py-3 px-2 rounded-2xl border-2 border-slate-200 bg-white flex flex-col items-center justify-center transition-all duration-200 active:scale-95 ${
                  isActive ? `active ${net.tabClass}` : ""
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full mb-1 border"
                  style={{ backgroundColor: net.color }}
                />
                <span className="text-xs font-extrabold tracking-tight text-slate-900">
                  {net.name}
                </span>
                <span className="text-[9px] font-medium text-slate-500">{net.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 3: Bundle Packages */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            3. Choose Data Package
          </span>
          <span className="text-[11px] text-blue-600 font-semibold">Live prices</span>
        </div>

        {loading ? (
          <div className="py-10 text-center">
            <div className="inline-block w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-500 font-medium mt-2">Loading bundle prices...</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {bundles.map((b) => {
              const isSelected = selectedBundle?.id === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBundle(b)}
                  className={`bundle-card border rounded-2xl p-4 bg-white relative cursor-pointer shadow-sm hover:shadow-md ${
                    isSelected ? "selected ring-2 ring-blue-600" : "border-slate-200"
                  }`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <span className="text-xl font-extrabold text-slate-900 tracking-tight">
                        {b.volumeLabel}
                      </span>
                      <p className="text-xs text-slate-500 font-medium">{b.validity}</p>
                    </div>
                    {b.isPopular && (
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-base font-bold text-slate-900">{b.priceFormatted}</span>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors ${
                        isSelected
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {isSelected ? "Selected" : "Select"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Trust Badges */}
      <div className="bg-slate-100/80 rounded-2xl p-4 text-center border border-slate-200 text-xs text-slate-600 space-y-2">
        <div className="flex items-center justify-center gap-3 font-semibold text-slate-700">
          <span>🟡 MTN MoMo</span>
          <span>🔴 Telecel Cash</span>
          <span>🔵 AT Money</span>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Pay securely with your mobile money wallet. Data is credited directly to the recipient handset.
        </p>
      </div>

      {/* Sticky Bottom Bar on Mobile */}
      {selectedBundle && (
        <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3 shadow-2xl">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-900 truncate">
                {currentNetwork.toUpperCase()} • {selectedBundle.volumeLabel}
              </p>
              <p className="text-lg font-black text-blue-700">{selectedBundle.priceFormatted}</p>
            </div>
            <button
              type="button"
              onClick={handleStartCheckout}
              className="flex-1 max-w-[200px] h-12 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-lg shadow-blue-500/30 flex items-center justify-center gap-2 transition-all"
            >
              <span>Buy Bundle</span>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Checkout Bottom Sheet / Modal */}
      {isModalOpen && selectedBundle && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  GH
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">Confirm Data Purchase</h3>
                  <p className="text-xs text-slate-500">Ghana Mobile Money Checkout</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            {/* Summary */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Network:</span>
                <span className="font-bold text-slate-900">{currentNetwork.toUpperCase()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Package:</span>
                <span className="font-bold text-slate-900">{selectedBundle.name}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Recipient:</span>
                <span className="font-bold text-slate-900 font-mono">{phone}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex justify-between text-sm font-extrabold text-slate-900">
                <span>Total Payable:</span>
                <span className="text-blue-700">{selectedBundle.priceFormatted}</span>
              </div>
            </div>

            {/* Payer Phone */}
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameAsRecipient}
                  onChange={(e) => setSameAsRecipient(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                />
                <span>MoMo wallet is the same as recipient number</span>
              </label>

              {!sameAsRecipient && (
                <div>
                  <label htmlFor="payerPhone" className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    MoMo Wallet Number (Payer)
                  </label>
                  <input
                    id="payerPhone"
                    type="tel"
                    maxLength={10}
                    placeholder="024 412 3456"
                    value={payerPhone}
                    onChange={(e) => setPayerPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            {/* MoMo Prompt Tip */}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2.5">
              <span className="text-base">📲</span>
              <p className="leading-relaxed">
                <strong>MoMo Prompt:</strong> You will receive a debit authorization prompt on your phone.
                Enter your PIN to complete data delivery.
              </p>
            </div>

            {checkoutError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-semibold">
                {checkoutError}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmPurchase}
              className="w-full h-12 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {submitting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <span>Authorize MoMo Payment</span>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
