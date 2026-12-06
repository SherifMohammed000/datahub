/** Format MB to human label */
export function volumeLabel(mb: number): string {
  if (mb >= 1024) {
    const gb = mb / 1024;
    return gb % 1 === 0 ? `${gb} GB` : `${gb.toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

/** Format GHS price */
export function priceLabel(ghs: number | string): string {
  return `GH₵\u00a0${Number(ghs).toFixed(2)}`;
}

const GHANA_TIMEZONE = "Africa/Accra";

/** Parse ISO strings, numeric epochs (s or ms), or Firestore Timestamp-like objects into a Date. */
export function parseTimestamp(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  if (typeof value === "object") {
    const obj = value as {
      toDate?: () => Date;
      _seconds?: number;
      seconds?: number;
      _nanoseconds?: number;
      nanoseconds?: number;
    };
    if (typeof obj.toDate === "function") {
      const d = obj.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const secs = obj._seconds ?? obj.seconds;
    if (typeof secs === "number" && Number.isFinite(secs)) {
      const nanos = obj._nanoseconds ?? obj.nanoseconds ?? 0;
      const d = new Date(secs * 1000 + Math.floor(nanos / 1e6));
      return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    if (/^\d{10,13}$/.test(trimmed)) {
      const num = Number(trimmed);
      const ms = trimmed.length === 10 ? num * 1000 : num;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d;
    }

    // Treat SQL-style naive timestamps ("YYYY-MM-DD HH:mm:ss") as UTC
    const normalized =
      /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(trimmed)
        ? trimmed.replace(" ", "T") + "Z"
        : trimmed;
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  return null;
}

/** Format timestamp in Ghana local time (GMT / Africa/Accra), e.g. "06 Dec 2026, 08:28 AM". */
export function formatGhanaDateTime(value: unknown): string {
  const d = parseTimestamp(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: GHANA_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** Format compact date + time with seconds in Ghana time (GMT / Africa/Accra), e.g. "06 Dec, 19:37:30". */
export function formatGhanaShortDateTime(value: unknown): string {
  const d = parseTimestamp(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: GHANA_TIMEZONE,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}
