import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [networksCount, bundlesCount] = await Promise.all([
      prisma.network.count(),
      prisma.bundle.count(),
    ]);

    return NextResponse.json({
      ok: true,
      db: "connected",
      networksCount,
      bundlesCount,
      dataProvider: process.env.DATA_PROVIDER ?? "mock",
      paymentGateway: process.env.PAYMENT_GATEWAY ?? "mock",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database connection error";
    const isLocalhost = (process.env.DATABASE_URL ?? "").includes("localhost");

    return NextResponse.json(
      {
        ok: false,
        db: "error",
        hint: isLocalhost
          ? "DATABASE_URL is pointing to localhost. Set a cloud PostgreSQL DATABASE_URL in Vercel Environment Variables and run `npx prisma db push` + `node prisma/seed.js`."
          : "Check DATABASE_URL in Vercel Environment Variables and run `npx prisma db push` + `node prisma/seed.js`.",
        errorCode: message.split("\n").slice(-1)[0]?.slice(0, 140),
      },
      { status: 500 }
    );
  }
}
