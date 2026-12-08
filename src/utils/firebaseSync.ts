import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { CloudConfig, GradebookState } from '../types/gradebook';
import {
  buildFirestoreWorkspacePayload,
  computeWorkspaceSignature,
  decideWorkspaceSyncAction,
  extractRemoteClientUpdatedAt,
  hydrateStateFromCloudDoc,
  sanitizeIdForFirestore,
  stripUndefinedDeep,
  syncActiveGroupSnapshot,
  type LocalSyncMeta,
  type SyncDecision,
  type WorkspaceFirestoreData,
} from './firebaseSyncPure';

export {
  buildFirestoreWorkspacePayload,
  computeWorkspaceSignature,
  decideWorkspaceSyncAction,
  extractRemoteClientUpdatedAt,
  hydrateStateFromCloudDoc,
  sanitizeIdForFirestore,
  stripUndefinedDeep,
  syncActiveGroupSnapshot,
  type LocalSyncMeta,
  type SyncDecision,
  type WorkspaceFirestoreData,
};

export const PRIMARY_GRADEBOOK_DOC_ID = 'primary';

export async function ensureUserProfile(user: User): Promise<void> {
  const profilePath = `users/${user.uid}`;
  const profileRef = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Guru').slice(0, 120);
  const email = (user.email || '').slice(0, 160);

  try {
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as { displayName?: string; email?: string };
      if (existing.displayName !== displayName || existing.email !== email) {
        await updateDoc(profileRef, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

function isNotFoundFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'not-found' ||
    msg.includes('No document to update') ||
    msg.includes('NOT_FOUND')
  );
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  const msg = error instanceof Error ? error.message : String(error);
  return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

export async function saveWorkspaceToCloud(
  uid: string,
  state: GradebookState,
  clientUpdatedAt = Date.now()
): Promise<{ created: boolean }> {
  const workspacePath = `users/${uid}/gradebooks/${PRIMARY_GRADEBOOK_DOC_ID}`;
  const workspaceRef = doc(db, 'users', uid, 'gradebooks', PRIMARY_GRADEBOOK_DOC_ID);
  const payload = buildFirestoreWorkspacePayload(uid, state, clientUpdatedAt);

  const performWrite = async (): Promise<{ created: boolean }> => {
    try {
      await updateDoc(workspaceRef, {
        version: payload.version,
        activeGroupId: payload.activeGroupId,
        activeTabId: payload.activeTabId,
        schoolName: payload.schoolName,
        teacherName: payload.teacherName,
        identity: payload.identity,
        students: payload.students,
        subjects: payload.subjects,
        overallTargetRanks: payload.overallTargetRanks,
        groups: payload.groups,
        updatedAt: serverTimestamp(),
      });
      return { created: false };
    } catch (updateErr) {
      if (isNotFoundFirestoreError(updateErr)) {
        await setDoc(workspaceRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { created: true };
      }
      throw updateErr;
    }
  };

  try {
    return await performWrite();
  } catch (error) {
    if (isPermissionDeniedError(error) && auth.currentUser && auth.currentUser.uid === uid) {
      try {
        await ensureUserProfile(auth.currentUser);
        return await performWrite();
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.WRITE, workspacePath);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, workspacePath);
  }
}

export async function fetchWorkspaceFromCloud(
  uid: string,
  currentCloudConfig: CloudConfig
): Promise<GradebookState | null> {
  const workspacePath = `users/${uid}/gradebooks/${PRIMARY_GRADEBOOK_DOC_ID}`;
  const workspaceRef = doc(db, 'users', uid, 'gradebooks', PRIMARY_GRADEBOOK_DOC_ID);

  try {
    const snap = await getDoc(workspaceRef);
    if (!snap.exists()) {
      return null;
    }
    return hydrateStateFromCloudDoc(
      snap.data() as Record<string, unknown>,
      currentCloudConfig
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }
}

export function subscribeWorkspace(
  uid: string,
  getCurrentCloudConfig: () => CloudConfig,
  handlers: {
    onRemoteState: (remoteState: GradebookState, remoteClientUpdatedAt: number) => void;
    onMissingRemote: () => void;
    onError?: (error: Error) => void;
  }
): Unsubscribe {
  const workspacePath = `users/${uid}/gradebooks/${PRIMARY_GRADEBOOK_DOC_ID}`;
  const workspaceRef = doc(db, 'users', uid, 'gradebooks', PRIMARY_GRADEBOOK_DOC_ID);

  return onSnapshot(
    workspaceRef,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) {
        return;
      }
      if (!snapshot.exists()) {
        handlers.onMissingRemote();
        return;
      }
      const rawData = snapshot.data() as Record<string, unknown>;
      const hydrated = hydrateStateFromCloudDoc(rawData, getCurrentCloudConfig());
      if (hydrated) {
        handlers.onRemoteState(hydrated, extractRemoteClientUpdatedAt(rawData));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, workspacePath);
      } catch (wrapped) {
        if (handlers.onError) {
          handlers.onError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped))
          );
        }
      }
    }
  );
}
