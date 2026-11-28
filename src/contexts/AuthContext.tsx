import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  ensureBootstrapAdminRecord,
  googleProvider,
  normalizeEmail,
  submitAccessRequest,
  subscribeOwnAccessRequest,
  subscribeOwnAllowlist,
  type AccessRequestRecord,
  type AllowlistUserRecord,
} from '../lib/firebase';

export type AuthStatus =
  | 'loading'
  | 'signed_out'
  | 'email_unverified'
  | 'checking'
  | 'authorized'
  | 'unauthorized'
  | 'disabled'
  | 'error';

interface AuthContextValue {
  firebaseUser: User | null;
  authStatus: AuthStatus;
  authError: string;
  userProfile: AllowlistUserRecord | null;
  accessRequest: AccessRequestRecord | null;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<void>;
  requestAccess: (note: string) => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const AUTH_PROFILE_CACHE_KEY = 'mtc_cached_auth_profile_v1';

interface CachedAuthProfile {
  uid: string;
  email: string;
  profile: AllowlistUserRecord;
}

function readCachedProfile(uid: string, email: string): AllowlistUserRecord | null {
  try {
    const raw = localStorage.getItem(AUTH_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAuthProfile;
    if (
      parsed &&
      parsed.uid === uid &&
      parsed.email === email &&
      parsed.profile &&
      parsed.profile.active === true
    ) {
      return parsed.profile;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedProfile(uid: string, email: string, profile: AllowlistUserRecord): void {
  try {
    const payload: CachedAuthProfile = { uid, email, profile };
    localStorage.setItem(AUTH_PROFILE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

function clearCachedProfile(): void {
  try {
    localStorage.removeItem(AUTH_PROFILE_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Browser blocked the sign-in popup. Please allow popups for this site.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please use Sign In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Please use Google Sign-In or enable Email/Password.';
    case 'auth/unauthorized-domain': {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'current domain';
      return `auth/unauthorized-domain: "${host}" is not listed in Firebase Authorized Domains.`;
    }
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState('');
  const [userProfile, setUserProfile] = useState<AllowlistUserRecord | null>(null);
  const [accessRequest, setAccessRequest] = useState<AccessRequestRecord | null>(null);
  const [verificationTick, setVerificationTick] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthError('');
      if (!user) {
        clearCachedProfile();
        setUserProfile(null);
        setAccessRequest(null);
        setAuthStatus('signed_out');
      } else if (!user.emailVerified) {
        setUserProfile(null);
        setAccessRequest(null);
        setAuthStatus('email_unverified');
      } else {
        const email = normalizeEmail(user.email || '');
        const cached = email ? readCachedProfile(user.uid, email) : null;
        if (cached) {
          setUserProfile(cached);
          setAuthStatus('authorized');
        } else {
          setAuthStatus('checking');
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return;
    }

    const email = normalizeEmail(firebaseUser.email || '');
    if (!email) {
      clearCachedProfile();
      setAuthStatus('unauthorized');
      return;
    }

    let cancelled = false;
    let unsubRequest: (() => void) | null = null;
    const cachedProfile = readCachedProfile(firebaseUser.uid, email);

    if (email === BOOTSTRAP_ADMIN_EMAIL) {
      void ensureBootstrapAdminRecord(firebaseUser).catch((err) => {
        if (!cancelled) {
          console.error('Bootstrap admin seed warning:', err);
        }
      });
    }

    const unsubAllowlist = subscribeOwnAllowlist(
      email,
      (record) => {
        if (cancelled) return;
        if (record) {
          setUserProfile(record);
          if (record.active) {
            writeCachedProfile(firebaseUser.uid, email, record);
            setAuthStatus('authorized');
            if (unsubRequest) {
              unsubRequest();
              unsubRequest = null;
            }
            setAccessRequest(null);
          } else {
            clearCachedProfile();
            setAuthStatus('disabled');
          }
          return;
        }

        if (email === BOOTSTRAP_ADMIN_EMAIL) {
          const fallbackAdmin: AllowlistUserRecord = {
            email,
            displayName: firebaseUser.displayName || 'Primary Admin',
            role: 'admin',
            active: true,
            addedBy: 'system',
          };
          writeCachedProfile(firebaseUser.uid, email, fallbackAdmin);
          setUserProfile(fallbackAdmin);
          setAuthStatus('authorized');
          return;
        }

        clearCachedProfile();
        setUserProfile(null);
        setAuthStatus('unauthorized');
        if (!unsubRequest) {
          unsubRequest = subscribeOwnAccessRequest(
            email,
            (reqRecord) => {
              if (!cancelled) setAccessRequest(reqRecord);
            },
            (reqErr) => {
              if (!cancelled) console.error('Access request lookup error:', reqErr);
            }
          );
        }
      },
      (err) => {
        if (cancelled) return;
        if (email === BOOTSTRAP_ADMIN_EMAIL) {
          const fallbackAdmin: AllowlistUserRecord = {
            email,
            displayName: firebaseUser.displayName || 'Primary Admin',
            role: 'admin',
            active: true,
            addedBy: 'system',
          };
          writeCachedProfile(firebaseUser.uid, email, fallbackAdmin);
          setUserProfile(fallbackAdmin);
          setAuthStatus('authorized');
          return;
        }
        if (cachedProfile) {
          setUserProfile(cachedProfile);
          setAuthStatus('authorized');
          return;
        }
        setAuthError(err instanceof Error ? err.message : 'Could not verify authorization.');
        setAuthStatus('error');
      }
    );

    return () => {
      cancelled = true;
      unsubAllowlist();
      if (unsubRequest) unsubRequest();
    };
  }, [firebaseUser, verificationTick]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      throw err;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      throw err;
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthError('');
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
        }
        await sendEmailVerification(cred.user);
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        throw err;
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError('');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      throw err;
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    setAuthError('');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      throw err;
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    setAuthError('');
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    if (refreshed?.emailVerified) {
      setAuthStatus('checking');
      setVerificationTick((n) => n + 1);
    }
  }, []);

  const requestAccess = useCallback(async (note: string) => {
    if (!auth.currentUser) return;
    setAuthError('');
    await submitAccessRequest(auth.currentUser, note);
  }, []);

  const logout = useCallback(async () => {
    setAuthError('');
    clearCachedProfile();
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(''), []);

  const isAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    const email = normalizeEmail(firebaseUser.email || '');
    if (email === BOOTSTRAP_ADMIN_EMAIL) return true;
    return Boolean(userProfile && userProfile.active && userProfile.role === 'admin');
  }, [firebaseUser, userProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      authStatus,
      authError,
      userProfile,
      accessRequest,
      isAdmin,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationStatus,
      requestAccess,
      logout,
      clearAuthError,
    }),
    [
      firebaseUser,
      authStatus,
      authError,
      userProfile,
      accessRequest,
      isAdmin,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationStatus,
      requestAccess,
      logout,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
