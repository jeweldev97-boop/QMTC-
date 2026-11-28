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
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_AGT_GRADE_RANGES, DEFAULT_CALC_CONFIG } from '../data/standards';
import { deriveShortCode } from './refNumber';
import {
  DEFAULT_ADMIN_LOCK,
  DEFAULT_APP_BRANDING,
  DEFAULT_HERO_BG,
  DEFAULT_LETTERHEAD,
  DEFAULT_PLANTS_CONFIG,
  DEFAULT_RIGHT_SIGNATORY,
  DEFAULT_SIGNATORIES,
  LEGACY_DEFAULT_HERO_BG,
} from './storage';
import type {
  AdminLockConfig,
  AppBranding,
  CalcConfig,
  GradeAgtRange,
  Letterhead,
  PlantId,
  PlantsConfig,
  RightSignatory,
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
