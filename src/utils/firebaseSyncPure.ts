import { CloudConfig, GradebookState } from '../types/gradebook';
import { validateImportedGradebook } from './storage';

export interface WorkspaceFirestoreData {
  ownerId: string;
  version: number;
  activeGroupId: string;
  activeTabId: string;
  schoolName: string;
  teacherName: string;
  identity: GradebookState['identity'];
  students: GradebookState['students'];
  subjects: GradebookState['subjects'];
  overallTargetRanks: GradebookState['overallTargetRanks'];
  groups: GradebookState['groups'];
}

export interface LocalSyncMeta {
  dirtyForCloud: boolean;
  localUpdatedAt: number;
  lastSyncedSignature: string | null;
  lastSyncedUid: string | null;
}

export type SyncDecision =
  | 'push-local'
  | 'apply-remote'
  | 'mark-synced'
  | 'ignore-remote';

export function sanitizeIdForFirestore(rawId: string, fallback: string): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined) {
    return null as T;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null as T;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      result[key] = stripUndefinedDeep(val);
    }
  }
  return result as T;
}

export function syncActiveGroupSnapshot(state: GradebookState): GradebookState {
  const hasActive = state.groups.some((grp) => grp.id === state.activeGroupId);
  if (state.groups.length === 0) {
    const fallbackGroupId = state.activeGroupId || 'grup_kelas_1';
    return {
      ...state,
      activeGroupId: fallbackGroupId,
      groups: [
        {
          id: fallbackGroupId,
          groupName: state.identity.classSemester || 'Grup Kelas 1',
          identity: state.identity,
          students: state.students,
          subjects: state.subjects,
          overallTargetRanks: state.overallTargetRanks,
          activeTabId: state.activeTabId,
        },
      ],
    };
  }

  const effectiveGroupId = hasActive ? state.activeGroupId : state.groups[0].id;
  return {
    ...state,
    activeGroupId: effectiveGroupId,
    groups: state.groups.map((grp) =>
      grp.id === effectiveGroupId
        ? {
            ...grp,
            identity: state.identity,
            students: state.students,
            subjects: state.subjects,
            overallTargetRanks: state.overallTargetRanks,
            activeTabId: state.activeTabId,
          }
        : grp
    ),
  };
}

function stripTimestampFromIdentity(identity: GradebookState['identity']): GradebookState['identity'] {
  const { clientUpdatedAt: _ignored, ...rest } = identity;
  return rest;
}

export function buildFirestoreWorkspacePayload(
  ownerId: string,
  state: GradebookState,
  clientUpdatedAt?: number
): WorkspaceFirestoreData {
  const synced = syncActiveGroupSnapshot(state);
  const sanitizedSubjects = (synced.subjects.length > 0 ? synced.subjects : []).slice(0, 30);
  const sanitizedGroups = (synced.groups.length > 0 ? synced.groups : []).slice(0, 30);
  const sanitizedStudents = synced.students.slice(0, 150);
  const effectiveClientUpdatedAt =
    typeof clientUpdatedAt === 'number' && Number.isFinite(clientUpdatedAt) && clientUpdatedAt > 0
      ? Math.round(clientUpdatedAt)
      : typeof synced.identity.clientUpdatedAt === 'number' &&
          Number.isFinite(synced.identity.clientUpdatedAt) &&
          synced.identity.clientUpdatedAt > 0
        ? Math.round(synced.identity.clientUpdatedAt)
        : Date.now();

  const normalizedIdentity: GradebookState['identity'] = {
    schoolName: String(synced.identity.schoolName ?? ''),
    teacherName: String(synced.identity.teacherName ?? ''),
    teacherNip: String(synced.identity.teacherNip ?? ''),
    principalName: String(synced.identity.principalName ?? ''),
    principalNip: String(synced.identity.principalNip ?? ''),
    classSemester: String(synced.identity.classSemester ?? ''),
    academicYear: String(synced.identity.academicYear ?? ''),
    syncRanksAcrossSubjects: Boolean(synced.identity.syncRanksAcrossSubjects ?? true),
    clientUpdatedAt: effectiveClientUpdatedAt,
  };

  const normalizedGroups = sanitizedGroups.map((grp) =>
    grp.id === synced.activeGroupId
      ? { ...grp, identity: normalizedIdentity }
      : grp
  );

  return stripUndefinedDeep({
    ownerId: sanitizeIdForFirestore(ownerId, ownerId),
    version: Number.isFinite(synced.version)
      ? Math.max(1, Math.min(100, Math.round(synced.version)))
      : 2,
    activeGroupId: sanitizeIdForFirestore(synced.activeGroupId, 'grup_1'),
    activeTabId: sanitizeIdForFirestore(synced.activeTabId, 'leger'),
    schoolName: String(synced.identity.schoolName || '').slice(0, 160),
    teacherName: String(synced.identity.teacherName || '').slice(0, 160),
    identity: normalizedIdentity,
    students: sanitizedStudents,
    subjects: sanitizedSubjects,
    overallTargetRanks: synced.overallTargetRanks ?? {},
    groups: normalizedGroups,
  });
}

export function computeWorkspaceSignature(state: GradebookState): string {
  const synced = syncActiveGroupSnapshot(state);
  return JSON.stringify({
    version: synced.version,
    activeGroupId: synced.activeGroupId,
    activeTabId: synced.activeTabId,
    identity: stripTimestampFromIdentity(synced.identity),
    students: synced.students,
    subjects: synced.subjects,
    overallTargetRanks: synced.overallTargetRanks,
    groups: synced.groups.map((grp) => ({
      ...grp,
      identity: stripTimestampFromIdentity(grp.identity),
    })),
  });
}

export function extractRemoteClientUpdatedAt(rawData: Record<string, unknown>): number {
  const rawIdentity = rawData.identity as { clientUpdatedAt?: unknown } | undefined;
  const fromIdentity = Number(rawIdentity?.clientUpdatedAt ?? 0);
  if (Number.isFinite(fromIdentity) && fromIdentity > 0) {
    return fromIdentity;
  }
  const rawUpdatedAt = rawData.updatedAt as { toMillis?: () => number; seconds?: number } | undefined;
  if (rawUpdatedAt && typeof rawUpdatedAt.toMillis === 'function') {
    const ms = rawUpdatedAt.toMillis();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (rawUpdatedAt && typeof rawUpdatedAt.seconds === 'number' && Number.isFinite(rawUpdatedAt.seconds)) {
    return rawUpdatedAt.seconds * 1000;
  }
  return 0;
}

export function decideWorkspaceSyncAction(params: {
  localState: GradebookState;
  remoteState: GradebookState | null;
  remoteClientUpdatedAt: number;
  syncMeta: LocalSyncMeta;
  currentUid: string;
  hasInFlightOrQueuedWrite: boolean;
  pendingWriteSignature: string | null;
}): SyncDecision {
  const {
    localState,
    remoteState,
    remoteClientUpdatedAt,
    syncMeta,
    currentUid,
    hasInFlightOrQueuedWrite,
    pendingWriteSignature,
  } = params;

  if (hasInFlightOrQueuedWrite) {
    if (
      remoteState &&
      pendingWriteSignature &&
      computeWorkspaceSignature(remoteState) === pendingWriteSignature
    ) {
      return 'mark-synced';
    }
    return 'ignore-remote';
  }

  if (!remoteState) {
    return 'push-local';
  }

  const localSig = computeWorkspaceSignature(localState);
  const remoteSig = computeWorkspaceSignature(remoteState);
  if (localSig === remoteSig) {
    return 'mark-synced';
  }

  if (syncMeta.dirtyForCloud) {
    if (
      syncMeta.lastSyncedUid === currentUid &&
      syncMeta.localUpdatedAt > 0 &&
      remoteClientUpdatedAt > syncMeta.localUpdatedAt
    ) {
      return 'apply-remote';
    }
    return 'push-local';
  }

  return 'apply-remote';
}

export function hydrateStateFromCloudDoc(
  rawData: Record<string, unknown>,
  currentCloudConfig: CloudConfig
): GradebookState | null {
  return validateImportedGradebook({
    version: rawData.version,
    activeGroupId: rawData.activeGroupId,
    activeTabId: rawData.activeTabId,
    identity: rawData.identity,
    students: rawData.students,
    subjects: rawData.subjects,
    overallTargetRanks: rawData.overallTargetRanks,
    groups: rawData.groups,
    cloudConfig: currentCloudConfig,
  });
}
