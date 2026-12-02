import Link from "next/link";
import { getUserSession } from "@/lib/user-auth";
import BundleStore from "@/components/BundleStore";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getUserSession();
  const currentUser = session
    ? { id: session.id, name: session.name, email: session.email }
    : null;

  return (
    <div className="space-y-12 overflow-x-hidden">
      {/* Guest-only marketing hero & signup promo (hidden when logged in) */}
      {!currentUser && (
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

            <Link
              href="/signup"
              className="min-h-[44px] px-6 py-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-extrabold text-sm shadow-sm transition-all flex items-center gap-2"
            >
              <span>Create Free Account</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase">
                Optional
              </span>
            </Link>
          </div>

          <div className="pt-2">
            <div className="inline-flex items-center gap-2 text-xs text-slate-500">
              <span>⚡ Direct purchase mode active. No sign up or password required.</span>
            </div>
          </div>
        </section>
      )}

      {/* BUNDLE STORE SECTION */}
      <BundleStore currentUser={currentUser} />

      {/* Guest-only comparison banner (hidden when logged in) */}
      {!currentUser && (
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
              <Link
                href="/signup"
                className="min-h-[44px] inline-flex items-center text-xs font-bold px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
              >
                Create Account (Optional) →
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
