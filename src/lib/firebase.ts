import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_AGT_GRADE_RANGES, DEFAULT_CALC_CONFIG } from '../data/standards';
import { DEMO_SAMPLE_DATES, stripDemoSampleRows } from './excel';
import { deriveShortCode } from './refNumber';
import {
  DEFAULT_ADMIN_LOCK,
  DEFAULT_APP_BRANDING,
  DEFAULT_HERO_BG,
  DEFAULT_LETTERHEAD,
  DEFAULT_PLANTS_CONFIG,
  DEFAULT_REPORT_RETENTION_DAYS,
  DEFAULT_RIGHT_SIGNATORY,
  DEFAULT_SIGNATORIES,
  LEGACY_DEFAULT_HERO_BG,
  resultKey,
  sanitizeReportRetentionDays,
} from './storage';
import type {
  AdminLockConfig,
  AppBranding,
  BendResult,
  CalcConfig,
  GradeAgtRange,
  Letterhead,
  ManualResult,
  PlantId,
  PlantsConfig,
  RawDayRow,
  RefCountersMap,
  RightSignatory,
  SavedReportRecord,
  Signatory,
} from '../types/mtc';

export const BOOTSTRAP_ADMIN_EMAIL = 'aisomoy7@gmail.com';
export const EMAIL_ID_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

const MAX_EMAIL_LENGTH = 160;
const MAX_NAME_LENGTH = 100;
const MAX_NOTE_LENGTH = 200;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export type UserRole = 'admin' | 'operator';

export interface AllowlistUserRecord {
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  addedBy: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AccessRequestRecord {
  email: string;
  uid: string;
  displayName: string;
  status: 'pending' | 'approved' | 'rejected';
  note?: string;
  requestedAt?: string;
  updatedAt?: string;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, MAX_EMAIL_LENGTH);
}

export function isValidAllowlistEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length >= 5 && normalized.length <= MAX_EMAIL_LENGTH && EMAIL_ID_REGEX.test(normalized);
}

function clampText(raw: string, maxLength: number, fallback = ''): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

function formatTimestampIso(value: unknown): string | undefined {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  return undefined;
}

export function mapAllowlistDoc(
  data: Record<string, unknown>,
  fallbackEmail: string
): AllowlistUserRecord {
  return {
    email: typeof data.email === 'string' ? data.email : fallbackEmail,
    displayName: typeof data.displayName === 'string' ? data.displayName : fallbackEmail.split('@')[0],
    role: data.role === 'admin' ? 'admin' : 'operator',
    active: data.active === true,
    addedBy: typeof data.addedBy === 'string' ? data.addedBy : 'system',
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt: formatTimestampIso(data.createdAt),
    updatedAt: formatTimestampIso(data.updatedAt),
  };
}

export function mapAccessRequestDoc(
  data: Record<string, unknown>,
  fallbackEmail: string
): AccessRequestRecord {
  const statusRaw = data.status;
  const status =
    statusRaw === 'approved' || statusRaw === 'rejected' ? statusRaw : 'pending';
  return {
    email: typeof data.email === 'string' ? data.email : fallbackEmail,
    uid: typeof data.uid === 'string' ? data.uid : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : fallbackEmail.split('@')[0],
    status,
    note: typeof data.note === 'string' ? data.note : undefined,
    requestedAt: formatTimestampIso(data.requestedAt),
    updatedAt: formatTimestampIso(data.updatedAt),
  };
}

export async function ensureBootstrapAdminRecord(user: User): Promise<void> {
  const email = normalizeEmail(user.email || '');
  if (email !== BOOTSTRAP_ADMIN_EMAIL) return;
  const path = `allowlist/${email}`;
  try {
    const ref = doc(db, 'allowlist', email);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        email,
        displayName: clampText(user.displayName || 'Primary Admin', MAX_NAME_LENGTH, 'Primary Admin'),
        role: 'admin',
        active: true,
        addedBy: 'system',
        notes: 'Primary Owner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeOwnAllowlist(
  email: string,
  onData: (record: AllowlistUserRecord | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const normalized = normalizeEmail(email);
  const path = `allowlist/${normalized}`;
  return onSnapshot(
    doc(db, 'allowlist', normalized),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapAllowlistDoc(snap.data() as Record<string, unknown>, normalized));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeOwnAccessRequest(
  email: string,
  onData: (record: AccessRequestRecord | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const normalized = normalizeEmail(email);
  const path = `accessRequests/${normalized}`;
  return onSnapshot(
    doc(db, 'accessRequests', normalized),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapAccessRequestDoc(snap.data() as Record<string, unknown>, normalized));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function submitAccessRequest(user: User, note: string): Promise<void> {
  const email = normalizeEmail(user.email || '');
  if (!isValidAllowlistEmail(email)) {
    throw new Error('Invalid account email.');
  }
  const path = `accessRequests/${email}`;
  try {
    const ref = doc(db, 'accessRequests', email);
    const existing = await getDoc(ref);
    const cleanName = clampText(
      user.displayName || email.split('@')[0],
      MAX_NAME_LENGTH,
      email.split('@')[0]
    );
    const cleanNote = clampText(note, MAX_NOTE_LENGTH);

    if (!existing.exists()) {
      await setDoc(ref, {
        email,
        uid: user.uid.slice(0, 128),
        displayName: cleanName,
        status: 'pending',
        ...(cleanNote ? { note: cleanNote } : {}),
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existing.data()?.status === 'pending') {
      await updateDoc(ref, {
        displayName: cleanName,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllAllowlistUsers(
  onData: (records: AllowlistUserRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'allowlist';
  const q = query(collection(db, 'allowlist'), orderBy('email'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapAllowlistDoc(d.data() as Record<string, unknown>, d.id)
      );
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeAllAccessRequests(
  onData: (records: AccessRequestRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'accessRequests';
  const q = query(collection(db, 'accessRequests'), orderBy('requestedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapAccessRequestDoc(d.data() as Record<string, unknown>, d.id)
      );
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function upsertAllowlistUser(input: {
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  notes?: string;
  addedBy: string;
}): Promise<void> {
  const email = normalizeEmail(input.email);
  if (!isValidAllowlistEmail(email)) {
    throw new Error('Please enter a valid email address.');
  }
  const path = `allowlist/${email}`;
  const isOwner = email === BOOTSTRAP_ADMIN_EMAIL;
  const displayName = clampText(
    input.displayName || email.split('@')[0],
    MAX_NAME_LENGTH,
    email.split('@')[0]
  );
  const addedBy = clampText(input.addedBy || 'admin', MAX_EMAIL_LENGTH, 'admin');
  const notes = clampText(input.notes ?? '', MAX_NOTE_LENGTH);

  try {
    const ref = doc(db, 'allowlist', email);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        email,
        displayName,
        role: isOwner ? 'admin' : input.role,
        active: isOwner ? true : input.active,
        addedBy,
        ...(notes ? { notes } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        role: isOwner ? 'admin' : input.role,
        active: isOwner ? true : input.active,
        addedBy,
        notes,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAllowlistUser(emailRaw: string): Promise<void> {
  const email = normalizeEmail(emailRaw);
  if (!isValidAllowlistEmail(email) || email === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('Primary admin cannot be removed.');
  }
  const path = `allowlist/${email}`;
  try {
    await deleteDoc(doc(db, 'allowlist', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateAccessRequestStatus(
  emailRaw: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const email = normalizeEmail(emailRaw);
  const path = `accessRequests/${email}`;
  try {
    await updateDoc(doc(db, 'accessRequests', email), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAccessRequest(emailRaw: string): Promise<void> {
  const email = normalizeEmail(emailRaw);
  const path = `accessRequests/${email}`;
  try {
    await deleteDoc(doc(db, 'accessRequests', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ============================================================================
 * Cross-Device Settings Sync (/appSettings/branding, /appSettings/shared, /appSettings/plant1|plant2)
 * ========================================================================== */

export interface SharedWorkspaceSettingsPayload {
  calcConfig: CalcConfig;
  aiVisionEnabled: boolean;
  plantsConfig: PlantsConfig;
  adminLock: AdminLockConfig;
  reportRetentionDays?: number;
}

export interface PlantSettingsPayload {
  letterhead: Letterhead;
  signatories: Signatory[];
  rightSignatory: RightSignatory;
  retentionCutoff: string;
}

function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.slice(0, maxLen);
}

function sanitizeImageDataUrl(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  if (!/^data:image\//.test(raw)) return '';
  return raw.length <= maxLen ? raw : '';
}

function sanitizeHeroImage(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return DEFAULT_HERO_BG;
  if (raw === LEGACY_DEFAULT_HERO_BG) return DEFAULT_HERO_BG;
  if (/^\/assets\//.test(raw) && raw.length <= 160) return raw;
  if (/^data:image\//.test(raw) && raw.length <= 280000) return raw;
  return DEFAULT_HERO_BG;
}

export function sanitizeBrandingForCloud(raw: Partial<AppBranding> | AppBranding): AppBranding {
  const appName = clampText(
    typeof raw.appName === 'string' ? raw.appName : DEFAULT_APP_BRANDING.appName,
    100,
    DEFAULT_APP_BRANDING.appName
  );
  return {
    appName,
    appSubtitle: clampString(raw.appSubtitle, 160, DEFAULT_APP_BRANDING.appSubtitle).trim(),
    appLogo: sanitizeImageDataUrl(raw.appLogo, 260000),
    appLogoDark: sanitizeImageDataUrl(raw.appLogoDark, 260000),
    showHeaderLogo: typeof raw.showHeaderLogo === 'boolean' ? raw.showHeaderLogo : true,
    showHeaderName: typeof raw.showHeaderName === 'boolean' ? raw.showHeaderName : true,
    heroTitleEn: clampString(raw.heroTitleEn, 160, DEFAULT_APP_BRANDING.heroTitleEn).trim() || DEFAULT_APP_BRANDING.heroTitleEn,
    heroTitleBn: clampString(raw.heroTitleBn, 160, DEFAULT_APP_BRANDING.heroTitleBn).trim() || DEFAULT_APP_BRANDING.heroTitleBn,
    heroBgImage: sanitizeHeroImage(raw.heroBgImage),
    showHeroBg: typeof raw.showHeroBg === 'boolean' ? raw.showHeroBg : true,
  };
}

export function sanitizeCalcConfigForCloud(raw?: Partial<CalcConfig>): CalcConfig {
  const src = raw ?? {};
  const rawRanges = src.agtGradeRanges ?? {};
  const cleanRanges: Record<string, GradeAgtRange> = {};
  const keys = Array.from(
    new Set([...Object.keys(DEFAULT_AGT_GRADE_RANGES), ...Object.keys(rawRanges)])
  ).slice(0, 20);

  for (const key of keys) {
    const def = DEFAULT_AGT_GRADE_RANGES[key];
    const r = rawRanges[key] ?? def;
    if (!r) continue;
    const minNum = typeof r.min === 'number' && Number.isFinite(r.min) ? r.min : def?.min ?? 8.0;
    const maxNum = typeof r.max === 'number' && Number.isFinite(r.max) ? r.max : def?.max ?? 9.2;
    const minClean = Math.round(Math.max(0, Math.min(50, Math.min(minNum, maxNum))) * 10) / 10;
    const maxClean = Math.round(Math.max(0, Math.min(50, Math.max(minNum, maxNum))) * 10) / 10;
    cleanRanges[key.slice(0, 24)] = { min: minClean, max: maxClean };
  }

  return {
    autoCalculate: typeof src.autoCalculate === 'boolean' ? src.autoCalculate : DEFAULT_CALC_CONFIG.autoCalculate,
    actualDiaFactor:
      typeof src.actualDiaFactor === 'number' && Number.isFinite(src.actualDiaFactor) && src.actualDiaFactor > 0
        ? src.actualDiaFactor
        : DEFAULT_CALC_CONFIG.actualDiaFactor,
    piConstant:
      typeof src.piConstant === 'number' && Number.isFinite(src.piConstant) && src.piConstant > 0
        ? src.piConstant
        : DEFAULT_CALC_CONFIG.piConstant,
    loadDivisor:
      typeof src.loadDivisor === 'number' && Number.isFinite(src.loadDivisor) && src.loadDivisor > 0
        ? src.loadDivisor
        : DEFAULT_CALC_CONFIG.loadDivisor,
    agtFallbackMode: src.agtFallbackMode === 'off' ? 'off' : 'auto_range',
    agtGradeRanges: cleanRanges,
  };
}

export function sanitizePlantsConfigForCloud(raw?: Partial<PlantsConfig>): PlantsConfig {
  const src = raw ?? {};
  return {
    plant2Enabled: Boolean(src.plant2Enabled),
    refMode: src.refMode === 'shared' ? 'shared' : 'separate',
    plant1: {
      id: 'plant1',
      name:
        clampText(
          typeof src.plant1?.name === 'string' ? src.plant1.name : DEFAULT_PLANTS_CONFIG.plant1.name,
          60,
          DEFAULT_PLANTS_CONFIG.plant1.name
        ),
      refTag:
        typeof src.plant1?.refTag === 'string'
          ? src.plant1.refTag.trim().toUpperCase().slice(0, 12)
          : DEFAULT_PLANTS_CONFIG.plant1.refTag,
    },
    plant2: {
      id: 'plant2',
      name:
        clampText(
          typeof src.plant2?.name === 'string' ? src.plant2.name : DEFAULT_PLANTS_CONFIG.plant2.name,
          60,
          DEFAULT_PLANTS_CONFIG.plant2.name
        ),
      refTag:
        typeof src.plant2?.refTag === 'string'
          ? src.plant2.refTag.trim().toUpperCase().slice(0, 12)
          : DEFAULT_PLANTS_CONFIG.plant2.refTag,
    },
  };
}

export function sanitizeSharedSettingsForCloud(
  raw: Partial<SharedWorkspaceSettingsPayload>
): SharedWorkspaceSettingsPayload {
  const pinHash =
    typeof raw.adminLock?.pinHash === 'string'
      ? raw.adminLock.pinHash.slice(0, 128)
      : '';
  return {
    calcConfig: sanitizeCalcConfigForCloud(raw.calcConfig),
    aiVisionEnabled: typeof raw.aiVisionEnabled === 'boolean' ? raw.aiVisionEnabled : true,
    plantsConfig: sanitizePlantsConfigForCloud(raw.plantsConfig),
    adminLock: {
      enabled: Boolean(raw.adminLock?.enabled && pinHash),
      pinHash,
    },
    reportRetentionDays: sanitizeReportRetentionDays(
      raw.reportRetentionDays ?? DEFAULT_REPORT_RETENTION_DAYS
    ),
  };
}

export function sanitizePlantSettingsForCloud(
  raw: Partial<PlantSettingsPayload>
): PlantSettingsPayload {
  const lhSrc = raw.letterhead ?? DEFAULT_LETTERHEAD;
  const letterhead: Letterhead = {
    name: clampString(lhSrc.name, 160, DEFAULT_LETTERHEAD.name),
    addr: clampString(lhSrc.addr, 300, DEFAULT_LETTERHEAD.addr),
    contact: clampString(lhSrc.contact, 200, DEFAULT_LETTERHEAD.contact),
    section: clampString(lhSrc.section, 160, DEFAULT_LETTERHEAD.section),
    centerStamp: clampString(lhSrc.centerStamp, 400, DEFAULT_LETTERHEAD.centerStamp),
    manufacturingRoute: clampString(
      lhSrc.manufacturingRoute,
      200,
      DEFAULT_LETTERHEAD.manufacturingRoute
    ),
    footer: clampString(lhSrc.footer, 300, DEFAULT_LETTERHEAD.footer),
    logo: sanitizeImageDataUrl(lhSrc.logo, 260000),
  };

  const sigListRaw = Array.isArray(raw.signatories)
    ? raw.signatories
    : DEFAULT_SIGNATORIES;
  const signatories: Signatory[] = sigListRaw.slice(0, 20).map((s, idx) => {
    const cleanName = clampString(s?.name, 120, `Officer ${idx + 1}`);
    return {
      id: clampString(s?.id, 80, `sig-${idx + 1}`) || `sig-${idx + 1}`,
      name: cleanName,
      shortCode:
        clampString(s?.shortCode, 16, '').trim() || deriveShortCode(cleanName),
      title: clampString(s?.title, 120, ''),
      company: clampString(s?.company, 160, ''),
      signature: sanitizeImageDataUrl(s?.signature, 100000),
    };
  });

  const rSrc = raw.rightSignatory ?? DEFAULT_RIGHT_SIGNATORY;
  const rightSignatory: RightSignatory = {
    name: clampString(rSrc.name, 120, ''),
    title: clampString(rSrc.title, 120, DEFAULT_RIGHT_SIGNATORY.title),
    company: clampString(rSrc.company, 160, DEFAULT_RIGHT_SIGNATORY.company),
    signature: sanitizeImageDataUrl(rSrc.signature, 160000),
  };

  const retentionCutoff =
    typeof raw.retentionCutoff === 'string' ? raw.retentionCutoff.slice(0, 20) : '';

  return {
    letterhead,
    signatories,
    rightSignatory,
    retentionCutoff,
  };
}

export function subscribePublicBranding(
  onData: (branding: AppBranding | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'appSettings/branding';
  return onSnapshot(
    doc(db, 'appSettings', 'branding'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(sanitizeBrandingForCloud(snap.data() as Partial<AppBranding>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveCloudBranding(branding: AppBranding): Promise<void> {
  const path = 'appSettings/branding';
  const sanitized = sanitizeBrandingForCloud(branding);
  try {
    await setDoc(doc(db, 'appSettings', 'branding'), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeSharedWorkspaceSettings(
  onData: (settings: SharedWorkspaceSettingsPayload | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'appSettings/shared';
  return onSnapshot(
    doc(db, 'appSettings', 'shared'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(
        sanitizeSharedSettingsForCloud(
          snap.data() as Partial<SharedWorkspaceSettingsPayload>
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveCloudSharedWorkspaceSettings(
  settings: SharedWorkspaceSettingsPayload
): Promise<void> {
  const path = 'appSettings/shared';
  const sanitized = sanitizeSharedSettingsForCloud(settings);
  try {
    await setDoc(doc(db, 'appSettings', 'shared'), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePlantSettings(
  plant: PlantId,
  onData: (settings: PlantSettingsPayload | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const docId = plant === 'plant2' ? 'plant2' : 'plant1';
  const path = `appSettings/${docId}`;
  return onSnapshot(
    doc(db, 'appSettings', docId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(
        sanitizePlantSettingsForCloud(
          snap.data() as Partial<PlantSettingsPayload>
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveCloudPlantSettings(
  plant: PlantId,
  settings: PlantSettingsPayload
): Promise<void> {
  const docId = plant === 'plant2' ? 'plant2' : 'plant1';
  const path = `appSettings/${docId}`;
  const sanitized = sanitizePlantSettingsForCloud(settings);
  try {
    await setDoc(doc(db, 'appSettings', docId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/* ============================================================================
 * Plant Operational Cloud Sync (Excel Days, Lab Results, Ref Counters, Saved Reports)
 * ========================================================================== */

function stripUndefinedDeep<T>(value: T): T {
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefinedDeep(item))) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

interface CloudDayRowMap {
  h: string;
  dia: number | null;
  m: number | null;
  ys: number;
  ts: number;
  agt: number | null;
  a: number | null;
  c: number | null;
  si: number | null;
  mn: number | null;
  p: number | null;
  s: number | null;
  ce: number | null;
}

const optNum = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

function rawRowToCloudMap(row: RawDayRow): CloudDayRowMap {
  return {
    h: String(row[0] ?? '').trim().slice(0, 120) || 'UNKNOWN',
    dia: optNum(row[1]),
    m: optNum(row[2]),
    ys: typeof row[3] === 'number' && Number.isFinite(row[3]) ? row[3] : 0,
    ts: typeof row[4] === 'number' && Number.isFinite(row[4]) ? row[4] : 0,
    agt: optNum(row[5]),
    a: optNum(row[6]),
    c: optNum(row[7]),
    si: optNum(row[8]),
    mn: optNum(row[9]),
    p: optNum(row[10]),
    s: optNum(row[11]),
    ce: optNum(row[12]),
  };
}

function cloudMapToRawRow(item: Record<string, unknown>): RawDayRow {
  return [
    typeof item.h === 'string' ? item.h : '',
    optNum(item.dia),
    optNum(item.m),
    typeof item.ys === 'number' && Number.isFinite(item.ys) ? item.ys : 0,
    typeof item.ts === 'number' && Number.isFinite(item.ts) ? item.ts : 0,
    optNum(item.agt),
    optNum(item.a),
    optNum(item.c),
    optNum(item.si),
    optNum(item.mn),
    optNum(item.p),
    optNum(item.s),
    optNum(item.ce),
  ];
}

function parsePlantDaySnapshotDoc(
  data: Record<string, unknown>,
  fallbackId: string
): { d: string; rows: RawDayRow[]; updatedAtMs: number } | null {
  const dateStr = typeof data.d === 'string' ? data.d : fallbackId;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const rawRows = Array.isArray(data.rows) ? data.rows : [];
  const rows: RawDayRow[] = rawRows
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map(cloudMapToRawRow);
  const updatedAtMs =
    data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : 0;
  return { d: dateStr, rows, updatedAtMs };
}

export async function uploadPlantDaysToCloud(
  plant: PlantId,
  entries: Array<{ d: string; rows: RawDayRow[] }>,
  updatedBy: string
): Promise<void> {
  const valid = entries.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.d));
  if (valid.length === 0) return;

  const cleanBy = clampText(updatedBy || 'qc-user', 160, 'qc-user');
  const basePath = `plants/${plant}/days`;
  try {
    // Batch up to 150 day docs per commit so total payload stays safely under Firestore 10MB batch limit
    const CHUNK = 150;
    for (let i = 0; i < valid.length; i += CHUNK) {
      const slice = valid.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const cleanRows = entry.rows.slice(0, 1500).map(rawRowToCloudMap);
        batch.set(doc(db, 'plants', plant, 'days', entry.d), {
          d: entry.d,
          n: cleanRows.length,
          rows: cleanRows,
          updatedBy: cleanBy,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function fetchPlantDaysFromCloud(
  plant: PlantId,
  sinceMs = 0
): Promise<{ entries: Array<{ d: string; rows: RawDayRow[] }>; maxUpdatedAtMs: number }> {
  const path = `plants/${plant}/days`;
  try {
    const colRef = collection(db, 'plants', plant, 'days');
    const q =
      sinceMs > 0
        ? query(colRef, where('updatedAt', '>', Timestamp.fromMillis(sinceMs)))
        : query(colRef);
    const snap = await getDocs(q);
    const entries: Array<{ d: string; rows: RawDayRow[] }> = [];
    let maxUpdatedAtMs = sinceMs;
    for (const d of snap.docs) {
      const parsed = parsePlantDaySnapshotDoc(d.data() as Record<string, unknown>, d.id);
      if (!parsed) continue;
      entries.push({ d: parsed.d, rows: parsed.rows });
      if (parsed.updatedAtMs > maxUpdatedAtMs) {
        maxUpdatedAtMs = parsed.updatedAtMs;
      }
    }
    return { entries, maxUpdatedAtMs };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribePlantDaysRealtime(
  plant: PlantId,
  sinceMs: number,
  onUpsert: (entries: Array<{ d: string; rows: RawDayRow[] }>, maxUpdatedAtMs: number) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `plants/${plant}/days`;
  const colRef = collection(db, 'plants', plant, 'days');
  const q =
    sinceMs > 0
      ? query(colRef, where('updatedAt', '>', Timestamp.fromMillis(sinceMs)))
      : query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const entries: Array<{ d: string; rows: RawDayRow[] }> = [];
      let maxUpdatedAtMs = sinceMs;
      for (const d of snapshot.docs) {
        const parsed = parsePlantDaySnapshotDoc(d.data() as Record<string, unknown>, d.id);
        if (!parsed) continue;
        entries.push({ d: parsed.d, rows: parsed.rows });
        if (parsed.updatedAtMs > maxUpdatedAtMs) {
          maxUpdatedAtMs = parsed.updatedAtMs;
        }
      }
      if (entries.length > 0 || sinceMs === 0) {
        onUpsert(entries, maxUpdatedAtMs);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function deleteCloudPlantDays(
  plant: PlantId,
  dates: string[]
): Promise<void> {
  const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (valid.length === 0) return;
  const path = `plants/${plant}/days`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < valid.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const d of valid.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'plants', plant, 'days', d));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeDemoSampleDataFromCloud(
  plant: PlantId,
  updatedBy: string
): Promise<{ removedDates: string[]; modifiedDates: Array<{ d: string; rows: RawDayRow[] }>; removedHeats: string[] }> {
  const removedDates: string[] = [];
  const modifiedDates: Array<{ d: string; rows: RawDayRow[] }> = [];
  const removedHeatSet = new Set<string>();

  for (const dateStr of DEMO_SAMPLE_DATES) {
    const path = `plants/${plant}/days/${dateStr}`;
    try {
      const snap = await getDoc(doc(db, 'plants', plant, 'days', dateStr));
      if (!snap.exists()) continue;
      const parsed = parsePlantDaySnapshotDoc(snap.data() as Record<string, unknown>, snap.id);
      if (!parsed) continue;
      const { cleaned, removedCount, removedHeats } = stripDemoSampleRows(dateStr, parsed.rows);
      if (removedCount === 0) continue;
      for (const h of removedHeats) removedHeatSet.add(h);
      if (cleaned.length === 0) {
        await deleteDoc(doc(db, 'plants', plant, 'days', dateStr));
        removedDates.push(dateStr);
      } else {
        await uploadPlantDaysToCloud(plant, [{ d: dateStr, rows: cleaned }], updatedBy);
        modifiedDates.push({ d: dateStr, rows: cleaned });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  return {
    removedDates,
    modifiedDates,
    removedHeats: [...removedHeatSet],
  };
}

function sanitizeManualResultForCloud(docData: ManualResult): {
  heat: string;
  bend: BendResult | null;
  rebend: BendResult | null;
  el: Array<{ agt: number | null; a: number | null }>;
  by: string;
  at: number;
} {
  const bend: BendResult | null =
    docData.bend === 'Satisfactory' || docData.bend === 'Unsatisfactory' || docData.bend === ''
      ? docData.bend
      : null;
  const rebend: BendResult | null =
    docData.rebend === 'Satisfactory' ||
    docData.rebend === 'Unsatisfactory' ||
    docData.rebend === ''
      ? docData.rebend
      : null;
  const el = Array.isArray(docData.el)
    ? docData.el.slice(0, 50).map((pair) => ({
        agt: optNum(pair?.[0]),
        a: optNum(pair?.[1]),
      }))
    : [];
  return {
    heat: clampText(docData.heat, 120, 'UNKNOWN'),
    bend,
    rebend,
    el,
    by: clampText(docData.by || 'QC Operator', 120, 'QC Operator'),
    at: typeof docData.at === 'number' && Number.isFinite(docData.at) && docData.at >= 0 ? docData.at : Date.now(),
  };
}

function mapCloudResultDoc(data: Record<string, unknown>): ManualResult | null {
  const heat = typeof data.heat === 'string' ? data.heat.trim() : '';
  if (!heat) return null;
  const elRaw = Array.isArray(data.el) ? data.el : [];
  const el: Array<[number | null, number | null]> = elRaw.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const m = item as Record<string, unknown>;
      return [optNum(m.agt), optNum(m.a)];
    }
    return [null, null];
  });
  const bend =
    data.bend === 'Satisfactory' || data.bend === 'Unsatisfactory' || data.bend === ''
      ? data.bend
      : null;
  const rebend =
    data.rebend === 'Satisfactory' || data.rebend === 'Unsatisfactory' || data.rebend === ''
      ? data.rebend
      : null;
  return {
    heat,
    bend,
    rebend,
    el,
    by: typeof data.by === 'string' ? data.by : '',
    at: typeof data.at === 'number' && Number.isFinite(data.at) ? data.at : 0,
  };
}

export function subscribePlantResults(
  plant: PlantId,
  onData: (results: ManualResult[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `plants/${plant}/results`;
  return onSnapshot(
    collection(db, 'plants', plant, 'results'),
    (snapshot) => {
      const list: ManualResult[] = [];
      for (const d of snapshot.docs) {
        const mapped = mapCloudResultDoc(d.data() as Record<string, unknown>);
        if (mapped) list.push(mapped);
      }
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveCloudPlantResult(
  plant: PlantId,
  docData: ManualResult
): Promise<void> {
  const docId = resultKey(docData.heat).slice(0, 128);
  if (!docId || !/^[a-zA-Z0-9_\-]+$/.test(docId)) return;
  const path = `plants/${plant}/results/${docId}`;
  try {
    await setDoc(doc(db, 'plants', plant, 'results', docId), {
      ...sanitizeManualResultForCloud(docData),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function uploadPlantResultsBatch(
  plant: PlantId,
  results: ManualResult[]
): Promise<void> {
  const valid = results.filter((r) => {
    const id = resultKey(r.heat).slice(0, 128);
    return Boolean(id && /^[a-zA-Z0-9_\-]+$/.test(id));
  });
  if (valid.length === 0) return;
  const basePath = `plants/${plant}/results`;
  try {
    const CHUNK = 300;
    for (let i = 0; i < valid.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const r of valid.slice(i, i + CHUNK)) {
        const docId = resultKey(r.heat).slice(0, 128);
        batch.set(doc(db, 'plants', plant, 'results', docId), {
          ...sanitizeManualResultForCloud(r),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function deleteCloudPlantResults(
  plant: PlantId,
  heats: string[]
): Promise<void> {
  const ids = heats
    .map((h) => resultKey(h).slice(0, 128))
    .filter((id) => Boolean(id && /^[a-zA-Z0-9_\-]+$/.test(id)));
  if (ids.length === 0) return;
  const path = `plants/${plant}/results`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'plants', plant, 'results', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeRefCounters(raw: unknown): RefCountersMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: RefCountersMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 100)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 1) {
      out[k.slice(0, 40)] = Math.round(v);
    }
  }
  return out;
}

export function subscribePlantRefCounters(
  plant: PlantId,
  onData: (counters: RefCountersMap | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `plants/${plant}/meta/refCounters`;
  return onSnapshot(
    doc(db, 'plants', plant, 'meta', 'refCounters'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onData(sanitizeRefCounters(data.counters));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveCloudPlantRefCounters(
  plant: PlantId,
  counters: RefCountersMap,
  updatedBy: string
): Promise<void> {
  const path = `plants/${plant}/meta/refCounters`;
  try {
    await setDoc(doc(db, 'plants', plant, 'meta', 'refCounters'), {
      counters: sanitizeRefCounters(counters),
      updatedBy: clampText(updatedBy || 'qc-user', 160, 'qc-user'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function buildReportDocId(refNo: string): string {
  const trimmed = refNo.trim() || `MTC-${Date.now()}`;
  let h = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    h ^= trimmed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const suffix = (h >>> 0).toString(36);
  const slug = trimmed
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 110);
  const base = slug || 'report';
  return `${base}_${suffix}`.slice(0, 128);
}

function sanitizeSavedReportPayload(report: SavedReportRecord) {
  const rawId = typeof report.id === 'string' ? report.id.trim() : '';
  const cleanId = /^[a-zA-Z0-9_\-]{1,128}$/.test(rawId)
    ? rawId
    : buildReportDocId(rawId || report.refNo);
  const cleanRefNo = clampText(report.refNo || cleanId, 120, cleanId);
  const cleanParty = clampString(report.party, 200, '').trim();
  const cleanDno = clampString(report.dno, 120, '').trim();
  const cleanTno = clampString(report.tno, 120, '').trim();
  const cleanDdate = clampString(report.ddate, 20, '').trim();
  const cleanGrade = clampText(report.grade || 'B420DWR', 40, 'B420DWR');
  const cleanDias = clampString(report.diametersText, 120, '').trim();
  const cleanHeats = Array.isArray(report.heatNumbers)
    ? report.heatNumbers.map((h) => String(h).trim()).filter(Boolean).slice(0, 100)
    : [];
  const searchRaw = [
    cleanRefNo,
    cleanParty,
    cleanDno,
    cleanTno,
    cleanDdate,
    cleanGrade,
    cleanDias,
    ...cleanHeats,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return {
    id: cleanId,
    plant: report.plant,
    refNo: cleanRefNo,
    party: cleanParty,
    dno: cleanDno,
    tno: cleanTno,
    ddate: cleanDdate,
    grade: cleanGrade,
    diametersText: cleanDias,
    heatNumbers: cleanHeats,
    searchText: searchRaw.slice(0, 1500),
    meta: stripUndefinedDeep({ ...report.meta, ref: cleanRefNo }),
    groups: stripUndefinedDeep(report.groups.slice(0, 100)),
    letterhead: stripUndefinedDeep({
      name: clampString(report.letterhead?.name, 160, DEFAULT_LETTERHEAD.name),
      addr: clampString(report.letterhead?.addr, 300, DEFAULT_LETTERHEAD.addr),
      contact: clampString(report.letterhead?.contact, 200, ''),
      section: clampString(report.letterhead?.section, 160, DEFAULT_LETTERHEAD.section),
      centerStamp: clampString(report.letterhead?.centerStamp, 400, DEFAULT_LETTERHEAD.centerStamp),
      manufacturingRoute: clampString(
        report.letterhead?.manufacturingRoute,
        200,
        DEFAULT_LETTERHEAD.manufacturingRoute
      ),
      footer: clampString(report.letterhead?.footer, 300, ''),
    }),
    leftSignatory: stripUndefinedDeep({
      id: clampString(report.leftSignatory?.id, 80, 'sig-1'),
      name: clampString(report.leftSignatory?.name, 120, ''),
      shortCode: clampString(report.leftSignatory?.shortCode, 16, 'QC'),
      title: clampString(report.leftSignatory?.title, 120, 'Shift In-Charge, QC'),
      company: clampString(report.leftSignatory?.company, 160, 'GPH Ispat Ltd.'),
    }),
    rightSignatory: stripUndefinedDeep({
      name: clampString(report.rightSignatory?.name, 120, ''),
      title: clampString(report.rightSignatory?.title, 120, 'Dy Manager, QC'),
      company: clampString(report.rightSignatory?.company, 160, 'GPH Ispat Ltd.'),
    }),
    calcConfig: stripUndefinedDeep(sanitizeCalcConfigForCloud(report.calcConfig)),
    compactMode: Boolean(report.compactMode),
    rowsPerPage: Math.min(50, Math.max(1, Math.round(Number(report.rowsPerPage) || 18))),
    createdBy: clampText(report.createdBy || 'qc-user', 160, 'qc-user'),
    createdAtMs:
      typeof report.createdAtMs === 'number' && Number.isFinite(report.createdAtMs) && report.createdAtMs > 0
        ? Math.round(report.createdAtMs)
        : Date.now(),
    expiresAtMs:
      typeof report.expiresAtMs === 'number' && Number.isFinite(report.expiresAtMs) && report.expiresAtMs >= 0
        ? Math.round(report.expiresAtMs)
        : 0,
  };
}

function mapCloudSavedReport(
  data: Record<string, unknown>,
  fallbackId: string,
  plant: PlantId
): SavedReportRecord | null {
  const id = typeof data.id === 'string' && data.id ? data.id : fallbackId;
  const refNo = typeof data.refNo === 'string' ? data.refNo : '';
  const groups = Array.isArray(data.groups) ? (data.groups as SavedReportRecord['groups']) : [];
  if (!refNo || groups.length === 0) return null;

  return {
    id,
    plant: data.plant === 'plant2' ? 'plant2' : plant,
    refNo,
    party: typeof data.party === 'string' ? data.party : '',
    dno: typeof data.dno === 'string' ? data.dno : '',
    tno: typeof data.tno === 'string' ? data.tno : '',
    ddate: typeof data.ddate === 'string' ? data.ddate : '',
    grade: typeof data.grade === 'string' ? data.grade : 'B420DWR',
    diametersText: typeof data.diametersText === 'string' ? data.diametersText : '',
    heatNumbers: Array.isArray(data.heatNumbers)
      ? data.heatNumbers.map((h) => String(h))
      : [],
    searchText: typeof data.searchText === 'string' ? data.searchText : '',
    meta: (data.meta as SavedReportRecord['meta']) ?? {
      party: '',
      addr: '',
      dno: '',
      tno: '',
      ddate: '',
      ref: refNo,
      sec: '',
      preparedById: '',
    },
    groups,
    letterhead:
      (data.letterhead as SavedReportRecord['letterhead']) ?? {
        name: DEFAULT_LETTERHEAD.name,
        addr: DEFAULT_LETTERHEAD.addr,
        contact: DEFAULT_LETTERHEAD.contact,
        section: DEFAULT_LETTERHEAD.section,
        centerStamp: DEFAULT_LETTERHEAD.centerStamp,
        manufacturingRoute: DEFAULT_LETTERHEAD.manufacturingRoute,
        footer: DEFAULT_LETTERHEAD.footer,
      },
    leftSignatory:
      (data.leftSignatory as SavedReportRecord['leftSignatory']) ?? {
        id: 'sig-1',
        name: '',
        shortCode: 'QC',
        title: 'Shift In-Charge, QC',
        company: 'GPH Ispat Ltd.',
      },
    rightSignatory:
      (data.rightSignatory as SavedReportRecord['rightSignatory']) ?? {
        name: '',
        title: 'Dy Manager, QC',
        company: 'GPH Ispat Ltd.',
      },
    calcConfig: sanitizeCalcConfigForCloud(data.calcConfig as Partial<CalcConfig> | undefined),
    compactMode: Boolean(data.compactMode),
    rowsPerPage:
      typeof data.rowsPerPage === 'number' && Number.isFinite(data.rowsPerPage)
        ? Math.min(50, Math.max(1, Math.round(data.rowsPerPage)))
        : 18,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAtMs:
      typeof data.createdAtMs === 'number' && Number.isFinite(data.createdAtMs)
        ? data.createdAtMs
        : Date.now(),
    expiresAtMs:
      typeof data.expiresAtMs === 'number' && Number.isFinite(data.expiresAtMs)
        ? data.expiresAtMs
        : 0,
  };
}

export function subscribeSavedReports(
  plant: PlantId,
  onData: (reports: SavedReportRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `plants/${plant}/reports`;
  const q = query(
    collection(db, 'plants', plant, 'reports'),
    orderBy('createdAtMs', 'desc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SavedReportRecord[] = [];
      for (const d of snapshot.docs) {
        const mapped = mapCloudSavedReport(d.data() as Record<string, unknown>, d.id, plant);
        if (mapped) list.push(mapped);
      }
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function fetchAllCloudSavedReports(
  plant: PlantId
): Promise<SavedReportRecord[]> {
  const path = `plants/${plant}/reports`;
  try {
    const q = query(collection(db, 'plants', plant, 'reports'), orderBy('createdAtMs', 'desc'));
    const snap = await getDocs(q);
    const list: SavedReportRecord[] = [];
    for (const d of snap.docs) {
      const mapped = mapCloudSavedReport(d.data() as Record<string, unknown>, d.id, plant);
      if (mapped) list.push(mapped);
    }
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudSavedReport(
  plant: PlantId,
  report: SavedReportRecord
): Promise<SavedReportRecord> {
  const payload = sanitizeSavedReportPayload({ ...report, plant });
  const path = `plants/${plant}/reports/${payload.id}`;
  try {
    const ref = doc(db, 'plants', plant, 'reports', payload.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudSavedReport(
  plant: PlantId,
  reportId: string
): Promise<void> {
  if (!reportId || !/^[a-zA-Z0-9_\-]+$/.test(reportId)) return;
  const path = `plants/${plant}/reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'plants', plant, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeExpiredCloudReports(
  plant: PlantId,
  cutoffMs: number
): Promise<string[]> {
  if (!Number.isFinite(cutoffMs) || cutoffMs <= 0) return [];
  const path = `plants/${plant}/reports`;
  try {
    const q = query(
      collection(db, 'plants', plant, 'reports'),
      where('createdAtMs', '<', cutoffMs)
    );
    const snap = await getDocs(q);
    if (snap.empty) return [];
    const deletedIds = snap.docs.map((d) => d.id);
    const CHUNK = 400;
    for (let i = 0; i < snap.docs.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const d of snap.docs.slice(i, i + CHUNK)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    return deletedIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
