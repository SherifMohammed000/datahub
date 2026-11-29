/**
 * MashaHub — Firebase Cloud Sync Service
 * Synchronizes purchases to Google Firebase Firestore & Realtime Database.
 * Uses lightweight REST APIs — zero native binaries, 100% Vercel serverless safe.
 */

export interface FirebaseOrderPayload {
  reference: string;
  userId?: string | null;
  customerPhone: string;
  recipientPhone: string;
  networkCode: string;
  networkName: string;
  bundleCode: string;
  bundleName: string;
  amountGhs: number;
  status: string;
  paymentGateway: string;
  gatewayReference?: string | null;
  dataProvider: string;
  providerReference?: string | null;
  paidAt?: string | null;
  fulfilledAt?: string | null;
  createdAt: string;
}

export interface FirebaseSyncResult {
  synced: boolean;
  documentPath?: string;
  error?: string;
}

/**
 * Format JS value into Firestore typed value
 */
function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

/**
 * Sync order record to Firebase Firestore
 */
export async function syncOrderToFirebase(order: FirebaseOrderPayload): Promise<FirebaseSyncResult> {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const apiKey = process.env.FIREBASE_API_KEY;

  if (!projectId) {
    // Firebase not yet configured in env; return clean diagnostic
    return {
      synced: false,
      error: "FIREBASE_PROJECT_ID is not configured in environment variables",
    };
  }

  try {
    const firestoreFields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(order)) {
      firestoreFields[key] = toFirestoreValue(value);
    }

    const keyParam = apiKey ? `?key=${encodeURIComponent(apiKey)}` : "";

    // 1. Write to global 'orders' collection: orders/{orderRef}
    const orderDocUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/orders/${encodeURIComponent(
      order.reference
    )}${keyParam}`;

    const resOrder = await fetch(orderDocUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: firestoreFields }),
    });

    // 2. If order belongs to a registered user, also write to users/{userId}/purchases/{orderRef}
    if (order.userId) {
      const userPurchaseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(
        order.userId
      )}/purchases/${encodeURIComponent(order.reference)}${keyParam}`;

      await fetch(userPurchaseUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: firestoreFields }),
      }).catch(() => {});
    }

    if (resOrder.ok) {
      return {
        synced: true,
        documentPath: `projects/${projectId}/databases/(default)/documents/orders/${order.reference}`,
      };
    } else {
      const errText = await resOrder.text().catch(() => "");
      return {
        synced: false,
        error: `Firebase HTTP ${resOrder.status}: ${errText}`,
      };
    }
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Sync registered user profile to Firebase collection: users/{userId}
 */
export async function syncUserToFirebase(user: {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  createdAt: string;
}): Promise<FirebaseSyncResult> {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const apiKey = process.env.FIREBASE_API_KEY;

  if (!projectId) {
    return { synced: false, error: "FIREBASE_PROJECT_ID not set" };
  }

  try {
    const keyParam = apiKey ? `?key=${encodeURIComponent(apiKey)}` : "";
    const userDocUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(
      user.id
    )}${keyParam}`;

    const fields: Record<string, unknown> = {
      id: toFirestoreValue(user.id),
      name: toFirestoreValue(user.name),
      email: toFirestoreValue(user.email),
      phone: toFirestoreValue(user.phone || ""),
      createdAt: toFirestoreValue(user.createdAt),
      lastActive: toFirestoreValue(new Date().toISOString()),
    };

    const res = await fetch(userDocUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    });

    return { synced: res.ok };
  } catch (err) {
    return { synced: false, error: String(err) };
  }
}
