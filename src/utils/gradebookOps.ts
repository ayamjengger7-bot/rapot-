import { GradeColumn, Student, SubjectData } from '../types/gradebook';

export function applyStudentTargetRank(
  subjects: SubjectData[],
  overallTargetRanks: Record<string, number | null>,
  activeSubjectId: string,
  studentId: string,
  rank: number | null,
  syncAll: boolean
): {
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
} {
  if (syncAll) {
    return {
      subjects: subjects.map((sub) => ({
        ...sub,
        targetRanks: {
          ...sub.targetRanks,
          [studentId]: rank,
        },
      })),
      overallTargetRanks: {
        ...overallTargetRanks,
        [studentId]: rank,
      },
    };
  }

  return {
    subjects: subjects.map((sub) =>
      sub.id === activeSubjectId
        ? {
            ...sub,
            targetRanks: {
              ...sub.targetRanks,
              [studentId]: rank,
            },
          }
        : sub
    ),
    overallTargetRanks,
  };
}

export function applyOverallTargetRank(
  subjects: SubjectData[],
  overallTargetRanks: Record<string, number | null>,
  studentId: string,
  rank: number | null,
  syncAll: boolean
): {
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
} {
  const nextOverall = {
    ...overallTargetRanks,
    [studentId]: rank,
  };

  if (!syncAll) {
    return { subjects, overallTargetRanks: nextOverall };
  }

  return {
    subjects: subjects.map((sub) => ({
      ...sub,
      targetRanks: {
        ...sub.targetRanks,
        [studentId]: rank,
      },
    })),
    overallTargetRanks: nextOverall,
  };
}

export function syncAllSubjectsToRankMap(
  subjects: SubjectData[],
  sourceRanks: Record<string, number | null>
): {
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
} {
  const copy = { ...sourceRanks };
  return {
    subjects: subjects.map((sub) => ({
      ...sub,
      targetRanks: { ...copy },
    })),
    overallTargetRanks: copy,
  };
}

export function normalizeUnifiedRanks(
  students: Student[],
  subjects: SubjectData[],
  overallTargetRanks: Record<string, number | null>
): {
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
} {
  const firstSubRanks = subjects[0]?.targetRanks ?? {};
  const unified: Record<string, number | null> = {};
  students.forEach((stu, idx) => {
    const fromOverall = overallTargetRanks[stu.id];
    const fromFirst = firstSubRanks[stu.id];
    if (typeof fromOverall === 'number' && Number.isFinite(fromOverall) && fromOverall > 0) {
      unified[stu.id] = fromOverall;
    } else if (typeof fromFirst === 'number' && Number.isFinite(fromFirst) && fromFirst > 0) {
      unified[stu.id] = fromFirst;
    } else if (fromOverall === null && stu.id in overallTargetRanks) {
      unified[stu.id] = null;
    } else {
      unified[stu.id] = idx + 1;
    }
  });
  return syncAllSubjectsToRankMap(subjects, unified);
}

export interface SpecialLockMaps {
  lockedUts?: Record<string, boolean>;
  lockedUas?: Record<string, boolean>;
}

export function isRowFullyLocked(
  lockedCells: Record<string, Record<string, boolean>>,
  columns: GradeColumn[],
  studentId: string,
  specialLocks?: SpecialLockMaps
): boolean {
  if (columns.length === 0 && !specialLocks) return false;
  const rowLocks = lockedCells[studentId] ?? {};
  const dailyAll = columns.every((c) => Boolean(rowLocks[c.id]));
  if (!specialLocks) return dailyAll;
  return (
    dailyAll &&
    Boolean(specialLocks.lockedUts?.[studentId]) &&
    Boolean(specialLocks.lockedUas?.[studentId])
  );
}

export function isRowPartiallyLocked(
  lockedCells: Record<string, Record<string, boolean>>,
  columns: GradeColumn[],
  studentId: string,
  specialLocks?: SpecialLockMaps
): boolean {
  const rowLocks = lockedCells[studentId] ?? {};
  let total = columns.length;
  let count = columns.filter((c) => Boolean(rowLocks[c.id])).length;
  if (specialLocks) {
    total += 2;
    if (specialLocks.lockedUts?.[studentId]) count += 1;
    if (specialLocks.lockedUas?.[studentId]) count += 1;
  }
  if (total === 0) return false;
  return count > 0 && count < total;
}

export function isColumnFullyLocked(
  lockedCells: Record<string, Record<string, boolean>>,
  students: Student[],
  colId: string
): boolean {
  if (students.length === 0) return false;
  return students.every((s) => Boolean(lockedCells[s.id]?.[colId]));
}

export function isColumnPartiallyLocked(
  lockedCells: Record<string, Record<string, boolean>>,
  students: Student[],
  colId: string
): boolean {
  if (students.length === 0) return false;
  const count = students.filter((s) => Boolean(lockedCells[s.id]?.[colId])).length;
  return count > 0 && count < students.length;
}

export function isSpecialColumnFullyLocked(
  lockedMap: Record<string, boolean> | undefined,
  students: Student[]
): boolean {
  if (students.length === 0 || !lockedMap) return false;
  return students.every((s) => Boolean(lockedMap[s.id]));
}

export function isSpecialColumnPartiallyLocked(
  lockedMap: Record<string, boolean> | undefined,
  students: Student[]
): boolean {
  if (students.length === 0 || !lockedMap) return false;
  const count = students.filter((s) => Boolean(lockedMap[s.id])).length;
  return count > 0 && count < students.length;
}

export function toggleSpecialColumnLocks(
  lockedMap: Record<string, boolean> | undefined,
  students: Student[]
): {
  lockedMap: Record<string, boolean>;
  locked: boolean;
} {
  const shouldUnlock = isSpecialColumnFullyLocked(lockedMap, students);
  const nextLocked = !shouldUnlock;
  const nextMap: Record<string, boolean> = { ...(lockedMap ?? {}) };
  for (const s of students) {
    nextMap[s.id] = nextLocked;
  }
  return { lockedMap: nextMap, locked: nextLocked };
}

export function isTableFullyLocked(
  lockedCells: Record<string, Record<string, boolean>>,
  students: Student[],
  columns: GradeColumn[],
  specialLocks?: SpecialLockMaps
): boolean {
  if (students.length === 0 || (columns.length === 0 && !specialLocks)) return false;
  return students.every((s) => {
    const dailyLocked = columns.every((c) => Boolean(lockedCells[s.id]?.[c.id]));
    if (!specialLocks) return dailyLocked;
    return (
      dailyLocked &&
      Boolean(specialLocks.lockedUts?.[s.id]) &&
      Boolean(specialLocks.lockedUas?.[s.id])
    );
  });
}

export function toggleRowLocks(
  lockedCells: Record<string, Record<string, boolean>>,
  columns: GradeColumn[],
  studentId: string,
  specialLocks?: SpecialLockMaps
): {
  lockedCells: Record<string, Record<string, boolean>>;
  lockedUts?: Record<string, boolean>;
  lockedUas?: Record<string, boolean>;
  locked: boolean;
} {
  const shouldUnlock = isRowFullyLocked(lockedCells, columns, studentId, specialLocks);
  const nextLocked = !shouldUnlock;
  const prevRow = lockedCells[studentId] ?? {};
  const nextRow: Record<string, boolean> = { ...prevRow };
  for (const col of columns) {
    nextRow[col.id] = nextLocked;
  }
  const nextLockedCells = {
    ...lockedCells,
    [studentId]: nextRow,
  };
  if (!specialLocks) {
    return {
      lockedCells: nextLockedCells,
      locked: nextLocked,
    };
  }
  return {
    lockedCells: nextLockedCells,
    lockedUts: {
      ...(specialLocks.lockedUts ?? {}),
      [studentId]: nextLocked,
    },
    lockedUas: {
      ...(specialLocks.lockedUas ?? {}),
      [studentId]: nextLocked,
    },
    locked: nextLocked,
  };
}

export function toggleColumnLocks(
  lockedCells: Record<string, Record<string, boolean>>,
  students: Student[],
  colId: string
): {
  lockedCells: Record<string, Record<string, boolean>>;
  locked: boolean;
} {
  const shouldUnlock = isColumnFullyLocked(lockedCells, students, colId);
  const nextLocked = !shouldUnlock;
  const nextAll: Record<string, Record<string, boolean>> = { ...lockedCells };
  for (const s of students) {
    nextAll[s.id] = {
      ...(nextAll[s.id] ?? {}),
      [colId]: nextLocked,
    };
  }
  return {
    lockedCells: nextAll,
    locked: nextLocked,
  };
}

export function toggleAllTableLocks(
  lockedCells: Record<string, Record<string, boolean>>,
  students: Student[],
  columns: GradeColumn[],
  specialLocks?: SpecialLockMaps
): {
  lockedCells: Record<string, Record<string, boolean>>;
  lockedUts?: Record<string, boolean>;
  lockedUas?: Record<string, boolean>;
  locked: boolean;
} {
  const shouldUnlock = isTableFullyLocked(lockedCells, students, columns, specialLocks);
  const nextLocked = !shouldUnlock;
  const nextAll: Record<string, Record<string, boolean>> = { ...lockedCells };
  const nextUts: Record<string, boolean> = { ...(specialLocks?.lockedUts ?? {}) };
  const nextUas: Record<string, boolean> = { ...(specialLocks?.lockedUas ?? {}) };
  for (const s of students) {
    const row: Record<string, boolean> = { ...(nextAll[s.id] ?? {}) };
    for (const c of columns) {
      row[c.id] = nextLocked;
    }
    nextAll[s.id] = row;
    if (specialLocks) {
      nextUts[s.id] = nextLocked;
      nextUas[s.id] = nextLocked;
    }
  }
  if (!specialLocks) {
    return {
      lockedCells: nextAll,
      locked: nextLocked,
    };
  }
  return {
    lockedCells: nextAll,
    lockedUts: nextUts,
    lockedUas: nextUas,
    locked: nextLocked,
  };
}
