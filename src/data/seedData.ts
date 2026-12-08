import { GradebookState, GradeColumn, Student, SubjectData } from '../types/gradebook';
import { generateAllSubjectsByOverallRank } from '../utils/gradeGenerator';

function createDeterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function makeDefaultColumns(count = 5): GradeColumn[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `col_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
    label: `Nilai ${idx + 1}`,
  }));
}

const DEFAULT_STUDENTS: Student[] = [
  { id: 'stu_1', name: 'Aisyah Nurul Hidayah' },
  { id: 'stu_2', name: 'Bagas Aditya Pratama' },
  { id: 'stu_3', name: 'Citra Dewi Kusuma' },
  { id: 'stu_4', name: 'Dimas Rizky Ramadhan' },
  { id: 'stu_5', name: 'Eka Putri Maharani' },
  { id: 'stu_6', name: 'Fajar Maulana Hakim' },
  { id: 'stu_7', name: 'Gita Cahya Pertiwi' },
  { id: 'stu_8', name: 'Hendra Wijaya Kusuma' },
  { id: 'stu_9', name: 'Intan Permata Sari' },
  { id: 'stu_10', name: 'Joko Prasetyo Wibowo' },
  { id: 'stu_11', name: 'Kartika Ayu Wulandari' },
  { id: 'stu_12', name: 'Lutfi Rahman Hakim' },
];

function buildInitialSubjectSkeleton(
  id: string,
  name: string,
  rankOrder: number[]
): SubjectData {
  const columns: GradeColumn[] = [
    { id: `${id}_c1`, label: 'Nilai 1' },
    { id: `${id}_c2`, label: 'Nilai 2' },
    { id: `${id}_c3`, label: 'Nilai 3' },
    { id: `${id}_c4`, label: 'Nilai 4' },
    { id: `${id}_c5`, label: 'Nilai 5' },
  ];
  const targetRanks: Record<string, number | null> = {};
  DEFAULT_STUDENTS.forEach((stu, i) => {
    targetRanks[stu.id] = rankOrder[i] ?? i + 1;
  });

  return {
    id,
    name,
    columns,
    targetRanks,
    scores: {},
    lockedCells: {},
    generatorSettings: {
      minScore: 76,
      maxScore: 95,
      variance: 5,
      roundingMode: 'integer',
      weights: {
        daily: 50,
        uts: 30,
        uas: 20,
      },
    },
  };
}

export function createInitialGradebookState(): GradebookState {
  const sharedRankOrder = [2, 5, 1, 7, 3, 8, 4, 10, 6, 12, 9, 11];
  const overallTargetRanks: Record<string, number | null> = {};
  DEFAULT_STUDENTS.forEach((stu, i) => {
    overallTargetRanks[stu.id] = sharedRankOrder[i] ?? i + 1;
  });

  const subjectTemplates: SubjectData[] = [
    buildInitialSubjectSkeleton('mapel_mtk', 'Matematika', sharedRankOrder),
    buildInitialSubjectSkeleton('mapel_bindo', 'Bahasa Indonesia', sharedRankOrder),
    buildInitialSubjectSkeleton('mapel_ipas', 'IPAS', sharedRankOrder),
    buildInitialSubjectSkeleton('mapel_ppkn', 'Pendidikan Pancasila', sharedRankOrder),
  ];

  const subjects = generateAllSubjectsByOverallRank(
    DEFAULT_STUDENTS,
    subjectTemplates,
    overallTargetRanks,
    undefined,
    createDeterministicRng(202607)
  );

  const identity = {
    schoolName: 'SDN Paketingan 03',
    teacherName: 'Latif Al Ahmasi, S.Pd.',
    teacherNip: '',
    principalName: '',
    principalNip: '',
    classSemester: 'Kelas 5 / Semester 1',
    academicYear: '2026/2027',
    syncRanksAcrossSubjects: true,
  };

  const defaultGroupId = 'grup_kelas_5_s1';

  return {
    version: 2,
    identity,
    students: DEFAULT_STUDENTS,
    subjects,
    overallTargetRanks,
    activeTabId: subjects[0].id,
    activeGroupId: defaultGroupId,
    groups: [
      {
        id: defaultGroupId,
        groupName: 'Kelas 5 / Semester 1',
        identity,
        students: DEFAULT_STUDENTS,
        subjects,
        overallTargetRanks,
        activeTabId: subjects[0].id,
      },
    ],
    cloudConfig: {
      provider: 'firebase',
      firebase: {
        apiKey: '',
        projectId: '',
        collection: 'rapor_otomatis',
        documentId: 'kelas_5_sem_1',
      },
      supabase: {
        url: '',
        anonKey: '',
        tableName: 'rapor_backups',
        recordId: 'kelas_5_sem_1',
      },
      lastSyncedAt: null,
    },
  };
}
