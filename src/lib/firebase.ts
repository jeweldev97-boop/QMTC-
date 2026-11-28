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
