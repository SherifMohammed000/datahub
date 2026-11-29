import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MashaHub — Mobile Data Bundles Ghana",
  description: "Instant mobile data bundles for MTN, Telecel, and AT Ghana via Mobile Money.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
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
  return (
    <html lang="en" className="h-full bg-slate-50">
      <body className="h-full flex flex-col text-slate-800 antialiased selection:bg-blue-200">
        {children}
      </body>
    </html>
  );
}
