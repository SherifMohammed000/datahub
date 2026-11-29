import Link from "next/link";

export default function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub";

  return (
    <div className="min-h-full flex flex-col bg-slate-50">
      {/* Customer Storefront Navbar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Brand Logo & Name */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-700 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.2"
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg sm:text-xl tracking-tight text-slate-900">
                  {brandName}
                </span>
                <span className="text-[11px] px-2 py-0.5 font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                  GH 🇬🇭
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium leading-none">
                Instant Ghana Telco Data Bundles
              </p>
            </div>
          </Link>

          {/* Customer Navigation */}
          <nav className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-bold px-3.5 py-2 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition-colors"
            >
              Buy Bundles
            </Link>
            <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Telco Gateway Online
            </span>
          </nav>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-12">
        {children}
      </main>

      {/* Customer Storefront Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-medium">
            <span>© {new Date().getFullYear()} {brandName} Ghana.</span>
            <span>•</span>
            <span>Direct Telco Integrations</span>
          </div>
          <div className="flex items-center gap-4 font-semibold text-slate-600">
            <span className="flex items-center gap-1">🟡 MTN MoMo</span>
            <span className="flex items-center gap-1">🔴 Telecel Cash</span>
            <span className="flex items-center gap-1">🔵 AT Money</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
