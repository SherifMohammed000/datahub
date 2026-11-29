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
  maximumScale: 1,
  userScalable: false,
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
        {/* Sticky Mobile-First Header */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
          <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-700 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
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
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-base tracking-tight text-slate-900">
                    {brandName}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.2 font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                    GH 🇬🇭
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 font-medium leading-none">
                  Instant Data Topups
                </p>
              </div>
            </Link>

            <nav className="flex items-center gap-2">
              <Link
                href="/admin"
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
              >
                Admin
              </Link>
            </nav>
          </div>
        </header>

        {/* Content Viewport */}
        <main className="flex-1 max-w-xl w-full mx-auto pb-24">{children}</main>
      </body>
    </html>
  );
}
