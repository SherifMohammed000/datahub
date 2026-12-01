import { NextRequest, NextResponse } from "next/server";
import { getNetworkWithBundles } from "@/lib/firestore";
import { volumeLabel, priceLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const networkCode = (searchParams.get("network") ?? "mtn").toLowerCase();

  try {
    const result = await getNetworkWithBundles(networkCode);

    if (!result) {
      return NextResponse.json(
        { success: false, error: `Network '${networkCode}' not found` },
        { status: 404 }
      );
    }

    const bundles = result.bundles.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      volumeLabel: volumeLabel(b.dataAmountMb),
      dataAmountMb: b.dataAmountMb,
      validity: b.validity,
      priceGhs: b.priceGhs,
      priceFormatted: priceLabel(b.priceGhs),
      isPopular: b.isPopular,
    }));

    return NextResponse.json({
      success: true,
      network: {
        code: result.network.code,
        name: result.network.name,
        primaryColor: result.network.primaryColor,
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
