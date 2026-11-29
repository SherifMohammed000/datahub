import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "MashaHub — Mobile Data Bundles Ghana",
  description: "Instant mobile data bundles for MTN, Telecel, and AT Ghana via Mobile Money.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "MashaHub",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2563EB",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME ?? "MashaHub";

  return (
    <html lang="en" className="h-full bg-slate-50">
      <body className="h-full flex flex-col text-slate-800 antialiased selection:bg-blue-200">
        {/* Responsive Navbar */}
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

            {/* Desktop Navigation */}
            <nav className="flex items-center gap-1 sm:gap-3">
              <Link
                href="/"
                className="hidden sm:inline-flex text-xs font-bold px-3 py-2 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition-colors"
              >
                Buy Bundles
              </Link>
              <Link
                href="/admin"
                className="text-xs font-bold px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors flex items-center gap-1.5"
              >
                <span>Admin Portal</span>
              </Link>
            </nav>
          </div>
        </header>

        {/* Main Content Area - Expands responsively on tablets & desktop */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-12">
          {children}
        </main>

        {/* Footer */}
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
      </body>
    </html>
  );
}
