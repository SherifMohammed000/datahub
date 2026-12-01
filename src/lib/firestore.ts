import { initializeApp, getApps, cert, type ServiceAccount } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import {
  DEFAULT_NETWORKS,
  DEFAULT_BUNDLES,
  type NetworkRecord,
  type BundleRecord,
} from "./catalog";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderLogEntry {
  event: string;
  details: string;
  createdAt: string;
}

export interface OrderRecord {
  id: string;
  reference: string;
  userId: string | null;
  customerPhone: string;
  recipientPhone: string;
  networkCode: string;
  networkName: string;
  networkPrimaryColor: string;
  bundleId: string;
  bundleCode: string;
  bundleName: string;
  dataAmountMb: number;
  bundleValidity: string;
  amountGhs: number;
  status: string; // PENDING | PAID | PROCESSING | COMPLETED | FAILED
  paymentGateway: string;
  gatewayReference: string | null;
  paidAt: string | null;
  dataProvider: string;
  providerReference: string | null;
  fulfilledAt: string | null;
  failureReason: string | null;
  firebaseSynced: boolean;
  firebaseId: string;
  logs: OrderLogEntry[];
  createdAt: string;
  updatedAt: string;
}

const globalForFirebase = globalThis as unknown as {
  __firestoreDb?: Firestore;
  __catalogSeeded?: boolean;
};

function parseServiceAccount(): ServiceAccount | null {
  const jsonEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonEnv) {
    try {
      const raw = jsonEnv.startsWith("{")
        ? jsonEnv
        : Buffer.from(jsonEnv, "base64").toString("utf8");
      const parsed = JSON.parse(raw) as ServiceAccount & {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      return {
        projectId: parsed.projectId || parsed.project_id,
        clientEmail: parsed.clientEmail || parsed.client_email,
        privateKey: (parsed.privateKey || parsed.private_key || "").replace(/\\n/g, "\n"),
      };
    } catch {
      throw new Error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON format.");
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.FIREBASE_PROJECT_ID?.trim() &&
        process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
        process.env.FIREBASE_PRIVATE_KEY?.trim())
  );
}

export function getFirestoreDb(): Firestore {
  if (globalForFirebase.__firestoreDb) {
    return globalForFirebase.__firestoreDb;
  }

  if (getApps().length === 0) {
    const serviceAccount = parseServiceAccount();
    if (!serviceAccount) {
      throw new Error(
        "Firebase Firestore is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON) in your environment variables."
      );
    }
    initializeApp({ credential: cert(serviceAccount) });
  }

  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  globalForFirebase.__firestoreDb = db;
  return db;
}

/**
 * Auto-seed networks and bundles into Firestore if the collections are empty.
 */
export async function ensureCatalogSeeded(): Promise<void> {
  if (globalForFirebase.__catalogSeeded) return;

  const db = getFirestoreDb();
  const snap = await db.collection("networks").limit(1).get();

  if (snap.empty) {
    const batch = db.batch();
    const now = new Date().toISOString();

    for (const net of DEFAULT_NETWORKS) {
      const ref = db.collection("networks").doc(net.code);
      batch.set(ref, { ...net, createdAt: now });
    }

    for (const bundle of DEFAULT_BUNDLES) {
      const ref = db.collection("bundles").doc(bundle.id);
      batch.set(ref, { ...bundle, createdAt: now });
    }

    await batch.commit();
  }

  globalForFirebase.__catalogSeeded = true;
}

/**
 * Force re-seed / upsert default networks and bundles.
 */
export async function seedCatalog(): Promise<{ networks: number; bundles: number }> {
  const db = getFirestoreDb();
  const batch = db.batch();
  const now = new Date().toISOString();

  for (const net of DEFAULT_NETWORKS) {
    batch.set(db.collection("networks").doc(net.code), { ...net, createdAt: now }, { merge: true });
  }

  for (const bundle of DEFAULT_BUNDLES) {
    batch.set(db.collection("bundles").doc(bundle.id), { ...bundle, createdAt: now }, { merge: true });
  }

  await batch.commit();
  globalForFirebase.__catalogSeeded = true;
  return { networks: DEFAULT_NETWORKS.length, bundles: DEFAULT_BUNDLES.length };
}

export async function getActiveNetworks(): Promise<NetworkRecord[]> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const snap = await db.collection("networks").where("isActive", "==", true).get();

  return snap.docs
    .map((doc) => doc.data() as NetworkRecord)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function getNetworkWithBundles(
  networkCode: string
): Promise<{ network: NetworkRecord; bundles: BundleRecord[] } | null> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const code = networkCode.toLowerCase();

  const netDoc = await db.collection("networks").doc(code).get();
  if (!netDoc.exists) return null;
  const network = netDoc.data() as NetworkRecord;
  if (!network.isActive) return null;

  // Single-field query avoids requiring manual Firestore composite indexes
  const bundleSnap = await db.collection("bundles").where("networkCode", "==", code).get();
  const bundles = bundleSnap.docs
    .map((doc) => doc.data() as BundleRecord)
    .filter((b) => b.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.dataAmountMb - b.dataAmountMb);

  return { network, bundles };
}

export async function getBundleWithNetwork(
  bundleId: string | number
): Promise<{ bundle: BundleRecord; network: NetworkRecord } | null> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const idStr = String(bundleId);

  let bundleDoc = await db.collection("bundles").doc(idStr).get();
  if (!bundleDoc.exists) {
    const byCode = await db.collection("bundles").where("code", "==", idStr).limit(1).get();
    if (byCode.empty) return null;
    bundleDoc = byCode.docs[0];
  }

  const bundle = bundleDoc.data() as BundleRecord;
  if (!bundle.isActive) return null;

  const netDoc = await db.collection("networks").doc(bundle.networkCode).get();
  if (!netDoc.exists) return null;
  const network = netDoc.data() as NetworkRecord;
  if (!network.isActive) return null;

  return { bundle, network };
}

// ── Users ─────────────────────────────────────────────────

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  const db = getFirestoreDb();
  const cleanEmail = email.trim().toLowerCase();
  const snap = await db.collection("users").where("email", "==", cleanEmail).limit(1).get();
  if (snap.empty) return null;
  return snap.docs[0].data() as UserRecord;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const db = getFirestoreDb();
  const doc = await db.collection("users").doc(id).get();
  if (!doc.exists) return null;
  return doc.data() as UserRecord;
}

export async function createUserRecord(input: {
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string;
}): Promise<UserRecord> {
  const db = getFirestoreDb();
  const id = randomUUID();
  const now = new Date().toISOString();

  const user: UserRecord = {
    id,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone,
    passwordHash: input.passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("users").doc(id).set(user);
  return user;
}

// ── Orders ────────────────────────────────────────────────

async function mirrorUserPurchase(db: Firestore, order: OrderRecord): Promise<void> {
  if (!order.userId) return;
  await db
    .collection("users")
    .doc(order.userId)
    .collection("purchases")
    .doc(order.reference)
    .set(order, { merge: true });
}

export async function createOrderRecord(order: OrderRecord): Promise<OrderRecord> {
  const db = getFirestoreDb();
  await db.collection("orders").doc(order.reference).set(order);
  await mirrorUserPurchase(db, order);
  return order;
}

export async function getOrderByReference(reference: string): Promise<OrderRecord | null> {
  const db = getFirestoreDb();
  const doc = await db.collection("orders").doc(reference).get();
  if (!doc.exists) return null;
  return doc.data() as OrderRecord;
}

export async function findOrderByProviderOrRef(ref: string): Promise<OrderRecord | null> {
  const db = getFirestoreDb();

  const directDoc = await db.collection("orders").doc(ref).get();
  if (directDoc.exists) {
    return directDoc.data() as OrderRecord;
  }

  const snap = await db
    .collection("orders")
    .where("providerReference", "==", ref)
    .limit(1)
    .get();

  if (snap.empty) return null;
  return snap.docs[0].data() as OrderRecord;
}

export async function updateOrderRecord(
  reference: string,
  updates: Partial<OrderRecord>,
  newLog?: Omit<OrderLogEntry, "createdAt">
): Promise<OrderRecord | null> {
  const db = getFirestoreDb();
  const docRef = db.collection("orders").doc(reference);
  const currentSnap = await docRef.get();
  if (!currentSnap.exists) return null;

  const current = currentSnap.data() as OrderRecord;
  const now = new Date().toISOString();

  const logs = [...(current.logs ?? [])];
  if (newLog) {
    logs.unshift({
      event: newLog.event,
      details: newLog.details,
      createdAt: now,
    });
  }

  const nextOrder: OrderRecord = {
    ...current,
    ...updates,
    logs,
    updatedAt: now,
  };

  await docRef.set(nextOrder, { merge: true });
  await mirrorUserPurchase(db, nextOrder);
  return nextOrder;
}

export async function getOrdersByUserId(userId: string): Promise<OrderRecord[]> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").where("userId", "==", userId).get();

  return snap.docs
    .map((doc) => doc.data() as OrderRecord)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getAdminOrders(statusFilter?: string | null): Promise<OrderRecord[]> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").orderBy("createdAt", "desc").limit(100).get();

  const all = snap.docs.map((doc) => doc.data() as OrderRecord);
  if (statusFilter) {
    return all.filter((o) => o.status === statusFilter);
  }
  return all;
}
