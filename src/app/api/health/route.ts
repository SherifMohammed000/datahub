import { NextResponse } from "next/server";
import { ensureCatalogSeeded, getFirestoreDb, isFirebaseConfigured } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isFirebaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        db: "not_configured",
        hint: "Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON) in Vercel Environment Variables.",
      },
      { status: 500 }
    );
  }

  try {
    await ensureCatalogSeeded();
    const db = getFirestoreDb();
    const [networksSnap, bundlesSnap] = await Promise.all([
      db.collection("networks").get(),
      db.collection("bundles").get(),
    ]);

    return NextResponse.json({
      ok: true,
      db: "firestore_connected",
      networksCount: networksSnap.size,
      bundlesCount: bundlesSnap.size,
      dataProvider: process.env.DATA_PROVIDER ?? "mock",
      paymentGateway: process.env.PAYMENT_GATEWAY ?? "mock",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Firestore connection error";
    return NextResponse.json(
      {
        ok: false,
        db: "error",
        hint: "Check your Firebase Service Account credentials and make sure Cloud Firestore is enabled in your Firebase project.",
        errorCode: message.slice(0, 180),
      },
      { status: 500 }
    );
  }
}
