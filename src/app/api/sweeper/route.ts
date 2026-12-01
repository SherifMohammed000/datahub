import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { flagStuckOrders, getQueuedOrders } from "@/lib/firestore";
import { fulfillOrder } from "@/lib/order-service";

export const dynamic = "force-dynamic";

const MAX_PER_SWEEP = 25; // At most ~25 queued orders per minute

function verifySweeperToken(req: NextRequest): { ok: boolean; status: number; error?: string } {
  const expected = (process.env.SWEEPER_TOKEN ?? "").trim();
  if (!expected) {
    return { ok: false, status: 500, error: "SWEEPER_TOKEN is not configured on the server." };
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerToken = (req.headers.get("x-sweeper-token") ?? "").trim();
  const provided = bearer || headerToken;

  if (!provided) {
    return { ok: false, status: 401, error: "Missing sweeper token." };
  }

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Invalid sweeper token." };
  }

  return { ok: true, status: 200 };
}

async function runSweep(req: NextRequest) {
  const auth = verifySweeperToken(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    // 1. Flag orders stuck in PENDING/PROCESSING (> 30 min) without retrying them
    const flaggedStuck = await flagStuckOrders(30);

    // 2. Dispatch queued orders up to 25 per minute
    const queued = await getQueuedOrders(MAX_PER_SWEEP);
    let delivered = 0;
    let delivering = 0;
    let requeued = 0;
    let failed = 0;

    for (const order of queued) {
      const res = await fulfillOrder(order.reference, true);
      if (res.queued) {
        requeued++;
        // Stop draining further in this sweep if provider rate limit was hit
        break;
      } else if (res.status === "DELIVERED") {
        delivered++;
      } else if (res.status === "DELIVERING") {
        delivering++;
      } else if (!res.skipped) {
        failed++;
      }
    }

    return NextResponse.json({
      ok: true,
      flaggedStuck,
      queuedFound: queued.length,
      delivered,
      delivering,
      requeued,
      failed,
    });
  } catch (err) {
    console.error("[api/sweeper]", err);
    return NextResponse.json({ ok: false, error: "Sweeper execution error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return runSweep(req);
}

export async function POST(req: NextRequest) {
  return runSweep(req);
}
