import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import { generateDocId } from "./firestore";
import { SubscriptionTier } from "../types/academic";
import {
  ADMIN_LIMITS,
  AdminAuditLog,
  AdminRecord,
  AnnouncementKind,
  DEFAULT_PLATFORM_CONFIG,
  DEFAULT_PRICING_PLANS,
  PaymentEventDoc,
  PlatformAnnouncement,
  PlatformConfigDoc,
  PlatformStorageStats,
  PricingPlanDoc,
  UserAdminSummary,
  UserControlRecord,
} from "../types/admin";

const BOOTSTRAP_OWNER_EMAIL = "marykwambokaontieri@gmail.com";

function clamp(str: string | undefined | null, max: number): string {
  return (str ?? "").slice(0, max);
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Authentication required.");
  return uid;
}

export async function checkIsAdminUser(
  uid: string,
  email: string | null | undefined,
  emailVerified: boolean
): Promise<boolean> {
  if (!emailVerified || !uid) return false;
  if ((email || "").trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, "admins", uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ======================================================
// IMMUTABLE AUDIT LOGS
// ======================================================
export async function appendAdminAuditLog(input: {
  action: string;
  targetType: AdminAuditLog["targetType"];
  targetId: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const id = generateDocId("aud");
  try {
    await setDoc(doc(db, "adminAuditLogs", id), {
      actorUid: user.uid,
      actorEmail: clamp(user.email || "", ADMIN_LIMITS.emailMax),
      action: clamp(input.action, 80),
      targetType: input.targetType,
      targetId: clamp(input.targetId, 128),
      summary: clamp(input.summary, ADMIN_LIMITS.summaryMax),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminAuditLogs/${id}`);
  }
}

export async function listAdminAuditLogs(): Promise<AdminAuditLog[]> {
  const path = "adminAuditLogs";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditLog, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ======================================================
// USERS, SUBSCRIPTION TIERS & RBAC
// (Privacy-first: never loads private document text)
// ======================================================
export async function listAdminUsersDirectory(): Promise<UserAdminSummary[]> {
  const [usersSnap, controlsSnap, adminsSnap] = await Promise.all([
    getDocs(query(collection(db, "users"), limit(200))),
    getDocs(query(collection(db, "userControls"), limit(200))).catch(() => null),
    getDocs(query(collection(db, "admins"), limit(100))).catch(() => null),
  ]);

  const controls = new Map<string, UserControlRecord>();
  controlsSnap?.docs.forEach((d) => controls.set(d.id, d.data() as UserControlRecord));

  const adminSet = new Set<string>();
  adminsSnap?.docs.forEach((d) => adminSet.add(d.id));

  return usersSnap.docs.map((d) => {
    const u = d.data() as Record<string, unknown>;
    const uid = String(u.uid || d.id);
    const email = String(u.email || "");
    const ctrl = controls.get(uid);
    return {
      uid,
      displayName: String(u.displayName || "Scholar"),
      email,
      institution: String(u.institution || ""),
      department: String(u.department || ""),
      academicLevel: String(u.academicLevel || "Undergraduate"),
      subscriptionTier: (u.subscriptionTier as SubscriptionTier) || "free",
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      suspended: Boolean(ctrl?.suspended),
      suspendReason: ctrl?.reason || "",
      dailyAiQuotaOverride: Number(ctrl?.dailyAiQuotaOverride || 0),
      isAdmin:
        adminSet.has(uid) || email.trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL,
    };
  });
}

export async function updateUserTierByAdmin(
  targetUid: string,
  newTier: SubscriptionTier,
  summaryLabel: string
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, "users", targetUid), {
      subscriptionTier: newTier,
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: "Updated subscription tier",
      targetType: "user",
      targetId: targetUid,
      summary: `Changed tier to "${newTier}" for ${summaryLabel}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setUserControlByAdmin(input: {
  targetUid: string;
  suspended: boolean;
  reason: string;
  dailyAiQuotaOverride: number;
  summaryLabel: string;
}): Promise<void> {
  const actorUid = requireUid();
  const path = `userControls/${input.targetUid}`;
  try {
    await setDoc(doc(db, "userControls", input.targetUid), {
      uid: input.targetUid,
      suspended: Boolean(input.suspended),
      reason: clamp(input.reason, ADMIN_LIMITS.reasonMax),
      dailyAiQuotaOverride: Math.max(0, Math.min(100000, Math.round(input.dailyAiQuotaOverride))),
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: input.suspended ? "Suspended user account" : "Updated user controls",
      targetType: "user",
      targetId: input.targetUid,
      summary: `${input.suspended ? "Suspended" : "Active"} · quota override ${input.dailyAiQuotaOverride || "tier default"} (${input.summaryLabel})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function grantAdminRole(target: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<void> {
  const actorUid = requireUid();
  const path = `admins/${target.uid}`;
  try {
    await setDoc(doc(db, "admins", target.uid), {
      uid: target.uid,
      email: clamp(target.email, ADMIN_LIMITS.emailMax),
      displayName: clamp(target.displayName, ADMIN_LIMITS.displayNameMax),
      role: "admin",
      grantedBy: actorUid,
      createdAt: serverTimestamp(),
    } satisfies Omit<AdminRecord, "createdAt"> & { createdAt: unknown });
    await appendAdminAuditLog({
      action: "Granted admin role",
      targetType: "admin",
      targetId: target.uid,
      summary: `Granted administrator access to ${target.displayName || target.uid}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function revokeAdminRole(targetUid: string, label: string): Promise<void> {
  const actorUid = requireUid();
  if (targetUid === actorUid) {
    throw new Error("You cannot revoke your own administrator access.");
  }
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, "admins", targetUid));
    await appendAdminAuditLog({
      action: "Revoked admin role",
      targetType: "admin",
      targetId: targetUid,
      summary: `Revoked administrator access from ${label}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ======================================================
// METADATA-ONLY PROJECT & STORAGE AGGREGATION
// (Never reads/returns private document body text)
// ======================================================
export async function fetchPlatformStorageStats(): Promise<PlatformStorageStats> {
  const [
    usersSnap,
    projectsSnap,
    filesSnap,
    convsSnap,
    asgSnap,
    matSnap,
    resSnap,
    tutSnap,
    datSnap,
    wrtSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, "users"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "projects"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "files"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "conversations"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "assignments"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "matlabProjects"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "researchProjects"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "tutorSessions"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "dataProjects"), limit(500))).catch(() => null),
    getDocs(query(collection(db, "writingDocuments"), limit(500))).catch(() => null),
  ]);

  const tierCounts: Record<SubscriptionTier, number> = {
    free: 0,
    student: 0,
    researcher: 0,
  };
  usersSnap?.docs.forEach((d) => {
    const t = String(d.data().subscriptionTier || "free") as SubscriptionTier;
    if (t in tierCounts) tierCounts[t]++;
  });

  let totalFileBytes = 0;
  const byType = new Map<string, { count: number; bytes: number }>();
  const byStudio = new Map<string, { count: number; bytes: number }>();

  filesSnap?.docs.forEach((d) => {
    // Only touch metadata fields — explicitly ignore contentText
    const data = d.data();
    const bytes = Number(data.sizeBytes || 0);
    const ft = String(data.fileType || "other");
    const st = String(data.studio || "general");
    totalFileBytes += bytes;

    const tv = byType.get(ft) || { count: 0, bytes: 0 };
    tv.count++;
    tv.bytes += bytes;
    byType.set(ft, tv);

    const sv = byStudio.get(st) || { count: 0, bytes: 0 };
    sv.count++;
    sv.bytes += bytes;
    byStudio.set(st, sv);
  });

  return {
    totalUsers: usersSnap?.size ?? 0,
    tierCounts,
    counts: {
      projects: projectsSnap?.size ?? 0,
      files: filesSnap?.size ?? 0,
      conversations: convsSnap?.size ?? 0,
      assignments: asgSnap?.size ?? 0,
      matlabProjects: matSnap?.size ?? 0,
      researchProjects: resSnap?.size ?? 0,
      tutorSessions: tutSnap?.size ?? 0,
      dataProjects: datSnap?.size ?? 0,
      writingDocuments: wrtSnap?.size ?? 0,
    },
    totalFileBytes,
    fileTypeBreakdown: Array.from(byType.entries()).map(([fileType, v]) => ({
      fileType,
      count: v.count,
      bytes: v.bytes,
    })),
    studioFileBreakdown: Array.from(byStudio.entries()).map(([studio, v]) => ({
      studio,
      count: v.count,
      bytes: v.bytes,
    })),
  };
}

// ======================================================
// PLATFORM CONFIG
// ======================================================
export async function getPlatformConfigDoc(): Promise<Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">> {
  try {
    const snap = await getDoc(doc(db, "platformConfig", "global"));
    if (!snap.exists()) return DEFAULT_PLATFORM_CONFIG;
    const d = snap.data() as PlatformConfigDoc;
    return {
      activeModel: d.activeModel || DEFAULT_PLATFORM_CONFIG.activeModel,
      defaultThinkingLevel: d.defaultThinkingLevel || DEFAULT_PLATFORM_CONFIG.defaultThinkingLevel,
      maxPromptChars: Number(d.maxPromptChars || DEFAULT_PLATFORM_CONFIG.maxPromptChars),
      requestsPerMinute: Number(d.requestsPerMinute || DEFAULT_PLATFORM_CONFIG.requestsPerMinute),
      aiRequestsPerMinute: Number(d.aiRequestsPerMinute || DEFAULT_PLATFORM_CONFIG.aiRequestsPerMinute),
      dailyBudgetAlertUsd: Number(d.dailyBudgetAlertUsd ?? DEFAULT_PLATFORM_CONFIG.dailyBudgetAlertUsd),
      maintenanceMode: Boolean(d.maintenanceMode),
      maintenanceMessage: d.maintenanceMessage || "",
      enabledTools: { ...DEFAULT_PLATFORM_CONFIG.enabledTools, ...(d.enabledTools || {}) },
      tierQuotas: {
        free: { ...DEFAULT_PLATFORM_CONFIG.tierQuotas.free, ...(d.tierQuotas?.free || {}) },
        student: { ...DEFAULT_PLATFORM_CONFIG.tierQuotas.student, ...(d.tierQuotas?.student || {}) },
        researcher: {
          ...DEFAULT_PLATFORM_CONFIG.tierQuotas.researcher,
          ...(d.tierQuotas?.researcher || {}),
        },
      },
    };
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export async function savePlatformConfigDoc(
  cfg: Omit<PlatformConfigDoc, "updatedBy" | "updatedAt">
): Promise<void> {
  const actorUid = requireUid();
  try {
    await setDoc(doc(db, "platformConfig", "global"), {
      ...cfg,
      maintenanceMessage: clamp(cfg.maintenanceMessage, ADMIN_LIMITS.maintenanceMessageMax),
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: "Updated platform config",
      targetType: "config",
      targetId: "global",
      summary: `Model: ${cfg.activeModel}, RPM: ${cfg.requestsPerMinute}/${cfg.aiRequestsPerMinute}, maintenance: ${cfg.maintenanceMode ? "ON" : "OFF"}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "platformConfig/global");
  }
}

// ======================================================
// PRICING PLANS
// ======================================================
export async function listPricingPlansPublic(): Promise<PricingPlanDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, "pricingPlans"), where("active", "==", true), limit(10))
    );
    if (snap.empty) return [];
    const order: Record<string, number> = { free: 0, student: 1, researcher: 2 };
    return snap.docs
      .map((d) => d.data() as PricingPlanDoc)
      .sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
  } catch {
    return [];
  }
}

export async function listPricingPlansAdmin(): Promise<PricingPlanDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, "pricingPlans"), limit(10)));
    if (snap.empty) {
      return DEFAULT_PRICING_PLANS.map((p) => ({ ...p, updatedAt: null }));
    }
    const map = new Map<string, PricingPlanDoc>();
    snap.docs.forEach((d) => map.set(d.id, d.data() as PricingPlanDoc));
    return DEFAULT_PRICING_PLANS.map((def) => map.get(def.id) || { ...def, updatedAt: null });
  } catch {
    return DEFAULT_PRICING_PLANS.map((p) => ({ ...p, updatedAt: null }));
  }
}

export async function savePricingPlan(
  plan: Omit<PricingPlanDoc, "updatedAt">
): Promise<void> {
  const path = `pricingPlans/${plan.id}`;
  try {
    await setDoc(doc(db, "pricingPlans", plan.id), {
      id: plan.id,
      name: clamp(plan.name.trim() || plan.id, 80),
      priceMonthlyUsd: Math.max(0, Number(plan.priceMonthlyUsd) || 0),
      audience: clamp(plan.audience, ADMIN_LIMITS.audienceMax),
      dailyAiRequests: Math.max(0, Math.round(Number(plan.dailyAiRequests) || 0)),
      maxStorageMb: Math.max(1, Math.round(Number(plan.maxStorageMb) || 1)),
      features: plan.features
        .map((f) => clamp(f.trim(), ADMIN_LIMITS.featureMax))
        .filter(Boolean)
        .slice(0, ADMIN_LIMITS.featuresListMax),
      active: Boolean(plan.active),
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: "Updated pricing plan",
      targetType: "plan",
      targetId: plan.id,
      summary: `${plan.name}: $${plan.priceMonthlyUsd}/mo · ${plan.dailyAiRequests} AI/day · ${plan.maxStorageMb} MB`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ======================================================
// ANNOUNCEMENTS
// ======================================================
export async function listActiveAnnouncements(): Promise<PlatformAnnouncement[]> {
  try {
    const q = query(
      collection(db, "announcements"),
      where("active", "==", true),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PlatformAnnouncement, "id">),
    }));
  } catch {
    return [];
  }
}

export async function listAllAnnouncementsAdmin(): Promise<PlatformAnnouncement[]> {
  try {
    const q = query(collection(db, "announcements"), orderBy("updatedAt", "desc"), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PlatformAnnouncement, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "announcements");
  }
}

export async function createAnnouncement(input: {
  title: string;
  message: string;
  kind: AnnouncementKind;
  active: boolean;
}): Promise<void> {
  const actorUid = requireUid();
  const id = generateDocId("ann");
  try {
    await setDoc(doc(db, "announcements", id), {
      title: clamp(input.title.trim(), ADMIN_LIMITS.titleMax),
      message: clamp(input.message.trim(), ADMIN_LIMITS.messageMax),
      kind: input.kind,
      active: Boolean(input.active),
      createdBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: "Created announcement",
      targetType: "announcement",
      targetId: id,
      summary: `${input.kind.toUpperCase()}: ${input.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function toggleAnnouncementActive(
  id: string,
  active: boolean,
  title: string
): Promise<void> {
  try {
    await updateDoc(doc(db, "announcements", id), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: active ? "Published announcement" : "Paused announcement",
      targetType: "announcement",
      targetId: id,
      summary: title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncement(id: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, "announcements", id));
    await appendAdminAuditLog({
      action: "Deleted announcement",
      targetType: "announcement",
      targetId: id,
      summary: title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
  }
}

// ======================================================
// PAYMENT EVENTS
// ======================================================
export async function listPaymentEventsAdmin(): Promise<PaymentEventDoc[]> {
  try {
    const q = query(collection(db, "paymentEvents"), orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PaymentEventDoc, "id">),
    }));
  } catch {
    return [];
  }
}

export async function recordManualPaymentEvent(input: {
  userId: string;
  planId: SubscriptionTier;
  amountUsd: number;
  status: PaymentEventDoc["status"];
  referenceId: string;
}): Promise<void> {
  const id = generateDocId("pay");
  try {
    await setDoc(doc(db, "paymentEvents", id), {
      userId: clamp(input.userId.trim(), 128),
      planId: input.planId,
      amountUsd: Math.max(0, Number(input.amountUsd) || 0),
      currency: "USD",
      status: input.status,
      provider: "manual",
      referenceId: clamp(input.referenceId.trim() || id, ADMIN_LIMITS.referenceIdMax),
      createdAt: serverTimestamp(),
    });
    await appendAdminAuditLog({
      action: "Recorded billing entry",
      targetType: "plan",
      targetId: input.userId,
      summary: `Manual ${input.status} $${input.amountUsd} (${input.planId})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `paymentEvents/${id}`);
  }
}
