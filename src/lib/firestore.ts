import { initializeApp, getApps, cert, type ServiceAccount } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import {
  DEFAULT_NETWORKS,
  type NetworkRecord,
  type BundleRecord,
} from "./catalog";
import { parseTimestamp } from "./format";
import type { ProviderProductItem } from "./providers/types";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "QUEUED"
  | "DELIVERING"
  | "DELIVERED"
  | "FAILED"
  | "CANCELLED";

export type CustomerRefundStatus = "NONE" | "REQUESTED" | "PENDING" | "REFUNDED" | "FAILED";
export type ProviderRefundStatus = "NONE" | "REFUNDED" | "FAILED";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCredentialsRecord {
  email: string;
  passwordHash: string;
  recoveryPhone?: string | null;
  updatedAt: string;
}

export interface PasswordResetTokenRecord {
  id: string;
  scope: "customer" | "admin";
  targetId: string;
  email: string;
  codeHash: string;
  attempts: number;
  expiresAt: string;
  createdAt: string;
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
  networkKey: string;
  networkName: string;
  networkPrimaryColor: string;
  bundleId: string;
  bundleCode: string;
  bundleName: string;
  capacity: string;
  dataAmountMb: number;
  bundleValidity: string;
  costPrice: number;
  sellingPrice: number;
  amountGhs: number;
  status: OrderStatus;
  providerStatus: string | null;
  providerOrderNumber: string | null;
  providerReference: string | null;
  providerProductCode?: string | null;
  providerIdempotencyKey?: string | null;
  lastStatusCheckAt?: string | null;
  paymentGateway: string;
  gatewayReference: string | null;
  paidAt: string | null;
  dataProvider: string;
  dispatchedAt: string | null;
  fulfilledAt: string | null;
  deliveryDispatched: boolean;
  deliveryAttempts: number;
  customerRefundStatus: CustomerRefundStatus;
  customerRefundReference: string | null;
  customerRefundRequestedAt?: string | null;
  customerRefundReason?: string | null;
  providerRefundStatus: ProviderRefundStatus;
  needsAdminAttention: boolean;
  isStuck: boolean;
  flagReason: string | null;
  customerMessage: string;
  failureReason: string | null;
  firebaseSynced: boolean;
  firebaseId: string;
  purchaseSmsSentAt?: string | null;
  deliverySmsSentAt?: string | null;
  supportReported?: boolean;
  supportReportedAt?: string | null;
  supportMessage?: string | null;
  supportResolvedAt?: string | null;
  logs: OrderLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ProviderStateRecord {
  walletBalanceGhs: number | null;
  lastBalanceUpdateAt: string | null;
  balanceKnownFromProvider?: boolean;
  alertMessage: string | null;
  alertAt: string | null;
  alertHttpStatus: number | null;
}

export interface ProviderCallLogRecord {
  id: string;
  orderReference: string | null;
  endpoint: string;
  networkKey: string | null;
  maskedPhone: string | null;
  maskedApiKey: string;
  httpStatus: number;
  success: boolean;
  providerStatus: string | null;
  friendlyMessage: string;
  internalError: string | null;
  durationMs: number;
  createdAt: string;
}

const globalForFirebase = globalThis as unknown as {
  __firestoreDb?: Firestore;
  __networksSeeded?: boolean;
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
 * Ensure the 5 provider networks exist in Firestore.
 * NEVER seeds priced bundles and NEVER deletes or modifies existing bundle documents.
 */
export async function ensureCatalogSeeded(): Promise<void> {
  if (globalForFirebase.__networksSeeded) return;

  const db = getFirestoreDb();
  const snap = await db.collection("networks").get();
  const netMap = new Map(snap.docs.map((d) => [d.id, d.data() as NetworkRecord]));
  const legacyIds = ["mtn", "telecel", "at"];
  const yelloExisting = netMap.get("YELLO");
  const xpressExisting = netMap.get("mtn_xpress");
  const bigtimeExisting = netMap.get("AT_BIGTIME");
  const needsProviderNetworkSync =
    yelloExisting?.requiresVerify === true ||
    xpressExisting?.isActive === true ||
    bigtimeExisting?.isActive === true;

  const needsSync =
    DEFAULT_NETWORKS.some((n) => !netMap.has(n.networkKey)) ||
    legacyIds.some((id) => netMap.has(id)) ||
    needsProviderNetworkSync;

  if (needsSync) {
    const batch = db.batch();
    const now = new Date().toISOString();

    for (const id of legacyIds) {
      if (netMap.has(id)) {
        batch.delete(db.collection("networks").doc(id));
      }
    }

    for (const net of DEFAULT_NETWORKS) {
      batch.set(db.collection("networks").doc(net.networkKey), { ...net, createdAt: now }, { merge: true });
    }

    await batch.commit();
  }

  globalForFirebase.__networksSeeded = true;
}

export async function getActiveNetworks(): Promise<NetworkRecord[]> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const snap = await db.collection("networks").where("isActive", "==", true).get();

  return snap.docs
    .map((doc) => doc.data() as NetworkRecord)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function getNetworkByKey(networkKey: string): Promise<NetworkRecord | null> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const doc = await db.collection("networks").doc(networkKey).get();
  if (!doc.exists) return null;
  return doc.data() as NetworkRecord;
}

/**
 * Normalize legacy or current bundle doc without modifying the stored Firestore document.
 */
function normalizeBundleDoc(id: string, raw: Record<string, unknown>): BundleRecord {
  const networkKey = String(raw.networkKey ?? raw.networkCode ?? "");
  const rawCapNum =
    raw.capacity !== undefined && raw.capacity !== null
      ? Number(String(raw.capacity).replace(/[^0-9.]/g, ""))
      : NaN;
  const computedMb = Number.isFinite(rawCapNum) && rawCapNum > 0 ? Math.round(rawCapNum * 1024) : 1024;
  const dataAmountMb = Number(raw.dataAmountMb ?? computedMb) || computedMb;
  const capacity =
    Number.isFinite(rawCapNum) && rawCapNum > 0
      ? Number.isInteger(rawCapNum)
        ? String(rawCapNum)
        : String(Number(rawCapNum.toFixed(2)))
      : String(Number((dataAmountMb / 1024).toFixed(2)));

  return {
    id,
    network: String(raw.network ?? raw.networkName ?? networkKey),
    networkKey,
    code: String(raw.code ?? id),
    name: String(raw.name ?? `${capacity} GB`),
    capacity,
    dataAmountMb,
    validity: String(raw.validity ?? "Non-Expiry"),
    costPrice: Number(raw.costPrice ?? raw.costGhs ?? 0),
    sellingPrice: Number(raw.sellingPrice ?? raw.priceGhs ?? 0),
    active: raw.active !== undefined ? Boolean(raw.active) : Boolean(raw.isActive ?? true),
    isPopular: Boolean(raw.isPopular ?? false),
    displayOrder: Number(raw.displayOrder ?? 0),
    createdAt: String(raw.createdAt ?? ""),
    updatedAt: String(raw.updatedAt ?? ""),
  };
}

export async function getNetworkWithBundles(
  networkKey: string
): Promise<{ network: NetworkRecord; bundles: BundleRecord[] } | null> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();

  const netDoc = await db.collection("networks").doc(networkKey).get();
  if (!netDoc.exists) return null;
  const network = netDoc.data() as NetworkRecord;
  if (!network.isActive) return null;

  const bundleSnap = await db.collection("bundles").where("networkKey", "==", networkKey).get();
  const bundles = bundleSnap.docs
    .map((doc) => normalizeBundleDoc(doc.id, doc.data()))
    .filter((b) => b.active)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.sellingPrice - b.sellingPrice);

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

  const bundle = normalizeBundleDoc(bundleDoc.id, bundleDoc.data() as Record<string, unknown>);
  if (!bundle.active) return null;

  const netDoc = await db.collection("networks").doc(bundle.networkKey).get();
  if (!netDoc.exists) return null;
  const network = netDoc.data() as NetworkRecord;
  if (!network.isActive) return null;

  return { bundle, network };
}

// ── Admin Bundle CRUD ─────────────────────────────────────

export async function getAllBundlesAdmin(): Promise<BundleRecord[]> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const snap = await db.collection("bundles").get();

  return snap.docs
    .map((doc) => normalizeBundleDoc(doc.id, doc.data()))
    .sort((a, b) => a.networkKey.localeCompare(b.networkKey) || a.displayOrder - b.displayOrder || a.sellingPrice - b.sellingPrice);
}

export async function createBundleRecord(input: {
  networkKey: string;
  capacity: string;
  name?: string;
  validity?: string;
  costPrice: number;
  sellingPrice: number;
  active?: boolean;
  isPopular?: boolean;
  displayOrder?: number;
}): Promise<BundleRecord> {
  const db = getFirestoreDb();
  const network = await getNetworkByKey(input.networkKey);
  if (!network) {
    throw new Error(`Unknown networkKey: ${input.networkKey}`);
  }

  const capacityNum = Number(input.capacity);
  if (!Number.isFinite(capacityNum) || capacityNum <= 0) {
    throw new Error("Capacity must be a positive number (in GB).");
  }

  const cleanCapacity = Number.isInteger(capacityNum)
    ? String(capacityNum)
    : String(Number(capacityNum.toFixed(2)));
  const dataAmountMb = Math.round(capacityNum * 1024);
  const id = `${input.networkKey.toUpperCase()}-${cleanCapacity}GB-${randomUUID().slice(0, 4).toUpperCase()}`;
  const now = new Date().toISOString();

  const record: BundleRecord = {
    id,
    network: network.name,
    networkKey: network.networkKey,
    code: id,
    name: input.name?.trim() || `${cleanCapacity} GB ${network.name}`,
    capacity: cleanCapacity,
    dataAmountMb,
    validity: input.validity?.trim() || "Non-Expiry",
    costPrice: Number(input.costPrice),
    sellingPrice: Number(input.sellingPrice),
    active: input.active ?? true,
    isPopular: input.isPopular ?? false,
    displayOrder: input.displayOrder ?? Math.round(capacityNum * 10),
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("bundles").doc(id).set(record);
  return record;
}

export async function updateBundleRecord(
  id: string,
  updates: Partial<{
    networkKey: string;
    capacity: string;
    name: string;
    validity: string;
    costPrice: number;
    sellingPrice: number;
    active: boolean;
    isPopular: boolean;
    displayOrder: number;
  }>
): Promise<BundleRecord | null> {
  const db = getFirestoreDb();
  const docRef = db.collection("bundles").doc(id);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const existing = normalizeBundleDoc(snap.id, snap.data() as Record<string, unknown>);
  const nextNetworkKey = updates.networkKey ?? existing.networkKey;
  let nextNetworkName = existing.network;

  if (updates.networkKey) {
    const net = await getNetworkByKey(updates.networkKey);
    if (!net) throw new Error(`Unknown networkKey: ${updates.networkKey}`);
    nextNetworkName = net.name;
  }

  const nextCapacity = updates.capacity !== undefined ? String(updates.capacity).trim() : existing.capacity;
  const capNum = Number(nextCapacity);
  const nextMb = Number.isFinite(capNum) && capNum > 0 ? Math.round(capNum * 1024) : existing.dataAmountMb;

  const updated: BundleRecord = {
    ...existing,
    network: nextNetworkName,
    networkKey: nextNetworkKey,
    capacity: nextCapacity,
    dataAmountMb: nextMb,
    name: updates.name !== undefined ? updates.name.trim() : existing.name,
    validity: updates.validity !== undefined ? updates.validity.trim() : existing.validity,
    costPrice: updates.costPrice !== undefined ? Number(updates.costPrice) : existing.costPrice,
    sellingPrice: updates.sellingPrice !== undefined ? Number(updates.sellingPrice) : existing.sellingPrice,
    active: updates.active !== undefined ? Boolean(updates.active) : existing.active,
    isPopular: updates.isPopular !== undefined ? Boolean(updates.isPopular) : existing.isPopular,
    displayOrder: updates.displayOrder !== undefined ? Number(updates.displayOrder) : existing.displayOrder,
    updatedAt: new Date().toISOString(),
  };

  await docRef.set(updated, { merge: true });
  return updated;
}

export async function deleteBundleRecord(id: string): Promise<boolean> {
  const db = getFirestoreDb();
  const docRef = db.collection("bundles").doc(id);
  const snap = await docRef.get();
  if (!snap.exists) return false;
  await docRef.delete();
  return true;
}

export async function syncCatalogWithDataflowProducts(
  products: ProviderProductItem[]
): Promise<{ updated: number; created: number; deactivated: number }> {
  await ensureCatalogSeeded();
  const db = getFirestoreDb();
  const existing = await getAllBundlesAdmin();
  const now = new Date().toISOString();

  const productByKeyCap = new Map<string, ProviderProductItem>();
  const productByCode = new Map<string, ProviderProductItem>();

  for (const p of products) {
    productByCode.set(p.code.toUpperCase(), p);
    if (p.networkKey && p.capacityGb) {
      productByKeyCap.set(`${p.networkKey}::${p.capacityGb}`, p);
    }
  }

  const matchedProductCodes = new Set<string>();
  const batch = db.batch();
  let updated = 0;
  let deactivated = 0;
  let created = 0;

  for (const b of existing) {
    const capNum = Number(String(b.capacity).replace(/[^0-9.]/g, ""));
    const cleanCap = Number.isFinite(capNum)
      ? Number.isInteger(capNum)
        ? String(capNum)
        : String(Number(capNum.toFixed(2)))
      : b.capacity;
    const matched =
      productByCode.get(b.code.toUpperCase()) ??
      productByKeyCap.get(`${b.networkKey}::${cleanCap}`);

    const docRef = db.collection("bundles").doc(b.id);
    if (matched) {
      matchedProductCodes.add(matched.code.toUpperCase());
      const nextSelling = b.sellingPrice > 0 ? b.sellingPrice : matched.price;
      batch.set(
        docRef,
        {
          code: matched.code,
          costPrice: matched.price,
          sellingPrice: nextSelling,
          updatedAt: now,
        },
        { merge: true }
      );
      updated++;
    } else if (b.active) {
      batch.set(
        docRef,
        {
          active: false,
          updatedAt: now,
        },
        { merge: true }
      );
      deactivated++;
    }
  }

  for (const p of products) {
    if (matchedProductCodes.has(p.code.toUpperCase())) continue;
    if (!p.networkKey || !p.capacityGb) continue;

    const net = await getNetworkByKey(p.networkKey);
    if (!net) continue;

    const capNum = Number(p.capacityGb);
    const dataAmountMb = Number.isFinite(capNum) && capNum > 0 ? Math.round(capNum * 1024) : 1024;
    const id = p.code;
    const defaultSelling = Number((p.price + Math.max(0.5, Number((p.price * 0.08).toFixed(2)))).toFixed(2));

    const record: BundleRecord = {
      id,
      network: net.name,
      networkKey: net.networkKey,
      code: p.code,
      name: `${p.capacityGb} GB ${net.name}`,
      capacity: p.capacityGb,
      dataAmountMb,
      validity: "Non-Expiry",
      costPrice: p.price,
      sellingPrice: defaultSelling,
      active: false,
      isPopular: false,
      displayOrder: Math.round((Number.isFinite(capNum) ? capNum : 1) * 10),
      createdAt: now,
      updatedAt: now,
    };
    batch.set(db.collection("bundles").doc(id), record, { merge: true });
    created++;
  }

  if (updated + created + deactivated > 0) {
    await batch.commit();
  }

  return { updated, created, deactivated };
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

export async function updateUserPasswordHash(
  userId: string,
  passwordHash: string
): Promise<boolean> {
  const db = getFirestoreDb();
  const docRef = db.collection("users").doc(userId);
  const snap = await docRef.get();
  if (!snap.exists) return false;
  await docRef.set(
    {
      passwordHash,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return true;
}

// ── Admin Credentials & Password Reset Tokens ────────────

export async function getAdminCredentials(): Promise<AdminCredentialsRecord | null> {
  const db = getFirestoreDb();
  const snap = await db.collection("admin_config").doc("credentials").get();
  if (!snap.exists) return null;
  return snap.data() as AdminCredentialsRecord;
}

export async function saveAdminCredentials(
  record: Omit<AdminCredentialsRecord, "updatedAt">
): Promise<AdminCredentialsRecord> {
  const db = getFirestoreDb();
  const next: AdminCredentialsRecord = {
    email: record.email.trim().toLowerCase(),
    passwordHash: record.passwordHash,
    recoveryPhone: record.recoveryPhone ?? null,
    updatedAt: new Date().toISOString(),
  };
  await db.collection("admin_config").doc("credentials").set(next, { merge: true });
  return next;
}

export interface SmsSettingsRecord {
  senderId?: string | null;
  enabled?: boolean;
  updatedAt?: string;
}

export async function getSmsSettings(): Promise<SmsSettingsRecord | null> {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("admin_config").doc("sms").get();
    if (!snap.exists) return null;
    return snap.data() as SmsSettingsRecord;
  } catch {
    return null;
  }
}

export async function saveSmsSettings(
  updates:
    | string
    | null
    | { senderId?: string | null; enabled?: boolean }
): Promise<SmsSettingsRecord> {
  const db = getFirestoreDb();
  const existing = (await getSmsSettings()) ?? {};
  const normalized =
    typeof updates === "string" || updates === null
      ? { senderId: updates }
      : updates;

  const cleanSender =
    normalized.senderId !== undefined
      ? normalized.senderId
        ? normalized.senderId.trim().slice(0, 11) || null
        : null
      : existing.senderId ?? null;

  const next: SmsSettingsRecord = {
    senderId: cleanSender,
    enabled:
      normalized.enabled !== undefined
        ? Boolean(normalized.enabled)
        : existing.enabled ?? true,
    updatedAt: new Date().toISOString(),
  };
  await db.collection("admin_config").doc("sms").set(next, { merge: true });
  return next;
}

export async function getPasswordResetToken(
  tokenId: string
): Promise<PasswordResetTokenRecord | null> {
  const db = getFirestoreDb();
  const snap = await db.collection("password_reset_tokens").doc(tokenId).get();
  if (!snap.exists) return null;
  return snap.data() as PasswordResetTokenRecord;
}

export async function savePasswordResetToken(
  token: PasswordResetTokenRecord
): Promise<void> {
  const db = getFirestoreDb();
  await db.collection("password_reset_tokens").doc(token.id).set(token);
}

export async function incrementPasswordResetAttempts(tokenId: string): Promise<void> {
  const db = getFirestoreDb();
  const docRef = db.collection("password_reset_tokens").doc(tokenId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return;
    const current = snap.data() as PasswordResetTokenRecord;
    tx.set(docRef, { attempts: (current.attempts ?? 0) + 1 }, { merge: true });
  });
}

export async function deletePasswordResetToken(tokenId: string): Promise<void> {
  const db = getFirestoreDb();
  await db.collection("password_reset_tokens").doc(tokenId).delete();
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

function toIsoOrNull(val: unknown): string | null {
  const d = parseTimestamp(val);
  return d ? d.toISOString() : null;
}

function normalizeOrderRecord(raw: OrderRecord): OrderRecord {
  const createdAt =
    toIsoOrNull(raw.createdAt) ?? toIsoOrNull(raw.updatedAt) ?? new Date().toISOString();
  const updatedAt = toIsoOrNull(raw.updatedAt) ?? createdAt;
  const logs = Array.isArray(raw.logs)
    ? raw.logs
        .map((entry) => ({
          ...entry,
          createdAt: toIsoOrNull(entry?.createdAt) ?? createdAt,
        }))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    : [];

  return {
    ...raw,
    createdAt,
    updatedAt,
    paidAt: toIsoOrNull(raw.paidAt),
    dispatchedAt: toIsoOrNull(raw.dispatchedAt),
    fulfilledAt: toIsoOrNull(raw.fulfilledAt),
    purchaseSmsSentAt: toIsoOrNull(raw.purchaseSmsSentAt),
    deliverySmsSentAt: toIsoOrNull(raw.deliverySmsSentAt),
    customerRefundRequestedAt: toIsoOrNull(raw.customerRefundRequestedAt),
    supportReportedAt: toIsoOrNull(raw.supportReportedAt),
    supportResolvedAt: toIsoOrNull(raw.supportResolvedAt),
    logs,
  };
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
  return normalizeOrderRecord(doc.data() as OrderRecord);
}

/**
 * Atomic idempotency claim for delivery so retries / duplicate payment webhooks never deliver twice.
 */
export async function claimOrderForDelivery(
  reference: string,
  allowRetryFromFailed = false
): Promise<{ claimed: boolean; order: OrderRecord | null }> {
  const db = getFirestoreDb();
  const docRef = db.collection("orders").doc(reference);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      return { claimed: false, order: null };
    }

    const current = snap.data() as OrderRecord;
    const isFinal = current.status === "DELIVERED" || current.status === "CANCELLED";
    if (isFinal) {
      return { claimed: false, order: current };
    }

    const hasRealPlacement =
      Boolean(current.providerOrderNumber) ||
      (Boolean(current.providerReference) && current.providerReference !== current.reference);

    if (!allowRetryFromFailed && current.deliveryDispatched) {
      return { claimed: false, order: current };
    }

    if (
      allowRetryFromFailed &&
      current.status !== "FAILED" &&
      current.status !== "QUEUED" &&
      !(
        (current.status === "PAID" || current.status === "DELIVERING") &&
        !hasRealPlacement
      )
    ) {
      return { claimed: false, order: current };
    }

    const now = new Date().toISOString();
    const updated: OrderRecord = {
      ...current,
      status: "DELIVERING",
      deliveryDispatched: true,
      deliveryAttempts: (current.deliveryAttempts ?? 0) + 1,
      dispatchedAt: now,
      isStuck: false,
      needsAdminAttention: false,
      flagReason: null,
      customerMessage: "Your data bundle is being processed and will arrive shortly.",
      logs: [
        {
          event: allowRetryFromFailed ? "ADMIN_RETRY_CLAIMED" : "DELIVERY_CLAIMED",
          details: `Attempt #${(current.deliveryAttempts ?? 0) + 1} locked for dispatch`,
          createdAt: now,
        },
        ...(current.logs ?? []),
      ],
      updatedAt: now,
    };

    tx.set(docRef, updated, { merge: true });
    return { claimed: true, order: updated };
  });
}

/**
 * Atomic idempotency claim for customer SMS notifications (purchase or delivery)
 * so concurrent webhooks / callbacks never send duplicate SMS alerts.
 */
export async function claimOrderSmsNotification(
  reference: string,
  stage: "purchase" | "delivery"
): Promise<boolean> {
  const db = getFirestoreDb();
  const docRef = db.collection("orders").doc(reference);
  const field = stage === "purchase" ? "purchaseSmsSentAt" : "deliverySmsSentAt";

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return false;

    const current = snap.data() as OrderRecord;
    if (current[field]) {
      return false;
    }

    const now = new Date().toISOString();
    tx.set(docRef, { [field]: now, updatedAt: now }, { merge: true });
    return true;
  });
}

/**
 * Release an SMS claim if mNotify failed so future retries or manual resends can try again.
 */
export async function releaseOrderSmsClaim(
  reference: string,
  stage: "purchase" | "delivery"
): Promise<void> {
  const db = getFirestoreDb();
  const field = stage === "purchase" ? "purchaseSmsSentAt" : "deliverySmsSentAt";
  await db
    .collection("orders")
    .doc(reference)
    .set({ [field]: null, updatedAt: new Date().toISOString() }, { merge: true });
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
    .map((doc) => normalizeOrderRecord(doc.data() as OrderRecord))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getAdminOrders(statusFilter?: string | null): Promise<OrderRecord[]> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").orderBy("createdAt", "desc").limit(150).get();

  const all = snap.docs
    .map((doc) => normalizeOrderRecord(doc.data() as OrderRecord))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (statusFilter === "PENDING") {
    return all.filter((o) => ["DELIVERING", "PAID", "QUEUED"].includes(o.status));
  }
  if (statusFilter === "SUPPORT") {
    return all.filter((o) => Boolean(o.supportReported) && !o.supportResolvedAt);
  }
  if (statusFilter) {
    return all.filter((o) => o.status === statusFilter);
  }
  return all;
}

export async function getDeliveringOrders(limit = 25): Promise<OrderRecord[]> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").where("status", "==", "DELIVERING").get();

  return snap.docs
    .map((doc) => normalizeOrderRecord(doc.data() as OrderRecord))
    .sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1))
    .slice(0, limit);
}

export async function getQueuedOrders(limit = 25): Promise<OrderRecord[]> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").where("status", "==", "QUEUED").get();

  return snap.docs
    .map((doc) => doc.data() as OrderRecord)
    .sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1))
    .slice(0, limit);
}

/**
 * Flag orders stuck in DELIVERING / PAID (provider status INITIATED/PENDING/PROCESSING) for > 30 mins.
 */
export async function flagStuckOrders(thresholdMinutes = 30): Promise<number> {
  const db = getFirestoreDb();
  const snap = await db.collection("orders").where("status", "==", "DELIVERING").get();
  const cutoff = Date.now() - thresholdMinutes * 60_000;
  let flagged = 0;

  for (const doc of snap.docs) {
    const o = doc.data() as OrderRecord;
    if (o.isStuck) continue;
    const refTime = Date.parse(o.dispatchedAt || o.paidAt || o.createdAt);
    if (Number.isFinite(refTime) && refTime < cutoff && Boolean(o.providerOrderNumber || o.providerReference)) {
      await updateOrderRecord(
        o.reference,
        {
          isStuck: true,
          needsAdminAttention: true,
          flagReason: `Pending with provider for > ${thresholdMinutes} minutes`,
        },
        {
          event: "ORDER_FLAGGED_STUCK",
          details: `Order stayed pending on provider past ${thresholdMinutes}m threshold.`,
        }
      );
      flagged++;
    }
  }

  return flagged;
}

// ── Provider State & Masked Call Logs ─────────────────────

export async function getProviderState(): Promise<ProviderStateRecord> {
  const db = getFirestoreDb();
  const doc = await db.collection("provider_state").doc("dataflowgh").get();
  if (!doc.exists) {
    return {
      walletBalanceGhs: null,
      lastBalanceUpdateAt: null,
      alertMessage: null,
      alertAt: null,
      alertHttpStatus: null,
    };
  }
  return doc.data() as ProviderStateRecord;
}

export async function updateProviderState(updates: Partial<ProviderStateRecord>): Promise<void> {
  const db = getFirestoreDb();
  await db.collection("provider_state").doc("dataflowgh").set(updates, { merge: true });
}

export async function recordProviderCallLog(
  entry: Omit<ProviderCallLogRecord, "id" | "createdAt">
): Promise<void> {
  try {
    const db = getFirestoreDb();
    const id = `${Date.now()}-${randomUUID().slice(0, 6)}`;
    const record: ProviderCallLogRecord = {
      id,
      ...entry,
      createdAt: new Date().toISOString(),
    };
    await db.collection("provider_call_logs").doc(id).set(record);
  } catch {
    // Non-fatal: logging must never crash checkout/webhook
  }
}

export async function getRecentProviderCallLogs(limit = 50): Promise<ProviderCallLogRecord[]> {
  const db = getFirestoreDb();
  const snap = await db
    .collection("provider_call_logs")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs
    .map((d) => {
      const raw = d.data() as ProviderCallLogRecord;
      return {
        ...raw,
        createdAt: toIsoOrNull(raw.createdAt) ?? new Date().toISOString(),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
