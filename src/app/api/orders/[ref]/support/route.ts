import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { reportOrderSupportIssue } from "@/lib/order-service";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { ref: string } }
) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "127.0.0.1";

  const ref = params.ref;
  const rl = rateLimit(`support:${ip}:${ref}`);
  if (!rl.ok) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many support requests. Please wait a minute before trying again.",
      },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { note?: string };
    const res = await reportOrderSupportIssue(ref, body.note);
    return NextResponse.json(
      {
        success: res.ok,
        message: res.message,
        error: res.ok ? undefined : res.message,
        supportReportedAt: res.supportReportedAt ?? null,
      },
      { status: res.status }
    );
  } catch (err) {
    console.error("[api/orders/ref/support]", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit support report." },
      { status: 500 }
    );
  }
}
