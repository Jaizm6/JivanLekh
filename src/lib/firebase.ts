import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Primary Firebase app exclusively for Jivanlekh Cloud
const primaryApp: FirebaseApp =
  getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);

export const db: Firestore = getFirestore(
  primaryApp,
  firebaseConfig.firestoreDatabaseId
);
export const auth: Auth = getAuth(primaryApp);

// Secondary isolated Firebase app instance strictly for Google Drive OAuth.
// Connecting Google Drive NEVER triggers onAuthStateChanged(auth) on Jivanlekh Cloud.
const gdriveOAuthApp: FirebaseApp =
  getApps().find((a) => a.name === 'jivanlekh-gdrive-oauth') ??
  initializeApp(firebaseConfig, 'jivanlekh-gdrive-oauth');

export const gdriveAuth: Auth = getAuth(gdriveOAuthApp);

const cloudGoogleProvider = new GoogleAuthProvider();
cloudGoogleProvider.setCustomParameters({ prompt: 'select_account' });

const googleDriveProvider = new GoogleAuthProvider();
googleDriveProvider.addScope('https://www.googleapis.com/auth/drive.appdata');
googleDriveProvider.setCustomParameters({ prompt: 'select_account' });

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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error(
        'Firebase client is offline. Please verify your Firebase configuration.'
      );
    }
    return false;
  }
}

void testConnection();

export async function signInJivanlekhCloud(): Promise<User> {
  const result = await signInWithPopup(auth, cloudGoogleProvider);
  return result.user;
}

export async function signOutJivanlekhCloud(): Promise<void> {
  await signOut(auth);
}

export interface IsolatedGoogleDriveSession {
  email: string;
  displayName: string;
  accessToken: string | null;
  uid: string;
}

export async function connectGoogleDriveIsolated(): Promise<IsolatedGoogleDriveSession> {
  const result = await signInWithPopup(gdriveAuth, googleDriveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  return {
    email: result.user.email || 'Google Drive Account',
    displayName: result.user.displayName || 'Google Drive',
    accessToken: credential?.accessToken ?? null,
    uid: result.user.uid,
  };
}

export async function disconnectGoogleDriveIsolated(): Promise<void> {
  try {
    await signOut(gdriveAuth);
  } catch {
    // Ignore secondary signout cleanup errors
  }
}
