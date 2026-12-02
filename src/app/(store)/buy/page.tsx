import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserSession } from "@/lib/user-auth";
import BundleStore from "@/components/BundleStore";

export const dynamic = "force-dynamic";

export default async function BuyBundlesPage({
  searchParams,
}: {
  searchParams: Promise<{ network?: string; phone?: string }>;
}) {
  const session = await getUserSession();
  if (!session) {
    redirect("/login");
  }

  const params = await searchParams;

  return (
    <div className="space-y-6 overflow-x-hidden">
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
            Buy Data Bundles
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            Signed in as {session.name} • Orders are saved automatically to your account
          </p>
        </div>

        <Link
          href="/dashboard"
          className="min-h-[44px] inline-flex items-center justify-center text-xs font-bold px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
        >
          ← Back to My Dashboard
        </Link>
      </div>

      <BundleStore
        currentUser={{ id: session.id, name: session.name, email: session.email }}
        initialNetwork={params.network}
        initialPhone={params.phone}
      />
    </div>
  );
}
