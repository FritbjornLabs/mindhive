import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
export type { User };
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  getDocFromServer,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../../firebase-applet-config.json';

function loadActiveFirebaseConfig() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('user_firebase_config') : null;
    if (raw && raw.trim()) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return { ...defaultFirebaseConfig, ...parsed };
      }
    }
  } catch (e) {
    console.warn('Invalid custom Firebase config in localStorage, falling back to default:', e);
  }
  return defaultFirebaseConfig;
}

const firebaseConfig = loadActiveFirebaseConfig();
const app = initializeApp(firebaseConfig);
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const activeFirebaseProjectId: string = firebaseConfig.projectId || '';

// Complete redirect sign-in if returning from mobile OAuth redirect
getRedirectResult(auth).catch((err) => {
  console.warn('Firebase redirect auth check:', err?.code || err?.message);
});

// Validate connection to Firestore on boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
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

// Sanitize ID to match ^[a-zA-Z0-9_\-]+$ and max 128 chars
export function sanitizeFirestoreId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export async function signInWithGoogleCloud(): Promise<User | null> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Domain "${host}" is not authorized in Firebase project "${activeFirebaseProjectId}". Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains (or paste your own Firebase config in Settings).`
      );
    }
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signOutFromCloud(): Promise<void> {
  await firebaseSignOut(auth);
}

export function onCloudAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export interface CloudForensicSession {
  id: string;
  ownerId: string;
  title: string;
  incidentType?: string;
  status: 'active' | 'archived';
  locationText?: string;
  surroundingsSummary: string;
  ocrSignsSummary?: string;
  detectedTagsSummary?: string;
  objectsSummary?: string;
  transcriptSummary?: string;
  integrityHash: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface CloudForensicObservation {
  id: string;
  ownerId: string;
  sessionId: string;
  timestampStr: string;
  cameraMode?: string;
  surroundingsDescription: string;
  recognizedObjects?: string;
  signsAndOcr?: string;
  tagNumbers?: string;
  individualsDescription?: string;
  audioTranscript?: string;
  acousticNotes?: string;
  gpsLocation?: string;
  createdAt?: any;
}

/**
 * Create a new Cloud Forensic Surveillance Session in Firestore
 */
export async function createCloudForensicSession(params: {
  sessionId: string;
  title: string;
  incidentType?: string;
  locationText?: string;
  surroundingsSummary?: string;
  integrityHash?: string;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const cleanId = sanitizeFirestoreId(params.sessionId);
  const path = `forensicSessions/${cleanId}`;

  const payload = {
    ownerId: user.uid.slice(0, 128),
    title: (params.title || 'Emergency 360 Forensic Surveillance').slice(0, 300),
    incidentType: (params.incidentType || 'emergency_surveillance').slice(0, 100),
    status: 'active' as const,
    locationText: (params.locationText || 'GPS Telemetry Active').slice(0, 500),
    surroundingsSummary: (params.surroundingsSummary || 'Initializing 360° Front + Back Camera & Microphone Surveillance...').slice(0, 5000),
    ocrSignsSummary: '',
    detectedTagsSummary: '',
    objectsSummary: '',
    transcriptSummary: '',
    integrityHash: (params.integrityHash || `MH-SHA256-${Date.now().toString(16).toUpperCase()}`).slice(0, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'forensicSessions', cleanId), payload);
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Update an active Cloud Forensic Session with cumulative summaries
 */
export async function updateCloudForensicSession(
  sessionId: string,
  updates: {
    title?: string;
    locationText?: string;
    surroundingsSummary: string;
    ocrSignsSummary?: string;
    detectedTagsSummary?: string;
    objectsSummary?: string;
    transcriptSummary?: string;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanId = sanitizeFirestoreId(sessionId);
  const path = `forensicSessions/${cleanId}`;

  const payload: Record<string, any> = {
    surroundingsSummary: (updates.surroundingsSummary || 'Surveillance active.').slice(0, 5000),
    ocrSignsSummary: (updates.ocrSignsSummary || '').slice(0, 5000),
    detectedTagsSummary: (updates.detectedTagsSummary || '').slice(0, 2000),
    objectsSummary: (updates.objectsSummary || '').slice(0, 3000),
    transcriptSummary: (updates.transcriptSummary || '').slice(0, 10000),
    updatedAt: serverTimestamp(),
  };

  if (updates.title) {
    payload.title = updates.title.slice(0, 300);
  }
  if (updates.locationText !== undefined) {
    payload.locationText = updates.locationText.slice(0, 500);
  }

  try {
    await updateDoc(doc(db, 'forensicSessions', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Seal and archive a Cloud Forensic Session
 */
export async function archiveCloudForensicSession(
  sessionId: string,
  finalSummaries: {
    surroundingsSummary: string;
    ocrSignsSummary: string;
    detectedTagsSummary: string;
    objectsSummary: string;
    transcriptSummary: string;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanId = sanitizeFirestoreId(sessionId);
  const path = `forensicSessions/${cleanId}`;

  try {
    await updateDoc(doc(db, 'forensicSessions', cleanId), {
      status: 'archived',
      surroundingsSummary: (finalSummaries.surroundingsSummary || 'Archived session.').slice(0, 5000),
      ocrSignsSummary: (finalSummaries.ocrSignsSummary || '').slice(0, 5000),
      detectedTagsSummary: (finalSummaries.detectedTagsSummary || '').slice(0, 2000),
      objectsSummary: (finalSummaries.objectsSummary || '').slice(0, 3000),
      transcriptSummary: (finalSummaries.transcriptSummary || '').slice(0, 10000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Log an individual timestamped 360° Forensic Observation to Firestore
 */
export async function addCloudForensicObservation(params: {
  sessionId: string;
  observationId: string;
  timestampStr: string;
  cameraMode: string;
  surroundingsDescription: string;
  recognizedObjects: string;
  signsAndOcr: string;
  tagNumbers: string;
  individualsDescription: string;
  audioTranscript: string;
  acousticNotes: string;
  gpsLocation: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanSessionId = sanitizeFirestoreId(params.sessionId);
  const cleanObsId = sanitizeFirestoreId(params.observationId);
  const path = `forensicSessions/${cleanSessionId}/observations/${cleanObsId}`;

  const payload = {
    ownerId: user.uid.slice(0, 128),
    sessionId: cleanSessionId,
    timestampStr: (params.timestampStr || '00:00:00').slice(0, 50),
    cameraMode: (params.cameraMode || '360_dual_front_back').slice(0, 64),
    surroundingsDescription: (params.surroundingsDescription || 'Observed scene.').slice(0, 4000),
    recognizedObjects: (params.recognizedObjects || '').slice(0, 2000),
    signsAndOcr: (params.signsAndOcr || '').slice(0, 2000),
    tagNumbers: (params.tagNumbers || '').slice(0, 1000),
    individualsDescription: (params.individualsDescription || '').slice(0, 2000),
    audioTranscript: (params.audioTranscript || '').slice(0, 3000),
    acousticNotes: (params.acousticNotes || '').slice(0, 1000),
    gpsLocation: (params.gpsLocation || '').slice(0, 300),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'forensicSessions', cleanSessionId, 'observations', cleanObsId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Delete a Cloud Forensic Session
 */
export async function deleteCloudForensicSession(sessionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanId = sanitizeFirestoreId(sessionId);
  const path = `forensicSessions/${cleanId}`;

  try {
    await deleteDoc(doc(db, 'forensicSessions', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribe to the authenticated user's Cloud Forensic Sessions
 */
export function subscribeToUserForensicSessions(
  userId: string,
  onData: (sessions: CloudForensicSession[]) => void
) {
  const path = 'forensicSessions';
  const q = query(
    collection(db, 'forensicSessions'),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudForensicSession[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CloudForensicSession, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/**
 * Subscribe to observations inside a specific Cloud Forensic Session
 */
export function subscribeToSessionObservations(
  sessionId: string,
  userId: string,
  onData: (observations: CloudForensicObservation[]) => void
) {
  const cleanSessionId = sanitizeFirestoreId(sessionId);
  const path = `forensicSessions/${cleanSessionId}/observations`;
  const q = query(
    collection(db, 'forensicSessions', cleanSessionId, 'observations'),
    where('ownerId', '==', userId),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudForensicObservation[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CloudForensicObservation, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
