import { getFirestoreDb } from "./firestore";

export type DataflowEndpoint = "/orders" | "/orders/status" | "/products" | "/balance";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function getRateLimitConfig() {
  return {
    overallPerMin: envInt("DATAFLOW_LIMIT_PER_MIN", 200),
    overallPerHour: envInt("DATAFLOW_LIMIT_PER_HOUR", 5000),
    overallPerDay: envInt("DATAFLOW_LIMIT_PER_DAY", 50000),
    endpointsPerMin: {
      "/orders": envInt("DATAFLOW_LIMIT_ORDERS_PER_MIN", 20),
      "/orders/status": envInt("DATAFLOW_LIMIT_STATUS_PER_MIN", 120),
      "/products": envInt("DATAFLOW_LIMIT_PRODUCTS_PER_MIN", 60),
      "/balance": envInt("DATAFLOW_LIMIT_BALANCE_PER_MIN", 60),
    } as Record<DataflowEndpoint, number>,
  };
}

function getBucketKeys(now = new Date()) {
  const iso = now.toISOString(); // YYYY-MM-DDTHH:MM:SS.sssZ
  return {
    minuteKey: `df_min_${iso.slice(0, 16)}`, // YYYY-MM-DDTHH:MM
    hourKey: `df_hr_${iso.slice(0, 13)}`,    // YYYY-MM-DDTHH
    dayKey: `df_day_${iso.slice(0, 10)}`,    // YYYY-MM-DD
  };
}

function endpointField(endpoint: DataflowEndpoint): string {
  return `ep_${endpoint.replace(/^\//, "").replace(/\//g, "_")}`;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  retryAfterSeconds?: number;
}

/**
 * Firestore-backed rate limiter aligned with DataflowGH API limits:
 * POST /orders (20/min), GET /orders/{ref} (120/min), GET /products & /balance (60/min).
 */
export async function consumeProviderRateLimit(
  endpoint: DataflowEndpoint
): Promise<RateLimitCheckResult> {
  const cfg = getRateLimitConfig();
  const db = getFirestoreDb();
  const { minuteKey, hourKey, dayKey } = getBucketKeys();

  const minRef = db.collection("provider_rate_limits").doc(minuteKey);
  const hrRef = db.collection("provider_rate_limits").doc(hourKey);
  const dayRef = db.collection("provider_rate_limits").doc(dayKey);

  try {
    return await db.runTransaction(async (tx) => {
      const [minSnap, hrSnap, daySnap] = await Promise.all([
        tx.get(minRef),
        tx.get(hrRef),
        tx.get(dayRef),
      ]);

      const minData = minSnap.exists ? (minSnap.data() as Record<string, number>) : {};
      const hrData = hrSnap.exists ? (hrSnap.data() as Record<string, number>) : {};
      const dayData = daySnap.exists ? (daySnap.data() as Record<string, number>) : {};

      const overallMin = minData.total ?? 0;
      const overallHr = hrData.total ?? 0;
      const overallDay = dayData.total ?? 0;

      const epField = endpointField(endpoint);
      const epMin = minData[epField] ?? 0;
      const epLimit = cfg.endpointsPerMin[endpoint];

      if (overallMin >= cfg.overallPerMin) {
        return { allowed: false, reason: "Overall provider per-minute limit reached", retryAfterSeconds: 60 };
      }
      if (epMin >= epLimit) {
        return { allowed: false, reason: `Endpoint ${endpoint} per-minute limit (${epLimit}/min) reached`, retryAfterSeconds: 60 };
      }
      if (overallHr >= cfg.overallPerHour) {
        return { allowed: false, reason: "Overall provider hourly limit reached", retryAfterSeconds: 600 };
      }
      if (overallDay >= cfg.overallPerDay) {
        return { allowed: false, reason: "Overall provider daily limit reached", retryAfterSeconds: 3600 };
      }

      const updatedAt = new Date().toISOString();
      tx.set(
        minRef,
        {
          total: overallMin + 1,
          [epField]: epMin + 1,
          updatedAt,
        },
        { merge: true }
      );
      tx.set(hrRef, { total: overallHr + 1, updatedAt }, { merge: true });
      tx.set(dayRef, { total: overallDay + 1, updatedAt }, { merge: true });

      return { allowed: true };
    });
  } catch (err) {
    console.error("[rate-limit-provider]", err);
    return { allowed: true };
  }
}

export interface RateLimitUsageSummary {
  minute: { used: number; limit: number };
  hour: { used: number; limit: number };
  day: { used: number; limit: number };
  endpointsPerMinute: {
    endpoint: DataflowEndpoint;
    used: number;
    limit: number;
  }[];
}

export async function getProviderRateLimitUsage(): Promise<RateLimitUsageSummary> {
  const cfg = getRateLimitConfig();
  const db = getFirestoreDb();
  const { minuteKey, hourKey, dayKey } = getBucketKeys();

  const [minSnap, hrSnap, daySnap] = await Promise.all([
    db.collection("provider_rate_limits").doc(minuteKey).get(),
    db.collection("provider_rate_limits").doc(hourKey).get(),
    db.collection("provider_rate_limits").doc(dayKey).get(),
  ]);

  const minData = minSnap.exists ? (minSnap.data() as Record<string, number>) : {};
  const hrData = hrSnap.exists ? (hrSnap.data() as Record<string, number>) : {};
  const dayData = daySnap.exists ? (daySnap.data() as Record<string, number>) : {};

  const endpoints: DataflowEndpoint[] = ["/orders", "/orders/status", "/products", "/balance"];

  return {
    minute: { used: minData.total ?? 0, limit: cfg.overallPerMin },
    hour: { used: hrData.total ?? 0, limit: cfg.overallPerHour },
    day: { used: dayData.total ?? 0, limit: cfg.overallPerDay },
    endpointsPerMinute: endpoints.map((ep) => ({
      endpoint: ep,
      used: minData[endpointField(ep)] ?? 0,
      limit: cfg.endpointsPerMin[ep],
    })),
  };
}
