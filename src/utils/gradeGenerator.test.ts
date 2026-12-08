import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFairBoostToSubject,
  computeKatrolValue,
  computeOverallLedger,
  computeSubjectMetrics,
  computeWeightedFinalRaw,
  distributeSumWithVariance,
  generateAllSubjectsByOverallRank,
  generateColumnGrades,
  generateDailyColumnSubjectScores,
  generateRankedGrades,
  generateRankedSubjectScores,
  generateRowGrades,
  generateRowSubjectScores,
  generateSpecialColumnScores,
  parseBulkStudentInput,
  roundColumnScores,
  roundRowScores,
  roundRowSubjectScores,
  roundSpecialColumnScores,
} from './gradeGenerator';
import { GradeColumn, Student, SubjectData } from '../types/gradebook';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const sampleCols: GradeColumn[] = [
  { id: 'c1', label: 'Nilai 1' },
  { id: 'c2', label: 'Nilai 2' },
  { id: 'c3', label: 'Nilai 3' },
  { id: 'c4', label: 'Nilai 4' },
  { id: 'c5', label: 'Nilai 5' },
];

const sampleStudents: Student[] = [
  { id: 's1', name: 'Aulia Putri' },
  { id: 's2', name: 'Bagas Pratama' },
  { id: 's3', name: 'Citra Lestari' },
  { id: 's4', name: 'Dimas Saputra' },
  { id: 's5', name: 'Eka Wijaya' },
  { id: 's6', name: 'Fajar Nugroho' },
];

test('distributeSumWithVariance maintains exact sum and min/max bounds', () => {
  const rng = createSeededRng(42);
  const arr = distributeSumWithVariance(5, 437, 76, 96, 5, rng);
  assert.equal(arr.length, 5);
  const sum = arr.reduce((a, b) => a + b, 0);
  assert.equal(sum, 437);
  for (const v of arr) {
    assert.ok(v >= 76 && v <= 96, `Score ${v} out of [76, 96]`);
  }
});

test('generateRankedGrades enforces minimum floor, realistic variation, and 100% rank sync', () => {
  const rng = createSeededRng(12345);
  const targetRanks: Record<string, number> = {
    s1: 3,
    s2: 1,
    s3: 5,
    s4: 2,
    s5: 6,
    s6: 4,
  };
  const settings = {
    minScore: 78,
    maxScore: 96,
    variance: 5,
    roundingMode: 'integer' as const,
  };

  const scores = generateRankedGrades(
    sampleStudents,
    sampleCols,
    targetRanks,
    {},
    {},
    settings,
    rng
  );

  // Verify no score is below 78 or above 96
  for (const s of sampleStudents) {
    for (const c of sampleCols) {
      const val = scores[s.id][c.id];
      assert.ok(typeof val === 'number');
      assert.ok(val >= 78 && val <= 96, `${s.name} ${c.label} = ${val} out of bounds`);
    }
  }

  const subject: SubjectData = {
    id: 'math',
    name: 'Matematika',
    columns: sampleCols,
    targetRanks,
    scores,
    lockedCells: {},
    generatorSettings: settings,
  };

  const metrics = computeSubjectMetrics(sampleStudents, subject);

  // Every student's average >= 78 and actualRank matches targetRanks
  for (const s of sampleStudents) {
    const m = metrics[s.id];
    assert.ok(m.displayAvg !== null && m.displayAvg >= 78);
    assert.equal(m.actualRank, targetRanks[s.id]);
  }
});

test('generateRankedGrades supports tied target rankings and preserves locked cells', () => {
  const rng = createSeededRng(999);
  const targetRanks: Record<string, number> = {
    s1: 1,
    s2: 2,
    s3: 2, // tied rank 2
    s4: 4,
    s5: 5,
    s6: 6,
  };
  const existingScores = {
    s1: { c1: 99 },
  };
  const lockedCells = {
    s1: { c1: true },
  };
  const settings = {
    minScore: 76,
    maxScore: 95,
    variance: 4,
    roundingMode: 'decimal1' as const,
  };

  const scores = generateRankedGrades(
    sampleStudents,
    sampleCols,
    targetRanks,
    existingScores,
    lockedCells,
    settings,
    rng
  );

  // Locked cell must stay 99
  assert.equal(scores.s1.c1, 99);

  const subject: SubjectData = {
    id: 'bindo',
    name: 'Bahasa Indonesia',
    columns: sampleCols,
    targetRanks,
    scores,
    lockedCells,
    generatorSettings: settings,
  };

  const metrics = computeSubjectMetrics(sampleStudents, subject);
  // Tied students s2 and s3 must have equal actualRank = 2
  assert.equal(metrics.s2.actualRank, 2);
  assert.equal(metrics.s3.actualRank, 2);
  assert.equal(metrics.s4.actualRank, 4);
});

test('computeOverallLedger aggregates across multiple subjects accurately', () => {
  const s1Cols: GradeColumn[] = [
    { id: 'c1', label: 'Nilai 1' },
    { id: 'c2', label: 'Nilai 2' },
  ];
  const subjects: SubjectData[] = [
    {
      id: 'm1',
      name: 'Matematika',
      columns: s1Cols,
      targetRanks: { s1: 1, s2: 2 },
      scores: {
        s1: { c1: 90, c2: 92 }, // avg 91
        s2: { c1: 80, c2: 82 }, // avg 81
      },
      lockedCells: {},
      generatorSettings: { minScore: 75, maxScore: 96, variance: 4, roundingMode: 'integer' },
    },
    {
      id: 'm2',
      name: 'IPAS',
      columns: s1Cols,
      targetRanks: { s1: 1, s2: 2 },
      scores: {
        s1: { c1: 88, c2: 90 }, // avg 89
        s2: { c1: 84, c2: 86 }, // avg 85
      },
      lockedCells: {},
      generatorSettings: { minScore: 75, maxScore: 96, variance: 4, roundingMode: 'integer' },
    },
  ];

  const ledger = computeOverallLedger(sampleStudents.slice(0, 2), subjects);
  assert.equal(ledger[0].totalSum, 180); // 91 + 89
  assert.equal(ledger[0].overallAvg, 90);
  assert.equal(ledger[0].overallRank, 1);
  assert.equal(ledger[1].totalSum, 166); // 81 + 85
  assert.equal(ledger[1].overallAvg, 83);
  assert.equal(ledger[1].overallRank, 2);
});

test('parseBulkStudentInput handles Excel tabs, numbered Word lists, and plain lines', () => {
  const raw = `
    1. Budi Santoso
    2\tSiti Aminah\t3
    Rizky Ramadhan\t1
    Dewi Anggraini
  `;
  const parsed = parseBulkStudentInput(raw);
  assert.deepEqual(parsed, [
    { name: 'Budi Santoso' },
    { name: 'Siti Aminah', targetRank: 3 },
    { name: 'Rizky Ramadhan', targetRank: 1 },
    { name: 'Dewi Anggraini' },
  ]);
});

test('generateAllSubjectsByOverallRank syncs overall ledger ranking across all subjects', () => {
  const rng = createSeededRng(777);
  const subjects: SubjectData[] = [
    {
      id: 'sub1',
      name: 'Matematika',
      columns: sampleCols,
      targetRanks: {},
      scores: {},
      lockedCells: {},
      generatorSettings: { minScore: 78, maxScore: 96, variance: 4, roundingMode: 'integer' },
    },
    {
      id: 'sub2',
      name: 'IPAS',
      columns: sampleCols,
      targetRanks: {},
      scores: {},
      lockedCells: {},
      generatorSettings: { minScore: 78, maxScore: 96, variance: 5, roundingMode: 'integer' },
    },
  ];
  const overallTargets: Record<string, number | null> = {
    s1: 4,
    s2: 1,
    s3: 2,
    s4: 2, // tied rank 2
    s5: 6,
    s6: 5,
  };

  const updated = generateAllSubjectsByOverallRank(
    sampleStudents,
    subjects,
    overallTargets,
    { minScore: 78, maxScore: 96, variance: 5 },
    rng
  );

  const ledger = computeOverallLedger(sampleStudents, updated);
  for (const row of ledger) {
    assert.equal(row.overallRank, overallTargets[row.student.id]);
    assert.ok(row.overallAvg !== null && row.overallAvg >= 78);
  }
});

test('even and multiple5 rounding modes produce valid even and multiple-of-5 results', () => {
  const rng = createSeededRng(2026);
  const evenScores = generateRankedGrades(
    sampleStudents,
    sampleCols,
    { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 },
    {},
    {},
    { minScore: 77, maxScore: 96, variance: 5, roundingMode: 'even', snapComponents: true },
    rng
  );
  const evenSubject: SubjectData = {
    id: 'even_sub',
    name: 'Matematika',
    columns: sampleCols,
    targetRanks: { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 },
    scores: evenScores,
    lockedCells: {},
    generatorSettings: { minScore: 77, maxScore: 96, variance: 5, roundingMode: 'even', snapComponents: true },
  };
  const evenMetrics = computeSubjectMetrics(sampleStudents, evenSubject);
  for (const s of sampleStudents) {
    assert.equal(evenMetrics[s.id].displayAvg! % 2, 0);
    assert.ok(evenMetrics[s.id].displayAvg! >= 78);
    for (const c of sampleCols) {
      assert.equal(evenScores[s.id][c.id]! % 2, 0);
    }
  }

  const mult5Scores = generateRankedGrades(
    sampleStudents,
    sampleCols,
    { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 },
    {},
    {},
    { minScore: 76, maxScore: 95, variance: 5, roundingMode: 'multiple5', snapComponents: true },
    rng
  );
  const mult5Subject: SubjectData = {
    id: 'm5_sub',
    name: 'IPAS',
    columns: sampleCols,
    targetRanks: { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 },
    scores: mult5Scores,
    lockedCells: {},
    generatorSettings: { minScore: 76, maxScore: 95, variance: 5, roundingMode: 'multiple5', snapComponents: true },
  };
  const mult5Metrics = computeSubjectMetrics(sampleStudents, mult5Subject);
  for (const s of sampleStudents) {
    assert.equal(mult5Metrics[s.id].displayAvg! % 5, 0);
    assert.ok(mult5Metrics[s.id].displayAvg! >= 80);
    for (const c of sampleCols) {
      assert.equal(mult5Scores[s.id][c.id]! % 5, 0);
    }
  }
});

test('generateRowGrades and generateColumnGrades respect componentStep 2 and 5 and locked cells', () => {
  const rng = createSeededRng(31415);
  const ranks = { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 };
  const rowScores = generateRowGrades(
    's1',
    sampleStudents,
    sampleCols,
    ranks,
    { s1: { c1: 88 } },
    { s1: { c1: true } },
    { minScore: 78, maxScore: 96, variance: 4, roundingMode: 'integer', componentStep: 2 },
    rng
  );
  assert.equal(rowScores.c1, 88);
  for (const c of sampleCols) {
    assert.equal(rowScores[c.id]! % 2, 0);
    assert.ok(rowScores[c.id]! >= 78 && rowScores[c.id]! <= 96);
  }

  const colScores = generateColumnGrades(
    'c2',
    sampleStudents,
    ranks,
    { s2: { c2: 91 } },
    { s2: { c2: true } },
    { minScore: 76, maxScore: 95, variance: 5, roundingMode: 'integer', componentStep: 5 },
    rng
  );
  assert.equal(colScores.s2.c2, 91); // locked preserved
  for (const s of sampleStudents) {
    if (s.id === 's2') continue;
    const v = colScores[s.id].c2!;
    assert.equal(v % 5, 0);
    assert.ok(v >= 76 && v <= 95);
  }
});

test('roundRowScores and roundColumnScores snap unlocked cells to multiples of 2 or 5', () => {
  const existing = {
    s1: { c1: 81, c2: 83, c3: 87, c4: 91 },
    s2: { c1: 79, c2: 88, c3: 84, c4: 93 },
  };
  const locks = {
    s1: { c1: true },
    s2: { c2: true },
  };

  const roundedRow = roundRowScores('s1', sampleCols, existing, locks, 2, 76, 95);
  assert.equal(roundedRow.c1, 81); // locked untouched
  assert.equal(roundedRow.c2! % 2, 0);
  assert.equal(roundedRow.c3! % 2, 0);
  assert.equal(roundedRow.c4! % 2, 0);

  const roundedCol = roundColumnScores('c2', sampleStudents.slice(0, 2), existing, locks, 5, 76, 95);
  assert.equal(roundedCol.s2.c2, 88); // locked untouched
  assert.equal(roundedCol.s1.c2, 85); // 83 -> nearest multiple of 5 = 85
});

test('generateColumnGrades and generateRowGrades keep final SUM and actualRank aligned with targetRanks', () => {
  const rng = createSeededRng(9988);
  const ranks: Record<string, number> = { s1: 3, s2: 1, s3: 5, s4: 2, s5: 6, s6: 4 };
  const settings = {
    minScore: 76,
    maxScore: 96,
    variance: 5,
    roundingMode: 'integer' as const,
    componentStep: 1 as const,
  };
  const initialScores = generateRankedGrades(
    sampleStudents,
    sampleCols,
    ranks,
    {},
    {},
    settings,
    rng
  );

  // Randomize only column c3; final SUM & actualRank across all columns must still match ranks
  const afterColScores = generateColumnGrades(
    'c3',
    sampleStudents,
    ranks,
    initialScores,
    {},
    settings,
    rng,
    sampleCols
  );
  const afterColSubject: SubjectData = {
    id: 'sub_col',
    name: 'Matematika',
    columns: sampleCols,
    targetRanks: ranks,
    scores: afterColScores,
    lockedCells: {},
    generatorSettings: settings,
  };
  const colMetrics = computeSubjectMetrics(sampleStudents, afterColSubject);
  for (const s of sampleStudents) {
    assert.equal(colMetrics[s.id].actualRank, ranks[s.id]);
  }

  // Randomize a single student row (s1, rank 3); actualRank must remain 3
  const nextRow = generateRowGrades(
    's1',
    sampleStudents,
    sampleCols,
    ranks,
    afterColScores,
    {},
    settings,
    rng
  );
  const afterRowSubject: SubjectData = {
    ...afterColSubject,
    scores: { ...afterColScores, s1: nextRow },
  };
  const rowMetrics = computeSubjectMetrics(sampleStudents, afterRowSubject);
  assert.equal(rowMetrics.s1.actualRank, ranks.s1);
});

test('generateAllSubjectsByOverallRank produces varied averages across subjects while staying rank-synced', () => {
  const rng = createSeededRng(202612);
  const subjects: SubjectData[] = ['Matematika', 'Bahasa Indonesia', 'IPAS', 'PPKn'].map(
    (name, idx) => ({
      id: `sub_${idx}`,
      name,
      columns: sampleCols,
      targetRanks: {},
      scores: {},
      lockedCells: {},
      generatorSettings: { minScore: 76, maxScore: 95, variance: 5, roundingMode: 'integer' },
    })
  );

  const ranks: Record<string, number | null> = {
    s1: 2,
    s2: 5,
    s3: 1,
    s4: 3,
    s5: 6,
    s6: 4,
  };

  const updated = generateAllSubjectsByOverallRank(
    sampleStudents,
    subjects,
    ranks,
    undefined,
    rng
  );

  const ledger = computeOverallLedger(sampleStudents, updated);
  for (const row of ledger) {
    assert.equal(row.overallRank, ranks[row.student.id]);
    assert.ok(row.overallAvg !== null && row.overallAvg >= 76);
  }

  // Ensure subjects are not identical copy-pastes of each other
  const subjectSignatures = updated.map((sub) =>
    sampleStudents.map((s) => computeSubjectMetrics(sampleStudents, sub)[s.id].displayAvg).join(',')
  );
  const uniqueSignatures = new Set(subjectSignatures);
  assert.ok(uniqueSignatures.size >= 3, `Expected varied subject profiles, got ${subjectSignatures.join(' | ')}`);
});

test('generateAllSubjectsByOverallRank reconciles Leger rank despite locked cells in one subject', () => {
  const rng = createSeededRng(54321);
  // Student s5 (target rank 4) has a locked high score in sub0, while s4 (target rank 3) is unlocked
  const subjects: SubjectData[] = ['Matematika', 'Bahasa Indonesia', 'IPAS', 'PPKn'].map(
    (name, idx): SubjectData => ({
      id: `lock_sub_${idx}`,
      name,
      columns: sampleCols,
      targetRanks: {},
      scores:
        idx === 0
          ? { s5: { c1: 95, c2: 95, c3: 95, c4: 95, c5: 95 } }
          : ({} as Record<string, Record<string, number | null>>),
      lockedCells:
        idx === 0
          ? { s5: { c1: true, c2: true, c3: true, c4: true, c5: true } }
          : ({} as Record<string, Record<string, boolean>>),
      generatorSettings: { minScore: 76, maxScore: 96, variance: 4, roundingMode: 'integer' },
    })
  );

  const ranks: Record<string, number | null> = {
    s1: 1,
    s2: 2,
    s3: 5,
    s4: 3,
    s5: 4,
    s6: 6,
  };

  const updated = generateAllSubjectsByOverallRank(
    sampleStudents,
    subjects,
    ranks,
    undefined,
    rng
  );

  // Locked cells in Matematika for s5 must remain untouched
  for (const c of sampleCols) {
    assert.equal(updated[0].scores.s5[c.id], 95);
  }

  // Leger overall ranking must still align with target ranks
  const ledger = computeOverallLedger(sampleStudents, updated);
  for (const row of ledger) {
    assert.equal(row.overallRank, ranks[row.student.id]);
  }
});

test('generateAllSubjectsByOverallRank scales cleanly to 30 students across 5 subjects', () => {
  const rng = createSeededRng(88888);
  const thirtyStudents: Student[] = Array.from({ length: 30 }, (_, i) => ({
    id: `st_${i + 1}`,
    name: `Siswa ${i + 1}`,
  }));
  const ranks: Record<string, number | null> = {};
  thirtyStudents.forEach((s, i) => {
    ranks[s.id] = ((i * 7) % 30) + 1; // shuffled permutation 1..30
  });

  const subjects: SubjectData[] = Array.from({ length: 5 }, (_, i) => ({
    id: `big_sub_${i}`,
    name: `Mapel ${i + 1}`,
    columns: sampleCols,
    targetRanks: {},
    scores: {},
    lockedCells: {},
    generatorSettings: { minScore: 75, maxScore: 97, variance: 5, roundingMode: 'integer' },
  }));

  const updated = generateAllSubjectsByOverallRank(
    thirtyStudents,
    subjects,
    ranks,
    undefined,
    rng
  );

  const ledger = computeOverallLedger(thirtyStudents, updated);
  for (const row of ledger) {
    assert.equal(row.overallRank, ranks[row.student.id]);
    assert.ok(row.overallAvg !== null && row.overallAvg >= 75 && row.overallAvg <= 97);
  }
});

test('computeWeightedFinalRaw & computeSubjectMetrics apply Hoesnaeni 50/30/20 weights and custom weights up to 100', () => {
  // 80*0.5 + 80*0.3 + 70*0.2 = 40 + 24 + 14 = 78
  assert.equal(computeWeightedFinalRaw(80, 80, 70, { daily: 50, uts: 30, uas: 20 }), 78);
  // 76*0.5 + 70*0.3 + 65*0.2 = 38 + 21 + 13 = 72
  assert.equal(computeWeightedFinalRaw(76, 70, 65, { daily: 50, uts: 30, uas: 20 }), 72);
  // Custom weights 40/30/30: 80*0.4 + 90*0.3 + 100*0.3 = 32 + 27 + 30 = 89
  assert.equal(computeWeightedFinalRaw(80, 90, 100, { daily: 40, uts: 30, uas: 30 }), 89);
  // Max 100 clamp
  assert.equal(computeWeightedFinalRaw(100, 100, 100, { daily: 60, uts: 20, uas: 20 }), 100);
  // Partial / legacy daily-only falls back proportionally
  assert.equal(computeWeightedFinalRaw(84, null, null, { daily: 50, uts: 30, uas: 20 }), 84);

  const sub: SubjectData = {
    id: 'w_sub',
    name: 'Matematika',
    columns: sampleCols.slice(0, 2),
    targetRanks: { s1: 1, s2: 2 },
    scores: {
      s1: { c1: 80, c2: 80 }, // dailyAvg 80
      s2: { c1: 76, c2: 76 }, // dailyAvg 76
    },
    utsScores: { s1: 80, s2: 70 },
    uasScores: { s1: 70, s2: 65 },
    lockedCells: {},
    generatorSettings: {
      minScore: 70,
      maxScore: 100,
      variance: 5,
      roundingMode: 'integer',
      weights: { daily: 50, uts: 30, uas: 20 },
    },
  };
  const m = computeSubjectMetrics(sampleStudents.slice(0, 2), sub);
  assert.equal(m.s1.dailyAvg, 80);
  assert.equal(m.s1.utsScore, 80);
  assert.equal(m.s1.uasScore, 70);
  assert.equal(m.s1.displayAvg, 78);
  assert.equal(m.s1.actualRank, 1);
  assert.equal(m.s2.displayAvg, 72);
  assert.equal(m.s2.actualRank, 2);
});

test('generateRankedSubjectScores generates Daily + UTS + UAS synced to targetRanks while preserving locked UTS/UAS', () => {
  const rng = createSeededRng(202607);
  const ranks: Record<string, number | null> = {
    s1: 4,
    s2: 1,
    s3: 2,
    s4: 2, // tied rank 2 -> next rank is 4
    s5: 6,
    s6: 5,
  };
  const baseSubject: SubjectData = {
    id: 'sub_uts_uas',
    name: 'IPA',
    columns: sampleCols,
    targetRanks: ranks,
    scores: { s1: { c1: 89 } },
    utsScores: { s2: 96 },
    uasScores: { s5: 77 },
    lockedCells: { s1: { c1: true } },
    lockedUts: { s2: true },
    lockedUas: { s5: true },
    generatorSettings: {
      minScore: 76,
      maxScore: 96,
      variance: 5,
      roundingMode: 'integer',
      weights: { daily: 50, uts: 30, uas: 20 },
    },
  };

  const gen = generateRankedSubjectScores(sampleStudents, baseSubject, ranks, undefined, rng);
  assert.equal(gen.scores.s1.c1, 89);
  assert.equal(gen.utsScores.s2, 96);
  assert.equal(gen.uasScores.s5, 77);

  for (const s of sampleStudents) {
    assert.ok(gen.utsScores[s.id]! >= 76 && gen.utsScores[s.id]! <= 96);
    assert.ok(gen.uasScores[s.id]! >= 76 && gen.uasScores[s.id]! <= 96);
  }

  const filledSubject: SubjectData = {
    ...baseSubject,
    scores: gen.scores,
    utsScores: gen.utsScores,
    uasScores: gen.uasScores,
  };
  const metrics = computeSubjectMetrics(sampleStudents, filledSubject);
  for (const s of sampleStudents) {
    assert.equal(metrics[s.id].actualRank, ranks[s.id]);
    assert.ok(metrics[s.id].displayAvg! <= 100);
  }
});

test('generateSpecialColumnScores, generateDailyColumnSubjectScores, generateRowSubjectScores & roundSpecialColumnScores preserve rank sync and locks', () => {
  const rng = createSeededRng(424242);
  const ranks: Record<string, number | null> = { s1: 1, s2: 2, s3: 3, s4: 4, s5: 5, s6: 6 };
  const baseSubject: SubjectData = {
    id: 'sub_special',
    name: 'Bahasa Inggris',
    columns: sampleCols,
    targetRanks: ranks,
    scores: {},
    lockedCells: {},
    generatorSettings: {
      minScore: 75,
      maxScore: 96,
      variance: 4,
      roundingMode: 'integer',
      weights: { daily: 40, uts: 30, uas: 30 },
    },
  };
  const gen = generateRankedSubjectScores(sampleStudents, baseSubject, ranks, undefined, rng);
  const sub1: SubjectData = {
    ...baseSubject,
    scores: gen.scores,
    utsScores: gen.utsScores,
    uasScores: gen.uasScores,
    lockedUts: { s3: true },
  };

  // Randomize UTS with step 5 while preserving locked s3 UTS
  const newUts = generateSpecialColumnScores('uts', sampleStudents, sub1, ranks, { componentStep: 5 }, rng);
  assert.equal(newUts.s3, sub1.utsScores!.s3);
  for (const s of sampleStudents) {
    if (s.id !== 's3') assert.equal(newUts[s.id]! % 5, 0);
  }

  // Randomize single daily column
  const sub2: SubjectData = { ...sub1, utsScores: newUts };
  const newDaily = generateDailyColumnSubjectScores('c2', sampleStudents, sub2, ranks, undefined, rng);
  const sub3: SubjectData = { ...sub2, scores: newDaily };

  // Randomize single student row (all components)
  const newRow = generateRowSubjectScores('s4', sampleStudents, sub3, ranks, undefined, rng);
  const sub4: SubjectData = {
    ...sub3,
    scores: { ...sub3.scores, s4: newRow.dailyRow },
    utsScores: { ...sub3.utsScores, s4: newRow.utsScore },
    uasScores: { ...sub3.uasScores, s4: newRow.uasScore },
  };
  const m = computeSubjectMetrics(sampleStudents, sub4);
  assert.equal(m.s4.actualRank, 4);

  // Round special & row scores
  const roundedUas = roundSpecialColumnScores(
    sampleStudents,
    sub4.uasScores,
    { s1: true },
    2,
    75,
    96
  );
  assert.equal(roundedUas.s1, sub4.uasScores!.s1);
  assert.equal(roundedUas.s2! % 2, 0);

  const roundedRow = roundRowSubjectScores('s2', sub4, 5);
  assert.equal(roundedRow.utsScore! % 5, 0);
  assert.equal(roundedRow.uasScore! % 5, 0);
});

test('computeKatrolValue & applyFairBoostToSubject implement Hoesnaeni fair linear scaling', () => {
  // Exact Hoesnaeni Excel formula: actual range [35, 80] -> target [75, 95]
  // 35 -> 75, 80 -> 95, 57.5 -> 85
  assert.equal(computeKatrolValue(35, 35, 80, 75, 95, 1), 75);
  assert.equal(computeKatrolValue(80, 35, 80, 75, 95, 1), 95);
  assert.equal(computeKatrolValue(57.5, 35, 80, 75, 95, 1), 85);
  // Step 5 rounding on midpoint 50: 75 + (15/45)*20 = 81.66 -> rounded 82 -> nearest mult5 = 80
  assert.equal(computeKatrolValue(50, 35, 80, 75, 95, 5), 80);

  const sub: SubjectData = {
    id: 'boost_sub',
    name: 'Fisika',
    columns: sampleCols.slice(0, 2),
    targetRanks: { s1: 3, s2: 2, s3: 1 },
    scores: {
      s1: { c1: 40, c2: 50 },
      s2: { c1: 60, c2: 70 },
      s3: { c1: 80, c2: 90 },
    },
    utsScores: { s1: 35, s2: 58, s3: 80 },
    uasScores: { s1: 45, s2: 65, s3: 85 },
    lockedCells: {},
    lockedUts: { s2: true }, // locked cell stays unchanged
    generatorSettings: { minScore: 75, maxScore: 95, variance: 5, roundingMode: 'integer' },
  };

  // Boost UTS only (unlocked values are 35 and 80)
  const utsBoost = applyFairBoostToSubject(sampleStudents.slice(0, 3), sub, 'uts', 75, 95, 1);
  assert.equal(utsBoost.actualMin, 35);
  assert.equal(utsBoost.actualMax, 80);
  assert.equal(utsBoost.affectedCount, 2);
  assert.equal(utsBoost.updated.utsScores!.s1, 75);
  assert.equal(utsBoost.updated.utsScores!.s2, 58); // locked preserved
  assert.equal(utsBoost.updated.utsScores!.s3, 95);

  // Boost all components (range [35..90] -> [75..96])
  const allBoost = applyFairBoostToSubject(
    sampleStudents.slice(0, 3),
    sub,
    'all_components',
    75,
    96,
    1
  );
  assert.equal(allBoost.actualMin, 35);
  assert.equal(allBoost.actualMax, 90);
  assert.equal(allBoost.updated.utsScores!.s1, 75);
  assert.equal(allBoost.updated.utsScores!.s2, 58); // locked preserved
  assert.equal(allBoost.updated.scores.s3.c2, 96);
});



