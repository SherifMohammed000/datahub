import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { volumeLabel, priceLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const networkCode = (searchParams.get("network") ?? "mtn").toLowerCase();

  try {
    const network = await prisma.network.findUnique({
      where: { code: networkCode },
      include: {
        bundles: {
          where: { isActive: true },
          orderBy: [{ displayOrder: "asc" }, { dataAmountMb: "asc" }],
        },
      },
    });

    if (!network) {
      return NextResponse.json(
        { success: false, error: `Network '${networkCode}' not found` },
        { status: 404 }
      );
    }

    const bundles = network.bundles.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      volumeLabel: volumeLabel(b.dataAmountMb),
      dataAmountMb: b.dataAmountMb,
      validity: b.validity,
      priceGhs: Number(b.priceGhs),
      priceFormatted: priceLabel(Number(b.priceGhs)),
      isPopular: b.isPopular,
    }));

    return NextResponse.json({
      success: true,
      network: {
        code: network.code,
        name: network.name,
        primaryColor: network.primaryColor,
      },
      bundles,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch bundle packages" },
      { status: 500 }
    );
  }
}
