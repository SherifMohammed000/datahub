"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { detectNetwork, isNetworkFamilyMatch } from "@/lib/phone";
import { DEFAULT_NETWORKS } from "@/lib/catalog";

interface NetworkOption {
  code: string;
  networkKey: string;
  name: string;
  tagline: string;
  primaryColor: string;
  requiresVerify?: boolean;
}

interface Bundle {
  id: string | number;
  code: string;
  networkKey: string;
  name: string;
  capacity: string;
  volumeLabel: string;
  validity: string;
  priceGhs: number;
  priceFormatted: string;
  isPopular?: boolean;
}

interface CurrentUser {
  id: string;
  name: string;
  email: string;
}

export default function HomePage() {
  const router = useRouter();

  const [networks, setNetworks] = useState<NetworkOption[]>(DEFAULT_NETWORKS);
  const [currentNetwork, setCurrentNetwork] = useState("YELLO");
  const [phone, setPhone] = useState("");
  const [detectedNet, setDetectedNet] = useState<string | null>(null);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedBundle, setSelectedBundle] = useState<Bundle | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  // Modal checkout state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sameAsRecipient, setSameAsRecipient] = useState(true);
  const [payerPhone, setPayerPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  const activeNetworkObj =
    networks.find((n) => n.networkKey === currentNetwork) || networks[0];

  // Check user session & networks
  useEffect(() => {
    fetch("/api/user/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});

    fetch("/api/networks")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.networks) && data.networks.length > 0) {
          setNetworks(data.networks);
        }
      })
      .catch(() => {});
  }, []);

  // Load bundles whenever currentNetwork changes
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedBundle(null);

    fetch(`/api/bundles?network=${encodeURIComponent(currentNetwork)}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success && Array.isArray(data.bundles)) {
          setBundles(data.bundles);
        } else if (active) {
          setBundles([]);
        }
      })
      .catch(() => {
        if (active) setBundles([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentNetwork]);

  // Handle phone input changes & smart family-preserving prefix detection
  const handlePhoneChange = (val: string) => {
    const raw = val.replace(/\D/g, "");
    setPhone(raw);

    const detected = detectNetwork(raw);
    setDetectedNet(detected);

    if (detected && !isNetworkFamilyMatch(currentNetwork, detected)) {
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
        setCheckoutError(data.error || "Too many attempts. Please wait a minute before trying again.");
        return;
      }

      if (data.success) {
        if (data.requiresRedirect && data.paymentUrl) {
          window.location.href = data.paymentUrl;
        } else {
          router.push(`/order/${data.orderReference}`);
        }
      } else {
        setCheckoutError(data.error || "Could not start your order. Please try again.");
      }
    } catch {
      setCheckoutError("Network error. Please check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-12 overflow-x-hidden">
      {/* LANDING PAGE HERO SECTION */}
      <section className="text-center py-4 sm:py-10 space-y-4 max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold shadow-sm">
          <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
          <span>Ghana Direct Telco Topup Rail • MTN, AirtelTigo, Telecel</span>
        </div>

        <h1 className="text-2xl sm:text-5xl font-black text-slate-900 tracking-tight leading-tight">
          Buy Ghana Mobile Data in Seconds.
        </h1>

        <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
          <strong>Purchase data directly as a guest</strong> with instant Mobile Money authorization — or <strong>sign up optionally</strong> to store all purchases in your account and track deliveries live.
        </p>

        {/* Hero CTAs */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a
            href="#buy-section"
            className="min-h-[44px] px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm shadow-xl shadow-blue-500/25 transition-all flex items-center gap-2"
          >
            <span>Purchase Data Directly</span>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </a>

          {currentUser ? (
            <Link
              href="/dashboard"
              className="min-h-[44px] px-6 py-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-extrabold text-sm shadow-sm transition-all flex items-center gap-2"
            >
              <span>View My Dashboard</span>
              <span>→</span>
            </Link>
          ) : (
            <Link
              href="/signup"
              className="min-h-[44px] px-6 py-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-extrabold text-sm shadow-sm transition-all flex items-center gap-2"
            >
              <span>Create Free Account</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase">Optional</span>
            </Link>
          )}
        </div>

        {/* User Account State Indicator */}
        <div className="pt-2">
          {currentUser ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <span>👤 Signed in as <strong>{currentUser.name}</strong></span>
              <span>•</span>
              <span className="text-emerald-700">Orders saved to your account</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs text-slate-500">
              <span>⚡ Direct purchase mode active. No sign up or password required.</span>
            </div>
          )}
        </div>
      </section>

      {/* DIRECT PURCHASE SECTION */}
      <section id="buy-section" className="scroll-mt-20">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          {/* LEFT COLUMN */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            {/* Step 1: Recipient Phone */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="phone" className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  1. Recipient Phone Number
                </label>
                {detectedNet && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                    Prefix Matched
                  </span>
                )}
              </div>

              <div className="relative rounded-2xl border border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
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
                  className="block w-full min-h-[48px] pl-24 pr-4 py-3 rounded-2xl text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                />
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                MTN: 024, 054, 055, 059 • Telecel: 020, 050 • AT: 026, 027, 056, 057
              </p>
            </div>

            {/* Step 2: 5-Network Selector */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Select Network
                </span>
                <span className="text-[11px] text-slate-400 font-medium">5 Packages</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {networks.map((net) => {
                  const isActive = currentNetwork === net.networkKey;
                  return (
                    <button
                      key={net.networkKey}
                      type="button"
                      onClick={() => setCurrentNetwork(net.networkKey)}
                      className={`min-h-[56px] py-2.5 px-2.5 rounded-2xl border-2 border-slate-200 bg-white flex flex-col items-center justify-center text-center transition-all duration-200 active:scale-95 network-tab-${net.networkKey} ${
                        isActive ? "active" : "hover:border-slate-300"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full mb-1 border"
                        style={{ backgroundColor: net.primaryColor }}
                      />
                      <span className="text-xs font-extrabold tracking-tight leading-tight">
                        {net.name}
                      </span>
                      <span className={`text-[10px] font-medium leading-tight mt-0.5 ${isActive ? "opacity-80" : "text-slate-500"}`}>
                        {net.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(currentNetwork === "YELLO" || currentNetwork === "mtn_xpress") && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                  MTN numbers are verified before payment to prevent failed deliveries.
                </p>
              )}
            </div>

            {/* Desktop Sidebar Checkout Summary Card */}
            {selectedBundle && (
              <div className="hidden lg:block bg-blue-50/70 border border-blue-200 rounded-3xl p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                    Ready to Checkout
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                    {activeNetworkObj?.name}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Package:</span>
                    <span className="font-bold text-slate-900">{selectedBundle.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Validity:</span>
                    <span className="font-semibold text-slate-800">{selectedBundle.validity}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Recipient:</span>
                    <span className="font-bold font-mono text-slate-900">{phone || "Enter phone number"}</span>
                  </div>
                  <div className="border-t border-blue-200 pt-2 flex justify-between items-center text-sm font-black text-slate-900">
                    <span>Total:</span>
                    <span className="text-lg text-blue-700">{selectedBundle.priceFormatted}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleStartCheckout}
                  className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all"
                >
                  <span>Proceed to Pay</span>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </button>
              </div>
            )}

            {/* Payment Method Badges */}
            <div className="bg-white rounded-3xl p-4 text-center border border-slate-200 text-xs text-slate-600 space-y-2">
              <div className="flex flex-wrap items-center justify-center gap-3 font-semibold text-slate-700">
                <span>🟡 MTN MoMo</span>
                <span>🔴 Telecel Cash</span>
                <span>🔵 AT Money</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Automated USSD approval prompt pushed directly to your phone.
              </p>
            </div>
          </div>

          {/* RIGHT COLUMN (Bundle Packages Grid) */}
          <div className="lg:col-span-8 space-y-4 mt-6 lg:mt-0">
            <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="w-4 h-4 rounded-full border shadow-sm shrink-0"
                  style={{ backgroundColor: activeNetworkObj?.primaryColor }}
                />
                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900">
                    {activeNetworkObj?.name} Data Plans
                  </h2>
                  <p className="text-xs text-slate-500">
                    Choose your volume bundle below to recharge immediately
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  ● Live Pricing
                </span>
              </div>
            </div>

            {loading ? (
              <div className="py-20 text-center bg-white rounded-3xl border border-slate-200">
                <div className="inline-block w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-500 font-medium mt-3">Fetching live bundle packages...</p>
              </div>
            ) : bundles.length === 0 ? (
              <div className="py-16 px-4 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
                <p className="text-sm font-extrabold text-slate-800">
                  No bundles available for {activeNetworkObj?.name} yet
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Data packages for this network will appear once configured by the store administrator.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {bundles.map((b) => {
                  const isSelected = selectedBundle?.id === b.id;
                  return (
                    <div
                      key={String(b.id)}
                      onClick={() => setSelectedBundle(b)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") setSelectedBundle(b);
                      }}
                      className={`bundle-card border rounded-3xl p-3.5 sm:p-5 bg-white relative cursor-pointer shadow-sm hover:shadow-md transition-all flex flex-col justify-between ${
                        isSelected
                          ? "selected ring-2 ring-blue-600 border-blue-600 bg-blue-50/50"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-1 mb-3">
                        <div className="min-w-0">
                          <span className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight block">
                            {b.volumeLabel}
                          </span>
                          <p className="text-[11px] sm:text-xs text-slate-500 font-semibold mt-0.5 truncate">
                            {b.validity}
                          </p>
                        </div>
                        {b.isPopular && (
                          <span className="bg-amber-100 text-amber-800 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                            Popular
                          </span>
                        )}
                      </div>

                      <div className="mt-2 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-sm sm:text-lg font-black text-slate-900">
                          {b.priceFormatted}
                        </span>
                        <span
                          className={`min-h-[36px] inline-flex items-center text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-xl transition-colors ${
                            isSelected
                              ? "bg-blue-600 text-white shadow-sm"
                              : "bg-slate-100 text-slate-700"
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
        </div>
      </section>

      {/* COMPARISON SECTION */}
      <section className="bg-white rounded-3xl p-5 sm:p-10 border border-slate-200 shadow-sm space-y-6">
        <div className="text-center space-y-2 max-w-xl mx-auto">
          <h2 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Designed for Speed and Convenience
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Check out in seconds as a guest or keep every purchase organized in your personal account.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="p-5 sm:p-6 rounded-3xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-bold text-lg shrink-0">
                ⚡
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-base">Direct Guest Purchase</h3>
                <p className="text-xs text-slate-500">Instant checkout without creating an account</p>
              </div>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 font-medium">
              <li className="flex items-center gap-2"><span className="text-emerald-600 font-bold">✓</span> No password or sign-up needed</li>
              <li className="flex items-center gap-2"><span className="text-emerald-600 font-bold">✓</span> Direct Mobile Money approval</li>
              <li className="flex items-center gap-2"><span className="text-emerald-600 font-bold">✓</span> Live delivery status tracking link</li>
            </ul>
            <a
              href="#buy-section"
              className="min-h-[44px] inline-flex items-center text-xs font-bold px-4 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors"
            >
              Buy Directly Now →
            </a>
          </div>

          <div className="p-5 sm:p-6 rounded-3xl bg-blue-50/60 border border-blue-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                🛡️
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-slate-900 text-base">Registered Account</h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white uppercase">Free</span>
                </div>
                <p className="text-xs text-slate-500">Full purchase tracking & history</p>
              </div>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 font-medium">
              <li className="flex items-center gap-2"><span className="text-blue-600 font-bold">✓</span> All purchases stored in your account</li>
              <li className="flex items-center gap-2"><span className="text-blue-600 font-bold">✓</span> Track deliveries and refund statuses</li>
              <li className="flex items-center gap-2"><span className="text-blue-600 font-bold">✓</span> 1-click reorder for frequent numbers</li>
            </ul>
            {currentUser ? (
              <Link
                href="/dashboard"
                className="min-h-[44px] inline-flex items-center text-xs font-bold px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
              >
                Go to My Dashboard →
              </Link>
            ) : (
              <Link
                href="/signup"
                className="min-h-[44px] inline-flex items-center text-xs font-bold px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
              >
                Create Account (Optional) →
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* MOBILE STICKY BOTTOM SUMMARY BAR */}
      {selectedBundle && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3.5 shadow-2xl">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {activeNetworkObj?.name} • {selectedBundle.volumeLabel}
              </p>
              <p className="text-lg font-black text-blue-700">{selectedBundle.priceFormatted}</p>
            </div>
            <button
              type="button"
              onClick={handleStartCheckout}
              className="flex-1 max-w-[200px] min-h-[48px] bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm rounded-xl shadow-lg shadow-blue-500/30 flex items-center justify-center gap-2 transition-all"
            >
              <span>Buy Bundle</span>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* CHECKOUT MODAL */}
      {isModalOpen && selectedBundle && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  GH
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">Confirm Data Purchase</h3>
                  <p className="text-xs text-slate-500">
                    {currentUser ? `Saving to account: ${currentUser.name}` : "Direct Guest Purchase"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Network:</span>
                <span className="font-bold text-slate-900">{activeNetworkObj?.name}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Package:</span>
                <span className="font-bold text-slate-900">{selectedBundle.name} ({selectedBundle.validity})</span>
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

            <div className="space-y-3">
              <label className="min-h-[44px] flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameAsRecipient}
                  onChange={(e) => setSameAsRecipient(e.target.checked)}
                  className="w-5 h-5 rounded text-blue-600 focus:ring-blue-500"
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
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="024 412 3456"
                    value={payerPhone}
                    onChange={(e) => setPayerPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-semibold focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs flex items-start gap-2.5">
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
              className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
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
