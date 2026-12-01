import { getFirestoreDb } from "./firestore";

export type DatahubEndpoint = "/verify" | "/beneficiaries" | "/data-purchase" | "/refund";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function getRateLimitConfig() {
  return {
    overallPerMin: envInt("DATAHUB_LIMIT_PER_MIN", 60),
    overallPerHour: envInt("DATAHUB_LIMIT_PER_HOUR", 1000),
    overallPerDay: envInt("DATAHUB_LIMIT_PER_DAY", 10000),
    endpointsPerMin: {
      "/verify": envInt("DATAHUB_LIMIT_VERIFY_PER_MIN", 30),
      "/beneficiaries": envInt("DATAHUB_LIMIT_BENEFICIARIES_PER_MIN", 20),
      "/data-purchase": envInt("DATAHUB_LIMIT_PURCHASE_PER_MIN", 30),
      "/refund": envInt("DATAHUB_LIMIT_REFUND_PER_MIN", 10),
    } as Record<DatahubEndpoint, number>,
  };
}

function getBucketKeys(now = new Date()) {
  const iso = now.toISOString(); // YYYY-MM-DDTHH:MM:SS.sssZ
  return {
    minuteKey: `min_${iso.slice(0, 16)}`, // YYYY-MM-DDTHH:MM
    hourKey: `hr_${iso.slice(0, 13)}`,    // YYYY-MM-DDTHH
    dayKey: `day_${iso.slice(0, 10)}`,    // YYYY-MM-DD
  };
}

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  retryAfterSeconds?: number;
}

/**
 * Firestore-backed rate limiter safe for Vercel serverless cold starts & concurrency.
 * Checks overall (min/hr/day) and per-endpoint (min) limits atomically.
 */
export async function consumeProviderRateLimit(
  endpoint: DatahubEndpoint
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

      const epField = `ep_${endpoint.replace("/", "")}`;
      const epMin = minData[epField] ?? 0;
      const epLimit = cfg.endpointsPerMin[endpoint];

      if (overallMin >= cfg.overallPerMin) {
        return { allowed: false, reason: "Overall provider per-minute limit reached", retryAfterSeconds: 60 };
      }
      if (epMin >= epLimit) {
        return { allowed: false, reason: `Endpoint ${endpoint} per-minute limit reached`, retryAfterSeconds: 60 };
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
    // Fail open if rate-limit counter doc hits transient error so paid orders aren't silently dropped
    console.error("[rate-limit-provider]", err);
    return { allowed: true };
  }
}

export interface RateLimitUsageSummary {
  minute: { used: number; limit: number };
  hour: { used: number; limit: number };
  day: { used: number; limit: number };
  endpointsPerMinute: {
    endpoint: DatahubEndpoint;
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

  const endpoints: DatahubEndpoint[] = ["/verify", "/beneficiaries", "/data-purchase", "/refund"];

  return {
    minute: { used: minData.total ?? 0, limit: cfg.overallPerMin },
    hour: { used: hrData.total ?? 0, limit: cfg.overallPerHour },
    day: { used: dayData.total ?? 0, limit: cfg.overallPerDay },
    endpointsPerMinute: endpoints.map((ep) => ({
      endpoint: ep,
      used: minData[`ep_${ep.replace("/", "")}`] ?? 0,
      limit: cfg.endpointsPerMin[ep],
    })),
  };
}
