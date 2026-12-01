import { NextResponse } from "next/server";
import { getActiveNetworks } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const networks = await getActiveNetworks();

    return NextResponse.json({
      success: true,
      networks: networks.map((net) => ({
        id: net.code,
        code: net.code,
        name: net.name,
        tagline: net.tagline,
        primaryColor: net.primaryColor,
        prefixes: net.prefixes,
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
