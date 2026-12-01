import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { DEFAULT_NETWORKS } from "@/lib/catalog";
import {
  getAllBundlesAdmin,
  createBundleRecord,
  updateBundleRecord,
  deleteBundleRecord,
} from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const bundles = await getAllBundlesAdmin();
    return NextResponse.json({
      success: true,
      networks: DEFAULT_NETWORKS,
      bundles: bundles.map((b) => {
        const marginGhs = Number((b.sellingPrice - b.costPrice).toFixed(2));
        const marginPct =
          b.costPrice > 0 ? Number(((marginGhs / b.costPrice) * 100).toFixed(1)) : 0;
        return {
          ...b,
          marginGhs,
          marginPct,
        };
      }),
    });
  } catch (err) {
    console.error("[api/admin/bundles GET]", err);
    return NextResponse.json({ success: false, error: "Failed to load bundles" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { networkKey, capacity, name, validity, costPrice, sellingPrice, active, isPopular } = body;

    if (!networkKey || !capacity || costPrice === undefined || sellingPrice === undefined) {
      return NextResponse.json(
        { success: false, error: "networkKey, capacity, costPrice, and sellingPrice are required." },
        { status: 400 }
      );
    }

    const created = await createBundleRecord({
      networkKey: String(networkKey),
      capacity: String(capacity),
      name: name ? String(name) : undefined,
      validity: validity ? String(validity) : undefined,
      costPrice: Number(costPrice),
      sellingPrice: Number(sellingPrice),
      active: active !== undefined ? Boolean(active) : true,
      isPopular: Boolean(isPopular),
    });

    return NextResponse.json({ success: true, bundle: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to create bundle" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { id, ...updates } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Bundle id is required." }, { status: 400 });
    }

    const updated = await updateBundleRecord(String(id), updates);
    if (!updated) {
      return NextResponse.json({ success: false, error: "Bundle not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, bundle: updated });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to update bundle" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");
    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = body.id ? String(body.id) : null;
    }

    if (!id) {
      return NextResponse.json({ success: false, error: "Bundle id is required." }, { status: 400 });
    }

    const deleted = await deleteBundleRecord(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: "Bundle not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, error: "Failed to delete bundle" }, { status: 500 });
  }
}
