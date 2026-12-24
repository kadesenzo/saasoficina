import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  getDocFromServer,
  onSnapshot, 
  collection, 
  getDocs, 
  enableIndexedDbPersistence 
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Auth
export const auth = getAuth(app);

// Initialize Firestore with custom databaseId if configured
export const db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// Validate connection to Firestore as mandated by skill
if (typeof window !== 'undefined') {
  async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.warn("Aviso de conectividade Firebase Firestore:", error.message);
      }
    }
  }
  testConnection();
}

// Enable offline persistence in browser if supported
if (typeof window !== 'undefined') {
  try {
    enableIndexedDbPersistence(db).catch((err) => {
      if (err.code === 'failed-precondition') {
        console.warn('Firestore offline persistence warning: multiple tabs open.');
      } else if (err.code === 'unimplemented') {
        console.warn('Firestore offline persistence is not supported in this browser.');
      }
    });
  } catch (e) {
    // ignore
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function stripUndefinedForFirestore(value: any): any {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item !== 'undefined')
      .map((item) => stripUndefinedForFirestore(item));
  }
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== 'undefined') {
      clean[k] = stripUndefinedForFirestore(v);
    }
  }
  return clean;
}

function assertValidFirestoreId(value: string, label: string): string {
  const clean = String(value || '').trim();
  if (!clean || !/^[a-zA-Z0-9_\-]+$/.test(clean) || clean.length > 128) {
    throw new Error(`Identificador Firestore inválido para ${label}.`);
  }
  return clean;
}

/**
 * Auth-gated multi-tenant write to /organizations/{orgId}/collections/{collectionKey}
 */
export async function saveOrgCollectionDoc(orgId: string, collectionKey: string, value: any): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return; // Cloud mirror requires verified Firebase Auth user
  }
  const safeOrg = assertValidFirestoreId(orgId, 'orgId');
  const safeKey = assertValidFirestoreId(collectionKey, 'collectionKey');
  const pathForWrite = `organizations/${safeOrg}/collections/${safeKey}`;
  try {
    const colRef = doc(db, 'organizations', safeOrg, 'collections', safeKey);
    await setDoc(
      colRef,
      {
        organizationId: safeOrg,
        key: safeKey,
        data: stripUndefinedForFirestore(value),
        updatedAt: new Date().toISOString(),
        updatedBy: auth.currentUser.uid
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathForWrite);
  }
}

/**
 * Auth-gated multi-tenant read from /organizations/{orgId}/collections
 */
export async function fetchOrgCollectionDocs(orgId: string): Promise<Record<string, any> | null> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return null;
  }
  const safeOrg = assertValidFirestoreId(orgId, 'orgId');
  const pathForList = `organizations/${safeOrg}/collections`;
  try {
    const snap = await getDocs(collection(db, 'organizations', safeOrg, 'collections'));
    const result: Record<string, any> = {};
    snap.forEach((d) => {
      const colData = d.data();
      if (colData && typeof colData.data !== 'undefined') {
        result[d.id] = colData.data;
      }
    });
    return Object.keys(result).length > 0 ? result : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, pathForList);
    return null;
  }
}

/**
 * Auth-gated real-time subscription to a specific organization collection document
 */
export function subscribeOrgCollectionDoc(
  orgId: string,
  collectionKey: string,
  onUpdate: (data: any) => void
): () => void {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return () => {};
  }
  const safeOrg = assertValidFirestoreId(orgId, 'orgId');
  const safeKey = assertValidFirestoreId(collectionKey, 'collectionKey');
  const pathForSubscribe = `organizations/${safeOrg}/collections/${safeKey}`;
  const docRef = doc(db, 'organizations', safeOrg, 'collections', safeKey);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const docData = snapshot.data();
        if (docData && typeof docData.data !== 'undefined') {
          onUpdate(docData.data);
        }
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, pathForSubscribe);
    }
  );
}

/**
 * Check if current Firebase Auth user has membership document inside orgId
 */
export async function ensureOrgMemberAccess(orgId: string): Promise<boolean> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return false;
  const safeOrg = assertValidFirestoreId(orgId, 'orgId');
  const memberPath = `organizations/${safeOrg}/members/${auth.currentUser.uid}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', safeOrg, 'members', auth.currentUser.uid));
    return snap.exists() && snap.data()?.active === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, memberPath);
    return false;
  }
}

// Legacy exports kept only as safe no-ops to prevent accidental unauthenticated writes
export const WORKSHOP_DOC_ID = 'deprecated_shared_database_disabled';

export async function saveWorkshopFieldToCloud(_key: string, _value: any): Promise<void> {
  return;
}

export async function fetchAllWorkshopDataFromCloud(): Promise<Record<string, any> | null> {
  return null;
}

export function subscribeToWorkshopCloud(_onUpdate: (data: Record<string, any>) => void): () => void {
  return () => {};
}

export default db;
