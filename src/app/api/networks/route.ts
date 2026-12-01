import { NextResponse } from "next/server";
import { getActiveNetworks } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const networks = await getActiveNetworks();

    return NextResponse.json({
      success: true,
      networks: networks.map((net) => ({
        id: net.networkKey,
        code: net.code,
        networkKey: net.networkKey,
        name: net.name,
        tagline: net.tagline,
        primaryColor: net.primaryColor,
        prefixes: net.prefixes,
        requiresVerify: net.requiresVerify,
      })),
    });
  } catch (err) {
    console.error("[api/networks]", err);
    return NextResponse.json(
      { success: false, error: "Failed to load networks" },
      { status: 500 }
    );
  }
}
