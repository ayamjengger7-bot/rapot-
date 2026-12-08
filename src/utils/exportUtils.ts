import * as XLSX from 'xlsx';
import { ClassIdentity, GradebookState, Student, SubjectData } from '../types/gradebook';
import {
  computeOverallLedger,
  computeSubjectMetrics,
  getEffectiveWeights,
} from './gradeGenerator';

function sanitizeFilename(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');
}

function buildSubjectSheet(
  identity: ClassIdentity,
  students: Student[],
  subject: SubjectData
): XLSX.WorkSheet {
  const metrics = computeSubjectMetrics(students, subject);
  const weights = getEffectiveWeights(subject.generatorSettings.weights);

  const headerMeta = [
    ['DAFTAR NILAI RAPOR OTOMATIS'],
    ['Nama Sekolah', identity.schoolName],
    ['Guru Kelas / Mapel', identity.teacherName],
    ['Kelas / Semester', identity.classSemester],
    ['Tahun Pelajaran', identity.academicYear],
    ['Mata Pelajaran', subject.name],
    [
      'Bobot Penilaian',
      `Harian ${weights.daily}% · UTS ${weights.uts}% · UAS ${weights.uas}% (Maks. 100)`,
    ],
    [],
  ];

  const colHeaders = [
    'No. Absen',
    'Nama Siswa',
    'Target Ranking',
    ...subject.columns.map((c) => c.label),
    'Rata-Rata Harian',
    'UTS',
    'UAS',
    'Nilai Akhir (Maks. 100)',
    'RANKING AKTUAL',
  ];

  const rows = students.map((student, idx) => {
    const m = metrics[student.id];
    const studentScores = subject.scores[student.id] ?? {};
    const targetRank = subject.targetRanks[student.id];
    return [
      idx + 1,
      student.name,
      typeof targetRank === 'number' ? targetRank : '',
      ...subject.columns.map((c) => {
        const val = studentScores[c.id];
        return typeof val === 'number' ? val : '';
      }),
      m?.dailyAvg ?? '',
      m?.utsScore ?? '',
      m?.uasScore ?? '',
      m?.displayAvg ?? '',
      m?.actualRank ?? '',
    ];
  });

  const aoa = [...headerMeta, colHeaders, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 28 },
    { wch: 15 },
    ...subject.columns.map(() => ({ wch: 11 })),
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 22 },
    { wch: 16 },
  ];
  return ws;
}

export function exportSubjectToExcel(
  identity: ClassIdentity,
  students: Student[],
  subject: SubjectData
): void {
  const wb = XLSX.utils.book_new();
  const ws = buildSubjectSheet(identity, students, subject);
  const sheetName = subject.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ');
  XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Nilai');
  const filename = `nilai_${sanitizeFilename(subject.name)}_${sanitizeFilename(
    identity.classSemester
  )}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export function exportSubjectToCsv(
  identity: ClassIdentity,
  students: Student[],
  subject: SubjectData
): void {
  const ws = buildSubjectSheet(identity, students, subject);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nilai_${sanitizeFilename(subject.name)}_${sanitizeFilename(
    identity.classSemester
  )}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportLegerToExcel(state: GradebookState): void {
  const wb = XLSX.utils.book_new();
  const ledgerRows = computeOverallLedger(state.students, state.subjects);

  const headerMeta = [
    ['REKAP LEGER NILAI KESELURUHAN'],
    ['Nama Sekolah', state.identity.schoolName],
    ['Guru Kelas', state.identity.teacherName],
    ['Kelas / Semester', state.identity.classSemester],
    ['Tahun Pelajaran', state.identity.academicYear],
    [],
  ];

  const colHeaders = [
    'No. Absen',
    'Nama Siswa',
    ...state.subjects.map((s) => s.name),
    'Total SUM Keseluruhan',
    'Rata-Rata Umum',
    'Peringkat Umum Kelas',
  ];

  const rows = ledgerRows.map((r) => [
    r.absen,
    r.student.name,
    ...state.subjects.map((s) => r.subjectAverages[s.id] ?? ''),
    r.completedSubjects > 0 ? r.totalSum : '',
    r.overallAvg ?? '',
    r.overallRank ?? '',
  ]);

  const wsLeger = XLSX.utils.aoa_to_sheet([...headerMeta, colHeaders, ...rows]);
  wsLeger['!cols'] = [
    { wch: 10 },
    { wch: 28 },
    ...state.subjects.map(() => ({ wch: 18 })),
    { wch: 22 },
    { wch: 16 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLeger, 'Rekap Leger');

  const usedNames = new Set<string>(['Rekap Leger']);
  for (const subject of state.subjects) {
    let baseName = subject.name.slice(0, 28).replace(/[\\/?*[\]:]/g, ' ').trim() || 'Mapel';
    let uniqueName = baseName;
    let counter = 2;
    while (usedNames.has(uniqueName)) {
      uniqueName = `${baseName.slice(0, 25)}_${counter}`;
      counter += 1;
    }
    usedNames.add(uniqueName);
    XLSX.utils.book_append_sheet(wb, buildSubjectSheet(state.identity, state.students, subject), uniqueName);
  }

  const filename = `leger_rapor_${sanitizeFilename(state.identity.classSemester)}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export function exportStateToJson(state: GradebookState): void {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_rapor_${sanitizeFilename(state.identity.classSemester)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
