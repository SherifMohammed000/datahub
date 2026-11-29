import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const networks = await prisma.network.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        tagline: true,
        primaryColor: true,
        prefixes: true,
      },
    });

    return NextResponse.json({
      success: true,
      networks: networks.map((net) => ({
        ...net,
        prefixes: net.prefixes.split(",").map((p) => p.trim()).filter(Boolean),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to load networks" },
      { status: 500 }
    );
  }
}
