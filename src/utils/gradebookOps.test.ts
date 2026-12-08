import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGradebookState } from '../data/seedData';
import {
  applyOverallTargetRank,
  applyStudentTargetRank,
  isColumnFullyLocked,
  isRowFullyLocked,
  isTableFullyLocked,
  normalizeUnifiedRanks,
  syncAllSubjectsToRankMap,
  toggleAllTableLocks,
  toggleColumnLocks,
  toggleRowLocks,
} from './gradebookOps';

test('applyStudentTargetRank syncs across all subjects and Leger when syncAll is true', () => {
  const state = createInitialGradebookState();
  const studentId = state.students[0].id;
  const firstSubjectId = state.subjects[0].id;

  const res = applyStudentTargetRank(
    state.subjects,
    state.overallTargetRanks,
    firstSubjectId,
    studentId,
    1,
    true
  );

  for (const sub of res.subjects) {
    assert.equal(sub.targetRanks[studentId], 1);
  }
  assert.equal(res.overallTargetRanks[studentId], 1);
});

test('applyStudentTargetRank updates only active subject when syncAll is false', () => {
  const state = createInitialGradebookState();
  const studentId = state.students[0].id;
  const firstSubjectId = state.subjects[0].id;
  const originalSecondRank = state.subjects[1].targetRanks[studentId];

  const res = applyStudentTargetRank(
    state.subjects,
    state.overallTargetRanks,
    firstSubjectId,
    studentId,
    10,
    false
  );

  assert.equal(res.subjects[0].targetRanks[studentId], 10);
  assert.equal(res.subjects[1].targetRanks[studentId], originalSecondRank);
});

test('applyOverallTargetRank and syncAllSubjectsToRankMap align all subjects', () => {
  const state = createInitialGradebookState();
  const studentId = state.students[2].id;

  const res = applyOverallTargetRank(
    state.subjects,
    state.overallTargetRanks,
    studentId,
    7,
    true
  );
  for (const sub of res.subjects) {
    assert.equal(sub.targetRanks[studentId], 7);
  }
  assert.equal(res.overallTargetRanks[studentId], 7);

  const customRanks: Record<string, number | null> = {};
  state.students.forEach((s, idx) => {
    customRanks[s.id] = state.students.length - idx;
  });
  const synced = syncAllSubjectsToRankMap(state.subjects, customRanks);
  for (const sub of synced.subjects) {
    assert.deepEqual(sub.targetRanks, customRanks);
  }
  assert.deepEqual(synced.overallTargetRanks, customRanks);
});

test('toggleRowLocks locks and unlocks an entire row in one click', () => {
  const state = createInitialGradebookState();
  const sub = state.subjects[0];
  const studentId = state.students[0].id;

  assert.equal(isRowFullyLocked(sub.lockedCells, sub.columns, studentId), false);

  const locked = toggleRowLocks(sub.lockedCells, sub.columns, studentId);
  assert.equal(locked.locked, true);
  assert.equal(isRowFullyLocked(locked.lockedCells, sub.columns, studentId), true);
  for (const col of sub.columns) {
    assert.equal(locked.lockedCells[studentId][col.id], true);
  }

  const unlocked = toggleRowLocks(locked.lockedCells, sub.columns, studentId);
  assert.equal(unlocked.locked, false);
  assert.equal(isRowFullyLocked(unlocked.lockedCells, sub.columns, studentId), false);
});

test('toggleColumnLocks and toggleAllTableLocks lock and unlock columns and entire table in one click', () => {
  const state = createInitialGradebookState();
  const sub = state.subjects[0];
  const colId = sub.columns[1].id;

  const colLocked = toggleColumnLocks(sub.lockedCells, state.students, colId);
  assert.equal(colLocked.locked, true);
  assert.equal(isColumnFullyLocked(colLocked.lockedCells, state.students, colId), true);
  for (const s of state.students) {
    assert.equal(colLocked.lockedCells[s.id][colId], true);
  }

  const colUnlocked = toggleColumnLocks(colLocked.lockedCells, state.students, colId);
  assert.equal(colUnlocked.locked, false);
  assert.equal(isColumnFullyLocked(colUnlocked.lockedCells, state.students, colId), false);

  const allLocked = toggleAllTableLocks(sub.lockedCells, state.students, sub.columns);
  assert.equal(allLocked.locked, true);
  assert.equal(isTableFullyLocked(allLocked.lockedCells, state.students, sub.columns), true);

  const allUnlocked = toggleAllTableLocks(allLocked.lockedCells, state.students, sub.columns);
  assert.equal(allUnlocked.locked, false);
  assert.equal(isTableFullyLocked(allUnlocked.lockedCells, state.students, sub.columns), false);
});

test('normalizeUnifiedRanks merges diverged subject ranks into one unified ranking across all subjects', () => {
  const state = createInitialGradebookState();
  const s0 = state.students[0].id;
  const s1 = state.students[1].id;
  const divergedSubjects = state.subjects.map((sub, idx) => ({
    ...sub,
    targetRanks: {
      ...sub.targetRanks,
      [s0]: idx === 0 ? 5 : 9,
      [s1]: idx === 0 ? 1 : 12,
    },
  }));
  const overallTargetRanks = {
    ...state.overallTargetRanks,
    [s0]: 3,
    [s1]: 1,
  };

  const normalized = normalizeUnifiedRanks(state.students, divergedSubjects, overallTargetRanks);
  assert.equal(normalized.overallTargetRanks[s0], 3);
  assert.equal(normalized.overallTargetRanks[s1], 1);
  for (const sub of normalized.subjects) {
    assert.equal(sub.targetRanks[s0], 3);
    assert.equal(sub.targetRanks[s1], 1);
  }
});
