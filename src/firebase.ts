import { registerPlugin } from '@capacitor/core';
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isNativeCapacitorApp } from './config/api';
import { getActiveSlotIndex, getSlotAppName } from './utils/multiAccount';

interface AngelNativeGoogleAuthPlugin {
  signIn(options: { serverClientId: string }): Promise<{
    idToken: string;
    email?: string;
    displayName?: string;
    photoUrl?: string;
  }>;
  signOut(): Promise<void>;
}

const AngelNativeGoogleAuth = registerPlugin<AngelNativeGoogleAuthPlugin>('AngelNativeGoogleAuth');

export const activeSlotIndex = getActiveSlotIndex();
const activeAppName = getSlotAppName(activeSlotIndex);

function getOrCreateFirebaseApp(appName?: string): FirebaseApp {
  const existing = getApps().find((a) => (appName ? a.name === appName : a.name === '[DEFAULT]'));
  if (existing) return existing;
  return appName ? initializeApp(firebaseConfig, appName) : initializeApp(firebaseConfig);
}

const app = getOrCreateFirebaseApp(activeAppName);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = dbInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Auto-recover cleanly if Firestore JS SDK ever hits a fatal WatchStream internal assertion (ca9 / b815)
const FIRESTORE_RECOVERY_KEY = 'angel_firestore_assertion_reload_ms';
let firestoreRecoveryInstalled = false;

export function isFirestoreInternalAssertionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('INTERNAL ASSERTION FAILED') &&
    (msg.includes('ca9') || msg.includes('b815') || msg.includes('Unexpected state'))
  );
}

function triggerGuardedFirestoreRecovery(): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(FIRESTORE_RECOVERY_KEY) || '0');
    if (now - last < 15000) return;
    window.sessionStorage.setItem(FIRESTORE_RECOVERY_KEY, String(now));
    window.location.reload();
  } catch {
    // Ignore restricted storage environments
  }
}

if (typeof window !== 'undefined' && !firestoreRecoveryInstalled) {
  firestoreRecoveryInstalled = true;
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreInternalAssertionError(event.reason)) {
      event.preventDefault();
      triggerGuardedFirestoreRecovery();
    }
  });
  window.addEventListener('error', (event) => {
    if (isFirestoreInternalAssertionError(event.error || event.message)) {
      event.preventDefault();
      triggerGuardedFirestoreRecovery();
    }
  });
}

async function signInWithGoogleOnAuth(targetAuth: Auth): Promise<User> {
  if (isNativeCapacitorApp()) {
    const serverClientId = (
      (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || ''
    ).trim();
    if (!serverClientId) {
      const cfgErr = new Error(
        'Google Sign-In Web Client ID is missing from app configuration.'
      ) as Error & { code?: string };
      cfgErr.code = 'CONFIG_ERROR';
      throw cfgErr;
    }

    const nativeResult = await AngelNativeGoogleAuth.signIn({ serverClientId });
    if (!nativeResult?.idToken) {
      throw new Error('Google Sign-In did not return a valid token. Please try again.');
    }
    const credential = GoogleAuthProvider.credential(nativeResult.idToken);
    const userCred = await signInWithCredential(targetAuth, credential);
    return userCred.user;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(targetAuth, provider);
  return cred.user;
}

export function getAuthForSlot(slotIndex: number): Auth {
  if (slotIndex === activeSlotIndex) return auth;
  const slotApp = getOrCreateFirebaseApp(getSlotAppName(slotIndex));
  return getAuth(slotApp);
}

const ANGEL_AUTH_ALIAS_TAG = '+angellive';
const ANGEL_AUTH_SUBTAG = '-angellive';

/**
 * Maps a user's real email (e.g. "user@gmail.com") to an Angel Live-scoped
 * Firebase Auth email ("user+angellive@gmail.com") so Angel Live email/password
 * accounts stay 100% isolated from other apps (Alpha Mate, Pardes Party) that
 * share the same Firebase project, while still routing password-reset emails
 * straight into the user's real inbox.
 */
export function toAngelLiveAuthEmail(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (!domain) return clean;
  if (
    local.endsWith(ANGEL_AUTH_ALIAS_TAG) ||
    (local.includes('+') && local.endsWith(ANGEL_AUTH_SUBTAG))
  ) {
    return clean;
  }
  const scopedLocal = local.includes('+')
    ? `${local}${ANGEL_AUTH_SUBTAG}`
    : `${local}${ANGEL_AUTH_ALIAS_TAG}`;
  return `${scopedLocal}@${domain}`;
}

/**
 * Strips the internal Angel Live auth alias back to the user's clean real email.
 */
export function toDisplayEmail(authOrRealEmail?: string | null): string {
  const clean = (authOrRealEmail || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.endsWith(ANGEL_AUTH_ALIAS_TAG)) {
    local = local.slice(0, -ANGEL_AUTH_ALIAS_TAG.length);
  } else if (local.includes('+') && local.endsWith(ANGEL_AUTH_SUBTAG)) {
    local = local.slice(0, -ANGEL_AUTH_SUBTAG.length);
  }
  return `${local}@${domain}`;
}

function isCredentialFallbackCode(code: string): boolean {
  return (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  );
}

export async function signInAccountIntoSlot(params: {
  slotIndex: number;
  mode: 'google' | 'email_signin' | 'email_signup';
  email?: string;
  password?: string;
  displayName?: string;
}): Promise<User> {
  const slotAuth = getAuthForSlot(params.slotIndex);
  if (params.mode === 'google') {
    return signInWithGoogleOnAuth(slotAuth);
  }
  const cleanEmail = (params.email || '').trim().toLowerCase();
  const scopedEmail = toAngelLiveAuthEmail(cleanEmail);
  if (params.mode === 'email_signup') {
    const cred = await createUserWithEmailAndPassword(
      slotAuth,
      scopedEmail,
      params.password || ''
    );
    if (params.displayName?.trim()) {
      await updateProfile(cred.user, { displayName: params.displayName.trim() });
    }
    return cred.user;
  }
  try {
    const cred = await signInWithEmailAndPassword(slotAuth, scopedEmail, params.password || '');
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (scopedEmail !== cleanEmail && isCredentialFallbackCode(code)) {
      const cred = await signInWithEmailAndPassword(slotAuth, cleanEmail, params.password || '');
      return cred.user;
    }
    throw err;
  }
}

export async function signOutAccountSlot(slotIndex: number): Promise<void> {
  const slotAuth = getAuthForSlot(slotIndex);
  await signOut(slotAuth);
  if (isNativeCapacitorApp()) {
    void AngelNativeGoogleAuth.signOut().catch(() => undefined);
  }
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await deleteUser(user);
}

export async function hashRecoveryCode(code: string): Promise<string> {
  const clean = code.trim();
  const data = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isOfflineError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('network error')
  );
}

let lastReconnectAttemptMs = 0;

export async function reconnectFirestore(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastReconnectAttemptMs < 15000) return;
  lastReconnectAttemptMs = now;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if already enabled
  }
}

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

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  return signInWithGoogleOnAuth(auth);
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<User> {
  const scopedEmail = toAngelLiveAuthEmail(params.email);
  const cred = await createUserWithEmailAndPassword(auth, scopedEmail, params.password);
  if (params.displayName.trim()) {
    await updateProfile(cred.user, { displayName: params.displayName.trim() });
  }
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const scopedEmail = toAngelLiveAuthEmail(cleanEmail);
  try {
    const cred = await signInWithEmailAndPassword(auth, scopedEmail, password);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (scopedEmail !== cleanEmail && isCredentialFallbackCode(code)) {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      return cred.user;
    }
    throw err;
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const scopedEmail = toAngelLiveAuthEmail(cleanEmail);
  try {
    await sendPasswordResetEmail(auth, scopedEmail);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (scopedEmail !== cleanEmail && code === 'auth/user-not-found') {
      await sendPasswordResetEmail(auth, cleanEmail);
      return;
    }
    throw err;
  }
}

export async function completePasswordResetWithCode(
  oobCode: string,
  newPassword: string
): Promise<void> {
  await confirmPasswordReset(auth, oobCode.trim(), newPassword);
}

export async function setOrUpdateAccountPassword(newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to update your password.');
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  if (hasPasswordProvider) {
    await updatePassword(user, newPassword);
  } else {
    if (!user.email) {
      throw new Error('No email address is linked to this account.');
    }
    const credential = EmailAuthProvider.credential(user.email, newPassword);
    await linkWithCredential(user, credential);
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
  if (isNativeCapacitorApp()) {
    void AngelNativeGoogleAuth.signOut().catch(() => undefined);
  }
}

export function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password -> Enable).';
    case 'auth/email-already-in-use':
      return 'This email is already registered in Angel Live. Sign in below or use Forgot Password to set a new password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials or use Forgot Password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return 'This password reset link has expired or was already used. Please request a new reset OTP.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before changing your password.';
    case 'auth/popup-closed-by-user':
    case 'CANCELLED':
      return 'Google sign-in was cancelled.';
    case 'NO_CREDENTIAL':
      return 'No Google account found on this device. Please add a Google account in Android Settings or sign in with Email.';
    case 'PROVIDER_UNAVAILABLE':
      return 'Google Play Services is unavailable or outdated on this device. Please update Google Play Services or sign in with Email.';
    case 'CONFIG_ERROR':
      return 'Google Sign-In needs your Android release SHA-1 & SHA-256 fingerprints added to com.angellive.app in Firebase Console.';
    case 'UNIMPLEMENTED':
      return 'Please rebuild and install the latest Android APK to enable native Google Sign-In.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Please allow popups or sign in with Email & Password.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet authorized in Firebase Console (Authentication -> Settings -> Authorized domains). You can add your live domain there or sign in with Email & Password.';
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your internet connection and try again.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

// Validation helpers synchronized verbatim with firebase-blueprint.json
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const USERNAME_PATTERN = /^[a-zA-Z0-9_.]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 30);
  return cleaned;
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function clampArray<T>(items: T[], maxLen: number): T[] {
  return items.slice(0, maxLen);
}

export function toCompactAvatarUrl(url?: string): string {
  const clean = (url || '').trim();
  if (!clean || clean.startsWith('data:') || clean.length > 500) return '';
  return clean;
}

