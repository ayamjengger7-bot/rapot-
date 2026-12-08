import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGradebookState } from '../data/seedData';
import {
  buildFirestoreWorkspacePayload,
  computeWorkspaceSignature,
  decideWorkspaceSyncAction,
  extractRemoteClientUpdatedAt,
  hydrateStateFromCloudDoc,
  sanitizeIdForFirestore,
  stripUndefinedDeep,
} from './firebaseSyncPure';

test('sanitizeIdForFirestore replaces illegal chars and clamps length', () => {
  assert.equal(sanitizeIdForFirestore('grup kelas 5!', 'fallback'), 'grup_kelas_5');
  assert.equal(sanitizeIdForFirestore('   ', 'fallback_id'), 'fallback_id');
  assert.equal(sanitizeIdForFirestore('a'.repeat(200), 'fallback').length, 128);
});

test('stripUndefinedDeep omits undefined object properties, turns NaN into null, and keeps nulls', () => {
  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    c: null,
    badNum: Number.NaN,
    nested: { keep: 'ok', drop: undefined },
    arr: [1, undefined, Number.POSITIVE_INFINITY, 3],
  });
  assert.deepEqual(cleaned, {
    a: 1,
    c: null,
    badNum: null,
    nested: { keep: 'ok' },
    arr: [1, null, null, 3],
  });
});

test('buildFirestoreWorkspacePayload produces rule-compliant structure and roundtrips cleanly', () => {
  const initial = createInitialGradebookState();
  initial.identity.schoolName = 'SDN Paketingan 03';
  initial.identity.syncRanksAcrossSubjects = false;
  initial.activeTabId = 'mapel invalid id!';

  const payload = buildFirestoreWorkspacePayload('teacher_uid_123', initial, 1700000000000);

  assert.equal(payload.ownerId, 'teacher_uid_123');
  assert.equal(payload.schoolName, 'SDN Paketingan 03');
  assert.equal(payload.identity.syncRanksAcrossSubjects, false);
  assert.equal(payload.identity.clientUpdatedAt, 1700000000000);
  assert.match(payload.activeTabId, /^[a-zA-Z0-9_-]+$/);
  assert.match(payload.activeGroupId, /^[a-zA-Z0-9_-]+$/);
  assert.ok(Array.isArray(payload.students) && payload.students.length <= 150);
  assert.ok(Array.isArray(payload.subjects) && payload.subjects.length >= 1);
  assert.ok(Array.isArray(payload.groups) && payload.groups.length >= 1);

  const hydrated = hydrateStateFromCloudDoc(
    payload as unknown as Record<string, unknown>,
    initial.cloudConfig
  );
  assert.ok(hydrated !== null);
  assert.equal(hydrated.identity.schoolName, 'SDN Paketingan 03');
  assert.equal(hydrated.identity.syncRanksAcrossSubjects, false);
  assert.equal(hydrated.students.length, initial.students.length);
  assert.equal(
    extractRemoteClientUpdatedAt(payload as unknown as Record<string, unknown>),
    1700000000000
  );
  assert.equal(
    computeWorkspaceSignature(hydrated),
    computeWorkspaceSignature({ ...initial, activeTabId: payload.activeTabId })
  );
});

test('decideWorkspaceSyncAction never overwrites dirty local edits with stale cloud doc', () => {
  const local = createInitialGradebookState();
  const remote = createInitialGradebookState();
  local.subjects = [
    ...local.subjects,
    {
      ...local.subjects[0],
      id: 'mapel_bing',
      name: 'Bahasa Inggris',
    },
  ];
  local.subjects[0].scores[local.students[0].id] = {
    [local.subjects[0].columns[0].id]: 99,
  };

  // Scenario 1: User edited locally (added subject & score) before logging in -> must push-local
  assert.equal(
    decideWorkspaceSyncAction({
      localState: local,
      remoteState: remote,
      remoteClientUpdatedAt: 0,
      syncMeta: {
        dirtyForCloud: true,
        localUpdatedAt: 2000,
        lastSyncedSignature: null,
        lastSyncedUid: null,
      },
      currentUid: 'uid_1',
      hasInFlightOrQueuedWrite: false,
      pendingWriteSignature: null,
    }),
    'push-local'
  );

  // Scenario 2: Fresh device (dirtyForCloud: false) -> must apply-remote
  assert.equal(
    decideWorkspaceSyncAction({
      localState: remote,
      remoteState: local,
      remoteClientUpdatedAt: 2000,
      syncMeta: {
        dirtyForCloud: false,
        localUpdatedAt: 0,
        lastSyncedSignature: null,
        lastSyncedUid: null,
      },
      currentUid: 'uid_1',
      hasInFlightOrQueuedWrite: false,
      pendingWriteSignature: null,
    }),
    'apply-remote'
  );

  // Scenario 3: In-flight write while user made newer edits -> ignore stale echo
  assert.equal(
    decideWorkspaceSyncAction({
      localState: local,
      remoteState: remote,
      remoteClientUpdatedAt: 1000,
      syncMeta: {
        dirtyForCloud: true,
        localUpdatedAt: 3000,
        lastSyncedSignature: null,
        lastSyncedUid: 'uid_1',
      },
      currentUid: 'uid_1',
      hasInFlightOrQueuedWrite: true,
      pendingWriteSignature: computeWorkspaceSignature(local),
    }),
    'ignore-remote'
  );

  // Scenario 4: In-flight write echo matches pendingWriteSignature -> mark-synced
  assert.equal(
    decideWorkspaceSyncAction({
      localState: local,
      remoteState: local,
      remoteClientUpdatedAt: 3000,
      syncMeta: {
        dirtyForCloud: true,
        localUpdatedAt: 3000,
        lastSyncedSignature: null,
        lastSyncedUid: 'uid_1',
      },
      currentUid: 'uid_1',
      hasInFlightOrQueuedWrite: true,
      pendingWriteSignature: computeWorkspaceSignature(local),
    }),
    'mark-synced'
  );
});
