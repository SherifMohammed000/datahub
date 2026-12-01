import { NextRequest, NextResponse } from "next/server";
import { getNetworkWithBundles } from "@/lib/firestore";
import { volumeLabel, priceLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const networkKey = (searchParams.get("network") ?? "YELLO").trim();

  try {
    const result = await getNetworkWithBundles(networkKey);

    if (!result) {
      return NextResponse.json(
        { success: false, error: `Network '${networkKey}' not found` },
        { status: 404 }
      );
    }

    // Never expose wholesale costPrice on public bundles endpoint
    const bundles = result.bundles.map((b) => ({
      id: b.id,
      code: b.code,
      networkKey: b.networkKey,
      name: b.name,
      capacity: b.capacity,
      volumeLabel: volumeLabel(b.dataAmountMb),
      dataAmountMb: b.dataAmountMb,
      validity: b.validity,
      priceGhs: b.sellingPrice,
      priceFormatted: priceLabel(b.sellingPrice),
      isPopular: Boolean(b.isPopular),
    }));

    return NextResponse.json({
      success: true,
      network: {
        code: result.network.code,
        networkKey: result.network.networkKey,
        name: result.network.name,
        primaryColor: result.network.primaryColor,
        requiresVerify: result.network.requiresVerify,
      },
      bundles,
    });
  } catch (err) {
    console.error("[api/bundles]", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch bundle packages" },
      { status: 500 }
    );
  }
}
