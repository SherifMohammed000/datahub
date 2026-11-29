import { randomBytes } from "crypto";

/** Generate a human-friendly order reference like ORD-GH-A1B2C3D4 */
export function generateRef(prefix = "ORD"): string {
  return `${prefix}-GH-${randomBytes(4).toString("hex").toUpperCase()}`;
}
