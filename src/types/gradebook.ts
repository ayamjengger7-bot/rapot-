export type RoundingMode = 'integer' | 'decimal1' | 'even' | 'multiple5';

export interface ClassIdentity {
  schoolName: string;
  teacherName: string;
  teacherNip?: string;
  principalName?: string;
  principalNip?: string;
  classSemester: string;
  academicYear: string;
  syncRanksAcrossSubjects?: boolean;
  clientUpdatedAt?: number;
}

export interface Student {
  id: string;
  name: string;
}

export interface GradeColumn {
  id: string;
  label: string;
}

export interface ScoreWeights {
  daily: number;
  uts: number;
  uas: number;
}

export interface GeneratorSettings {
  minScore: number;
  maxScore: number;
  variance: number;
  roundingMode: RoundingMode;
  componentStep?: 1 | 2 | 5;
  snapComponents?: boolean;
  weights?: ScoreWeights;
}

export interface SubjectData {
  id: string;
  name: string;
  columns: GradeColumn[];
  /** Target rank per studentId (1, 2, 3, ...; ties allowed) */
  targetRanks: Record<string, number | null>;
  /** Scores: scores[studentId][columnId] */
  scores: Record<string, Record<string, number | null>>;
  /** Locked cells: lockedCells[studentId][columnId] */
  lockedCells: Record<string, Record<string, boolean>>;
  /** UTS scores per studentId */
  utsScores?: Record<string, number | null>;
  /** UAS scores per studentId */
  uasScores?: Record<string, number | null>;
  /** Lock flags for UTS per studentId */
  lockedUts?: Record<string, boolean>;
  /** Lock flags for UAS per studentId */
  lockedUas?: Record<string, boolean>;
  generatorSettings: GeneratorSettings;
}

export interface ClassGroup {
  id: string;
  groupName: string;
  identity: ClassIdentity;
  students: Student[];
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
  activeTabId: string;
}

export type CloudProvider = 'firebase' | 'supabase';

export interface CloudConfig {
  provider: CloudProvider;
  firebase: {
    apiKey: string;
    projectId: string;
    collection: string;
    documentId: string;
  };
  supabase: {
    url: string;
    anonKey: string;
    tableName: string;
    recordId: string;
  };
  lastSyncedAt: string | null;
}

export interface GradebookState {
  version: number;
  identity: ClassIdentity;
  students: Student[];
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
  activeTabId: string; // subject id or 'leger'
  activeGroupId: string;
  groups: ClassGroup[];
  cloudConfig: CloudConfig;
}

export interface StudentSubjectMetrics {
  studentId: string;
  sum: number | null;
  dailyAvg: number | null;
  utsScore: number | null;
  uasScore: number | null;
  rawAvg: number | null;
  displayAvg: number | null;
  filledCount: number;
  actualRank: number | null;
}

export interface OverallLedgerRow {
  student: Student;
  absen: number;
  subjectAverages: Record<string, number | null>;
  totalSum: number;
  completedSubjects: number;
  overallAvg: number | null;
  overallRank: number | null;
}
