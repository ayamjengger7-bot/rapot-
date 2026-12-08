import {
  GeneratorSettings,
  GradeColumn,
  OverallLedgerRow,
  RoundingMode,
  ScoreWeights,
  Student,
  StudentSubjectMetrics,
  SubjectData,
} from '../types/gradebook';

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  daily: 50,
  uts: 30,
  uas: 20,
};

/**
 * Clamp a number into [min, max].
 */
export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getEffectiveWeights(weights?: Partial<ScoreWeights>): ScoreWeights {
  if (!weights) return { ...DEFAULT_SCORE_WEIGHTS };
  const daily =
    typeof weights.daily === 'number' && Number.isFinite(weights.daily)
      ? clamp(Math.round(weights.daily), 0, 100)
      : DEFAULT_SCORE_WEIGHTS.daily;
  const uts =
    typeof weights.uts === 'number' && Number.isFinite(weights.uts)
      ? clamp(Math.round(weights.uts), 0, 100)
      : DEFAULT_SCORE_WEIGHTS.uts;
  const uas =
    typeof weights.uas === 'number' && Number.isFinite(weights.uas)
      ? clamp(Math.round(weights.uas), 0, 100)
      : DEFAULT_SCORE_WEIGHTS.uas;
  return { daily, uts, uas };
}

/**
 * Compute weighted raw final score (max 100) from daily average, UTS, and UAS.
 * Missing components (null) are excluded proportionally so legacy daily-only data
 * and partial score entry still compute cleanly.
 */
export function computeWeightedFinalRaw(
  dailyAvg: number | null,
  utsScore: number | null,
  uasScore: number | null,
  weights?: Partial<ScoreWeights>
): number | null {
  const hasDaily = dailyAvg !== null && Number.isFinite(dailyAvg);
  const hasUts = utsScore !== null && Number.isFinite(utsScore);
  const hasUas = uasScore !== null && Number.isFinite(uasScore);
  if (!hasDaily && !hasUts && !hasUas) return null;

  const w = getEffectiveWeights(weights);
  const activeWeight =
    (hasDaily ? w.daily : 0) + (hasUts ? w.uts : 0) + (hasUas ? w.uas : 0);

  if (activeWeight <= 0) {
    const count = (hasDaily ? 1 : 0) + (hasUts ? 1 : 0) + (hasUas ? 1 : 0);
    const raw =
      ((hasDaily ? dailyAvg! : 0) +
        (hasUts ? utsScore! : 0) +
        (hasUas ? uasScore! : 0)) /
      count;
    return clamp(raw, 0, 100);
  }

  const weightedSum =
    (hasDaily ? dailyAvg! * w.daily : 0) +
    (hasUts ? utsScore! * w.uts : 0) +
    (hasUas ? uasScore! * w.uas : 0);

  return clamp(weightedSum / activeWeight, 0, 100);
}

/**
 * Round an average according to the selected rounding mode:
 * - integer: nearest whole integer
 * - decimal1: 1 decimal place
 * - even: nearest even integer (kelipatan 2)
 * - multiple5: nearest multiple of 5 (kelipatan 5)
 */
export function roundAverage(rawAvg: number, mode: RoundingMode): number {
  if (mode === 'integer') {
    return clamp(Math.round(rawAvg), 0, 100);
  }
  if (mode === 'even') {
    return clamp(Math.round(rawAvg / 2) * 2, 0, 100);
  }
  if (mode === 'multiple5') {
    return clamp(Math.round(rawAvg / 5) * 5, 0, 100);
  }
  return clamp(Math.round(rawAvg * 10) / 10, 0, 100);
}

function getRoundingStep(mode: RoundingMode): number {
  if (mode === 'even') return 2;
  if (mode === 'multiple5') return 5;
  return 1;
}

/**
 * Compute daily average, UTS, UAS, weighted Nilai Akhir (max 100), and RANKING AKTUAL
 * for every student in a subject.
 */
export function computeSubjectMetrics(
  students: Student[],
  subject: SubjectData
): Record<string, StudentSubjectMetrics> {
  const result: Record<string, StudentSubjectMetrics> = {};
  const entries: Array<{ studentId: string; sum: number; rawAvg: number; displayAvg: number }> = [];

  for (const student of students) {
    const studentScores = subject.scores[student.id] ?? {};
    let sum = 0;
    let filledCount = 0;

    for (const col of subject.columns) {
      const val = studentScores[col.id];
      if (typeof val === 'number' && Number.isFinite(val)) {
        sum += val;
        filledCount += 1;
      }
    }

    const dailyAvg = filledCount > 0 ? sum / filledCount : null;
    const rawUts = subject.utsScores?.[student.id];
    const utsScore =
      typeof rawUts === 'number' && Number.isFinite(rawUts) ? clamp(rawUts, 0, 100) : null;
    const rawUas = subject.uasScores?.[student.id];
    const uasScore =
      typeof rawUas === 'number' && Number.isFinite(rawUas) ? clamp(rawUas, 0, 100) : null;

    const rawAvg = computeWeightedFinalRaw(
      dailyAvg,
      utsScore,
      uasScore,
      subject.generatorSettings.weights
    );

    if (rawAvg === null) {
      result[student.id] = {
        studentId: student.id,
        sum: null,
        dailyAvg: null,
        utsScore: null,
        uasScore: null,
        rawAvg: null,
        displayAvg: null,
        filledCount: 0,
        actualRank: null,
      };
    } else {
      const displayAvg = roundAverage(rawAvg, subject.generatorSettings.roundingMode);
      result[student.id] = {
        studentId: student.id,
        sum: filledCount > 0 ? sum : null,
        dailyAvg: dailyAvg !== null ? Math.round(dailyAvg * 10) / 10 : null,
        utsScore,
        uasScore,
        rawAvg,
        displayAvg,
        filledCount,
        actualRank: null,
      };
      entries.push({
        studentId: student.id,
        sum: filledCount > 0 ? sum : 0,
        rawAvg,
        displayAvg,
      });
    }
  }

  // Sort by displayAvg descending first, then rawAvg descending, then sum descending
  entries.sort((a, b) => {
    if (b.displayAvg !== a.displayAvg) return b.displayAvg - a.displayAvg;
    if (Math.abs(b.rawAvg - a.rawAvg) > 1e-6) return b.rawAvg - a.rawAvg;
    return b.sum - a.sum;
  });

  for (let i = 0; i < entries.length; i++) {
    if (i === 0) {
      result[entries[i].studentId].actualRank = 1;
    } else {
      const prev = entries[i - 1];
      const curr = entries[i];
      const isTie =
        curr.displayAvg === prev.displayAvg &&
        Math.abs(curr.rawAvg - prev.rawAvg) <= 1e-6;
      result[curr.studentId].actualRank = isTie
        ? result[prev.studentId].actualRank
        : i + 1;
    }
  }

  return result;
}

/**
 * Distribute `targetSum` across `count` integers, each within [minVal, maxVal],
 * with natural realistic fluctuations within roughly +/- variance around the mean.
 */
export function distributeSumWithVariance(
  count: number,
  targetSum: number,
  minVal: number,
  maxVal: number,
  variance: number,
  rng: () => number = Math.random
): number[] {
  if (count <= 0) return [];
  const low = Math.min(minVal, maxVal);
  const high = Math.max(minVal, maxVal);
  const clampedSum = clamp(Math.round(targetSum), count * low, count * high);

  const base = Math.floor(clampedSum / count);
  let remainder = clampedSum - base * count;
  const arr = new Array<number>(count).fill(base);

  // Randomly spread remainder across indices so low/high positions are not biased left
  const indices = Array.from({ length: count }, (_, idx) => idx);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let i = 0; i < remainder; i++) {
    arr[indices[i]] += 1;
  }

  const effectiveVariance = Math.max(0, Math.round(variance));
  if (count === 1 || effectiveVariance === 0 || low === high) {
    return arr;
  }

  const mean = clampedSum / count;
  const bandLow = Math.max(low, Math.floor(mean - effectiveVariance));
  const bandHigh = Math.min(high, Math.ceil(mean + effectiveVariance));

  const steps = count * 8;
  for (let s = 0; s < steps; s++) {
    const i = Math.floor(rng() * count);
    const j = Math.floor(rng() * count);
    if (i === j) continue;

    const maxAdd = bandHigh - arr[i];
    const maxSub = arr[j] - bandLow;
    const maxDelta = Math.min(maxAdd, maxSub, effectiveVariance);
    if (maxDelta <= 0) continue;

    const delta = 1 + Math.floor(rng() * maxDelta);
    arr[i] += delta;
    arr[j] -= delta;
  }

  // Ensure columns aren't artificially identical when variance > 0 and room exists
  const allEqual = arr.every((v) => v === arr[0]);
  if (allEqual && count >= 2) {
    if (arr[0] + 1 <= bandHigh && arr[0] - 1 >= bandLow) {
      const i = Math.floor(rng() * count);
      let j = Math.floor(rng() * count);
      if (j === i) j = (i + 1) % count;
      arr[i] += 1;
      arr[j] -= 1;
    }
  }

  return arr;
}

/**
 * Generates realistic scores for a subject based on each student's Target Ranking.
 * - Guarantees unlocked component scores are in [minScore, maxScore].
 * - Guarantees student averages are >= minScore (when unlocked cells exist).
 * - Preserves manually locked cells untouched.
 * - Guarantees identical Target Ranking tiers receive equal total sums (with different
 *   per-column patterns) so ties stay tied, and strictly higher Target Ranking tiers
 *   receive >= total sums and >= rounded averages.
 */
export function generateRankedGrades(
  students: Student[],
  columns: GradeColumn[],
  targetRanks: Record<string, number | null>,
  existingScores: Record<string, Record<string, number | null>>,
  lockedCells: Record<string, Record<string, boolean>>,
  settings: GeneratorSettings,
  rng: () => number = Math.random
): Record<string, Record<string, number | null>> {
  const nextScores: Record<string, Record<string, number | null>> = {};

  if (students.length === 0 || columns.length === 0) {
    return existingScores;
  }

  const minScore = clamp(Math.round(settings.minScore), 0, 100);
  const maxScore = clamp(Math.round(settings.maxScore), minScore, 100);
  const variance = clamp(Math.round(settings.variance), 0, 30);
  const colCount = columns.length;

  // Group students into sorted rank tiers
  const rankedStudents = students.map((s, originalIdx) => {
    const r = targetRanks[s.id];
    const validRank =
      typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : Number.MAX_SAFE_INTEGER;
    return { student: s, rank: validRank, originalIdx };
  });

  rankedStudents.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.originalIdx - b.originalIdx;
  });

  // Extract unique rank tiers in ascending order
  const uniqueRanks: number[] = [];
  for (const item of rankedStudents) {
    if (uniqueRanks.length === 0 || uniqueRanks[uniqueRanks.length - 1] !== item.rank) {
      uniqueRanks.push(item.rank);
    }
  }

  const tierCount = uniqueRanks.length;
  const minTotal = colCount * minScore;
  const maxTotal = colCount * maxScore;
  const span = maxTotal - minTotal;

  // Leave slight natural headroom at top & bottom if span allows, so even Rank 1 & Rank Last fluctuate naturally
  const headroom =
    colCount >= 2 && maxScore - minScore >= 4 && span >= tierCount + 4
      ? Math.min(colCount, Math.max(1, Math.floor(colCount * 0.6)))
      : 0;

  const highTotal = maxTotal - headroom;
  const lowTotal = minTotal + headroom;

  const tierTargetSum = new Map<number, number>();
  if (tierCount === 1) {
    const mid = Math.round(lowTotal + rng() * Math.max(0, highTotal - lowTotal));
    tierTargetSum.set(uniqueRanks[0], clamp(mid, minTotal, maxTotal));
  } else {
    const slack = Math.max(0, span - (tierCount - 1));
    const maxTopDrop = Math.min(
      headroom + Math.max(1, Math.floor(colCount * 0.6)),
      Math.floor(slack * 0.3)
    );
    const topDrop = maxTopDrop > 0 ? Math.floor(rng() * (maxTopDrop + 1)) : 0;

    const maxBottomLift = Math.min(
      headroom + Math.max(1, Math.floor(colCount * 0.6)),
      Math.floor(Math.max(0, slack - topDrop) * 0.3)
    );
    const bottomLift = maxBottomLift > 0 ? Math.floor(rng() * (maxBottomLift + 1)) : 0;

    const topSum = clamp(maxTotal - topDrop, minTotal, maxTotal);
    const bottomSum = clamp(minTotal + bottomLift, minTotal, topSum);
    const totalDrop = topSum - bottomSum;

    if (totalDrop >= tierCount - 1) {
      const gapCount = tierCount - 1;
      const gaps = new Array<number>(gapCount).fill(1);
      let extra = totalDrop - gapCount;

      if (extra > 0) {
        const weights = Array.from({ length: gapCount }, () => 0.65 + rng() * 0.7);
        const weightSum = weights.reduce((a, b) => a + b, 0);
        let allocated = 0;
        const additions = weights.map((w) => {
          const add = Math.floor((extra * w) / weightSum);
          allocated += add;
          return add;
        });
        let rem = extra - allocated;
        const order = Array.from({ length: gapCount }, (_, idx) => idx);
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        for (let k = 0; k < rem; k++) {
          additions[order[k % gapCount]] += 1;
        }
        for (let g = 0; g < gapCount; g++) {
          gaps[g] += additions[g];
        }
      }

      let cursor = topSum;
      tierTargetSum.set(uniqueRanks[0], cursor);
      for (let t = 1; t < tierCount; t++) {
        cursor = clamp(cursor - gaps[t - 1], minTotal, maxTotal);
        tierTargetSum.set(uniqueRanks[t], cursor);
      }
    } else {
      let prevSum = topSum + 1;
      for (let t = 0; t < tierCount; t++) {
        const ratio = t / (tierCount - 1);
        let ideal = Math.round(topSum - ratio * totalDrop);
        if (ideal >= prevSum && prevSum > minTotal) {
          ideal = prevSum - 1;
        }
        ideal = clamp(ideal, minTotal, maxTotal);
        tierTargetSum.set(uniqueRanks[t], ideal);
        prevSum = ideal;
      }
    }
  }

  // Generate scores per student
  for (const item of rankedStudents) {
    const sid = item.student.id;
    const prevStudentScores = existingScores[sid] ?? {};
    const studentLocks = lockedCells[sid] ?? {};
    const targetSum = tierTargetSum.get(item.rank) ?? Math.round((minTotal + maxTotal) / 2);

    const unlockedCols: GradeColumn[] = [];
    let lockedSum = 0;

    const studentResult: Record<string, number | null> = {};

    for (const col of columns) {
      const isLocked = Boolean(studentLocks[col.id]);
      const existingVal = prevStudentScores[col.id];
      if (isLocked && typeof existingVal === 'number' && Number.isFinite(existingVal)) {
        studentResult[col.id] = existingVal;
        lockedSum += existingVal;
      } else {
        unlockedCols.push(col);
      }
    }

    if (unlockedCols.length > 0) {
      // Ensure overall average stays >= minScore (and >= ceilStep(minScore) when rounding to even/5)
      const avgStep = getRoundingStep(settings.roundingMode);
      const effectiveFloorAvg =
        avgStep > 1 ? Math.ceil(minScore / avgStep) * avgStep : minScore;
      const effectiveFloorForAvg = Math.min(maxScore, effectiveFloorAvg);

      const minRequiredForAvg = Math.max(targetSum, colCount * effectiveFloorForAvg);
      const desiredUnlockedSum = minRequiredForAvg - lockedSum;

      const compStep =
        settings.componentStep !== undefined
          ? settings.componentStep
          : settings.snapComponents && avgStep > 1
          ? avgStep
          : 1;

      let distributed: number[];
      if (compStep > 1) {
        const sMin = Math.ceil(minScore / compStep);
        const sMax = Math.floor(maxScore / compStep);
        if (sMin <= sMax) {
          const sTarget = Math.round(desiredUnlockedSum / compStep);
          const sVar = Math.max(1, Math.round(variance / compStep));
          distributed = distributeSumWithVariance(
            unlockedCols.length,
            sTarget,
            sMin,
            sMax,
            sVar,
            rng
          ).map((v) => v * compStep);
        } else {
          distributed = distributeSumWithVariance(
            unlockedCols.length,
            desiredUnlockedSum,
            minScore,
            maxScore,
            variance,
            rng
          );
        }
      } else {
        distributed = distributeSumWithVariance(
          unlockedCols.length,
          desiredUnlockedSum,
          minScore,
          maxScore,
          variance,
          rng
        );
      }

      unlockedCols.forEach((col, idx) => {
        studentResult[col.id] = distributed[idx];
      });
    }

    nextScores[sid] = studentResult;
  }

  return nextScores;
}

/**
 * Generate randomized scores for a SINGLE student row across all unlocked columns,
 * respecting minScore, maxScore, variance, componentStep (1, 2, or 5), AND keeping
 * the student's final SUM / RATA-RATA aligned with other students according to targetRanks.
 */
export function generateRowGrades(
  studentId: string,
  allStudents: Student[],
  columns: GradeColumn[],
  targetRanks: Record<string, number | null>,
  existingScores: Record<string, Record<string, number | null>>,
  lockedCells: Record<string, Record<string, boolean>>,
  settings: GeneratorSettings,
  rng: () => number = Math.random
): Record<string, number | null> {
  if (columns.length === 0) return existingScores[studentId] ?? {};

  const minScore = clamp(Math.round(settings.minScore), 0, 100);
  const maxScore = clamp(Math.round(settings.maxScore), minScore, 100);
  const variance = clamp(Math.round(settings.variance), 0, 30);
  const avgStep = getRoundingStep(settings.roundingMode);
  const effectiveFloorAvg = Math.min(
    maxScore,
    avgStep > 1 ? Math.ceil(minScore / avgStep) * avgStep : minScore
  );
  const compStep =
    settings.componentStep !== undefined
      ? settings.componentStep
      : settings.snapComponents && avgStep > 1
      ? avgStep
      : 1;

  const prevStudentScores = existingScores[studentId] ?? {};
  const studentLocks = lockedCells[studentId] ?? {};
  const unlockedCols: GradeColumn[] = [];
  let lockedSum = 0;
  const studentResult: Record<string, number | null> = {};

  for (const col of columns) {
    const isLocked = Boolean(studentLocks[col.id]);
    const existingVal = prevStudentScores[col.id];
    if (isLocked && typeof existingVal === 'number' && Number.isFinite(existingVal)) {
      studentResult[col.id] = existingVal;
      lockedSum += existingVal;
    } else {
      unlockedCols.push(col);
    }
  }

  if (unlockedCols.length === 0) {
    return studentResult;
  }

  const colCount = columns.length;
  const minPossibleTotal = Math.max(
    lockedSum + unlockedCols.length * minScore,
    colCount * effectiveFloorAvg
  );
  const maxPossibleTotal = lockedSum + unlockedCols.length * maxScore;
  const lowTotalBound = Math.min(minPossibleTotal, maxPossibleTotal);
  const highTotalBound = Math.max(minPossibleTotal, maxPossibleTotal);

  const rawMyRank = targetRanks[studentId];
  const myRank =
    typeof rawMyRank === 'number' && Number.isFinite(rawMyRank) && rawMyRank > 0
      ? rawMyRank
      : Number.MAX_SAFE_INTEGER;

  // Inspect existing sums of other students who have scores & valid ranks
  let tiedSum: number | null = null;
  let upperSumBound = Number.POSITIVE_INFINITY; // min sum among students with strictly better rank (< myRank)
  let lowerSumBound = Number.NEGATIVE_INFINITY; // max sum among students with strictly worse rank (> myRank)
  let hasOtherScores = false;

  for (const other of allStudents) {
    if (other.id === studentId) continue;
    const otherScores = existingScores[other.id] ?? {};
    let otherSum = 0;
    let filled = 0;
    for (const col of columns) {
      const v = otherScores[col.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        otherSum += v;
        filled += 1;
      }
    }
    if (filled === 0) continue;
    hasOtherScores = true;
    // Scale proportionally if partially filled so comparison stays fair
    const normalizedSum = filled === colCount ? otherSum : Math.round((otherSum / filled) * colCount);
    const r = targetRanks[other.id];
    const otherRank =
      typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : Number.MAX_SAFE_INTEGER;

    if (otherRank === myRank) {
      tiedSum = normalizedSum;
    } else if (otherRank < myRank) {
      upperSumBound = Math.min(upperSumBound, normalizedSum);
    } else if (otherRank > myRank) {
      lowerSumBound = Math.max(lowerSumBound, normalizedSum);
    }
  }

  let targetSum: number;
  if (!hasOtherScores) {
    const fullGenerated = generateRankedGrades(
      allStudents,
      columns,
      targetRanks,
      existingScores,
      lockedCells,
      settings,
      rng
    );
    return fullGenerated[studentId] ?? prevStudentScores;
  } else if (tiedSum !== null) {
    targetSum = clamp(tiedSum, lowTotalBound, highTotalBound);
  } else {
    const strictUpper = Number.isFinite(upperSumBound)
      ? Math.min(highTotalBound, upperSumBound - 1)
      : highTotalBound;
    const strictLower = Number.isFinite(lowerSumBound)
      ? Math.max(lowTotalBound, lowerSumBound + 1)
      : lowTotalBound;

    if (strictLower <= strictUpper) {
      // Pick a randomized target inside the valid rank window
      const mid = (strictLower + strictUpper) / 2;
      const spread = (strictUpper - strictLower) * 0.35;
      targetSum = clamp(
        Math.round(mid + (rng() * 2 - 1) * spread),
        strictLower,
        strictUpper
      );
    } else {
      // Fallback: clamp to the closest boundary respecting existing neighbors
      const fallbackIdeal = Math.round((lowTotalBound + highTotalBound) / 2);
      const upperCapped = Number.isFinite(upperSumBound)
        ? Math.min(highTotalBound, upperSumBound)
        : highTotalBound;
      const lowerCapped = Number.isFinite(lowerSumBound)
        ? Math.max(lowTotalBound, lowerSumBound)
        : lowTotalBound;
      targetSum =
        lowerCapped <= upperCapped
          ? Math.round((lowerCapped + upperCapped) / 2)
          : clamp(fallbackIdeal, lowTotalBound, highTotalBound);
    }
  }

  const desiredUnlockedSum = targetSum - lockedSum;
  let distributed: number[];
  if (compStep > 1) {
    const sMin = Math.ceil(minScore / compStep);
    const sMax = Math.floor(maxScore / compStep);
    if (sMin <= sMax) {
      const sTarget = Math.round(desiredUnlockedSum / compStep);
      const sVar = Math.max(1, Math.round(variance / compStep));
      distributed = distributeSumWithVariance(
        unlockedCols.length,
        sTarget,
        sMin,
        sMax,
        sVar,
        rng
      ).map((v) => v * compStep);
    } else {
      distributed = distributeSumWithVariance(
        unlockedCols.length,
        desiredUnlockedSum,
        minScore,
        maxScore,
        variance,
        rng
      );
    }
  } else {
    distributed = distributeSumWithVariance(
      unlockedCols.length,
      desiredUnlockedSum,
      minScore,
      maxScore,
      variance,
      rng
    );
  }

  unlockedCols.forEach((col, idx) => {
    studentResult[col.id] = distributed[idx];
  });

  return studentResult;
}

/**
 * Generate randomized scores for a SINGLE column across all students whose cell in that
 * column is not locked, accounting for scores in all other columns so that the final
 * total SUM and RATA-RATA stay synchronized with `targetRanks`.
 */
export function generateColumnGrades(
  colId: string,
  students: Student[],
  targetRanks: Record<string, number | null>,
  existingScores: Record<string, Record<string, number | null>>,
  lockedCells: Record<string, Record<string, boolean>>,
  settings: GeneratorSettings,
  rng: () => number = Math.random,
  columns?: GradeColumn[]
): Record<string, Record<string, number | null>> {
  if (students.length === 0) return existingScores;

  const minScore = clamp(Math.round(settings.minScore), 0, 100);
  const maxScore = clamp(Math.round(settings.maxScore), minScore, 100);
  const avgStep = getRoundingStep(settings.roundingMode);
  const effectiveFloorAvg = Math.min(
    maxScore,
    avgStep > 1 ? Math.ceil(minScore / avgStep) * avgStep : minScore
  );
  const step =
    settings.componentStep !== undefined
      ? settings.componentStep
      : settings.snapComponents && avgStep > 1
      ? avgStep
      : 1;

  // Determine other column IDs (either from provided columns or inferred from existingScores)
  const otherColIdSet = new Set<string>();
  if (columns && columns.length > 0) {
    for (const c of columns) {
      if (c.id !== colId) otherColIdSet.add(c.id);
    }
  } else {
    for (const s of students) {
      const sMap = existingScores[s.id] ?? {};
      for (const cid of Object.keys(sMap)) {
        if (cid !== colId) otherColIdSet.add(cid);
      }
    }
  }
  const otherColIds = Array.from(otherColIdSet);
  const totalColCount = otherColIds.length + 1;

  const ranked = students.map((s, idx) => {
    const r = targetRanks[s.id];
    const sScores = existingScores[s.id] ?? {};
    let otherSum = 0;
    let otherFilled = 0;
    for (const cid of otherColIds) {
      const v = sScores[cid];
      if (typeof v === 'number' && Number.isFinite(v)) {
        otherSum += v;
        otherFilled += 1;
      }
    }
    const isLocked = Boolean(lockedCells[s.id]?.[colId]);
    const existingVal = sScores[colId];
    const lockedVal =
      isLocked && typeof existingVal === 'number' && Number.isFinite(existingVal)
        ? existingVal
        : null;

    let colMin = minScore;
    let colMax = maxScore;
    if (step > 1) {
      const sMin = Math.ceil(minScore / step);
      const sMax = Math.floor(maxScore / step);
      if (sMin <= sMax) {
        colMin = sMin * step;
        colMax = sMax * step;
      }
    }

    if (lockedVal === null && otherFilled === otherColIds.length) {
      const floorReq = totalColCount * effectiveFloorAvg - otherSum;
      if (floorReq <= colMax) {
        colMin = Math.max(colMin, floorReq);
      }
    }

    const totalMin = lockedVal !== null ? otherSum + lockedVal : otherSum + colMin;
    const totalMax = lockedVal !== null ? otherSum + lockedVal : otherSum + colMax;

    return {
      id: s.id,
      rank: typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : Number.MAX_SAFE_INTEGER,
      idx,
      otherSum,
      lockedVal,
      colMin,
      colMax,
      totalMin,
      totalMax,
    };
  });

  ranked.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));

  // Group into rank tiers
  const tiers: Array<{ rank: number; items: typeof ranked; minSum: number; maxSum: number }> = [];
  for (const item of ranked) {
    const last = tiers[tiers.length - 1];
    if (!last || last.rank !== item.rank) {
      tiers.push({
        rank: item.rank,
        items: [item],
        minSum: item.totalMin,
        maxSum: item.totalMax,
      });
    } else {
      last.items.push(item);
      last.minSum = Math.max(last.minSum, item.totalMin);
      last.maxSum = Math.min(last.maxSum, item.totalMax);
    }
  }

  const K = tiers.length;
  // Backward pass for tightest lower bounds so higher tiers always have room above lower tiers
  const lo = new Array<number>(K);
  lo[K - 1] = tiers[K - 1].minSum;
  for (let t = K - 2; t >= 0; t--) {
    const desired = lo[t + 1] + 1;
    lo[t] = Math.max(
      tiers[t].minSum,
      desired <= tiers[t].maxSum ? desired : lo[t + 1]
    );
  }

  // Forward pass selecting organic target total sums in non-increasing rank order
  const tierTargetTotal = new Array<number>(K);
  let prevTotal = Number.POSITIVE_INFINITY;
  for (let t = 0; t < K; t++) {
    const tMin = Math.min(tiers[t].minSum, tiers[t].maxSum);
    const tMax = Math.max(tiers[t].minSum, tiers[t].maxSum);
    const strictHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal - 1) : tMax;
    const strictLo = Math.max(tMin, Math.min(lo[t], tMax));

    let chosen: number;
    if (strictLo <= strictHi) {
      // Pick organic randomized position inside [strictLo, strictHi] biased toward rank gradient
      const progress = K === 1 ? 0.5 : 1 - t / (K - 1);
      const basePos = strictLo + progress * (strictHi - strictLo);
      const jitter = (rng() - 0.5) * (strictHi - strictLo) * 0.6;
      chosen = clamp(Math.round(basePos + jitter), strictLo, strictHi);
    } else {
      const relaxedHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal) : tMax;
      chosen = strictLo <= relaxedHi ? strictLo : clamp(prevTotal, tMin, tMax);
    }
    tierTargetTotal[t] = chosen;
    prevTotal = chosen;
  }

  const nextScores: Record<string, Record<string, number | null>> = { ...existingScores };
  for (let t = 0; t < K; t++) {
    const targetTotal = tierTargetTotal[t];
    for (const item of tiers[t].items) {
      if (item.lockedVal !== null) continue;
      let val = clamp(targetTotal - item.otherSum, item.colMin, item.colMax);
      if (step > 1) {
        val = snapValueToStep(val, step as 2 | 5, item.colMin, item.colMax);
      }
      nextScores[item.id] = {
        ...(existingScores[item.id] ?? {}),
        [colId]: val,
      };
    }
  }
  return nextScores;
}

function snapValueToStep(val: number, step: 2 | 5, minScore: number, maxScore: number): number {
  const low = clamp(Math.round(minScore), 0, 100);
  const high = clamp(Math.round(maxScore), low, 100);
  const sMin = Math.ceil(low / step);
  const sMax = Math.floor(high / step);
  if (sMin <= sMax) {
    return clamp(Math.round(val / step), sMin, sMax) * step;
  }
  return clamp(Math.round(val / step) * step, 0, 100);
}

/**
 * Round existing unlocked scores for a SINGLE student row to nearest multiple of 2 or 5.
 */
export function roundRowScores(
  studentId: string,
  columns: GradeColumn[],
  existingScores: Record<string, Record<string, number | null>>,
  lockedCells: Record<string, Record<string, boolean>>,
  step: 2 | 5,
  minScore: number,
  maxScore: number
): Record<string, number | null> {
  const prevRow = existingScores[studentId] ?? {};
  const locks = lockedCells[studentId] ?? {};
  const nextRow: Record<string, number | null> = { ...prevRow };

  for (const col of columns) {
    if (locks[col.id]) continue;
    const val = prevRow[col.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      nextRow[col.id] = snapValueToStep(val, step, minScore, maxScore);
    }
  }
  return nextRow;
}

/**
 * Round existing unlocked scores for a SINGLE column across all students to nearest multiple of 2 or 5.
 */
export function roundColumnScores(
  colId: string,
  students: Student[],
  existingScores: Record<string, Record<string, number | null>>,
  lockedCells: Record<string, Record<string, boolean>>,
  step: 2 | 5,
  minScore: number,
  maxScore: number
): Record<string, Record<string, number | null>> {
  const nextScores: Record<string, Record<string, number | null>> = { ...existingScores };
  for (const student of students) {
    const isLocked = Boolean(lockedCells[student.id]?.[colId]);
    if (isLocked) continue;
    const val = existingScores[student.id]?.[colId];
    if (typeof val === 'number' && Number.isFinite(val)) {
      nextScores[student.id] = {
        ...(existingScores[student.id] ?? {}),
        [colId]: snapValueToStep(val, step, minScore, maxScore),
      };
    }
  }
  return nextScores;
}

function resolveGeneratorBounds(settings: GeneratorSettings) {
  const minScore = clamp(Math.round(settings.minScore), 0, 100);
  const maxScore = clamp(Math.round(settings.maxScore), minScore, 100);
  const variance = clamp(Math.round(settings.variance), 0, 30);
  const avgStep = getRoundingStep(settings.roundingMode);
  const effectiveFloorAvg = Math.min(
    maxScore,
    avgStep > 1 ? Math.ceil(minScore / avgStep) * avgStep : minScore
  );
  const compStep: 1 | 2 | 5 =
    settings.componentStep !== undefined
      ? settings.componentStep
      : settings.snapComponents && avgStep > 1
      ? (avgStep as 2 | 5)
      : 1;

  let cellMin = minScore;
  let cellMax = maxScore;
  if (compStep > 1) {
    const sMin = Math.ceil(minScore / compStep);
    const sMax = Math.floor(maxScore / compStep);
    if (sMin <= sMax) {
      cellMin = sMin * compStep;
      cellMax = sMax * compStep;
    }
  }

  return {
    minScore,
    maxScore,
    variance,
    avgStep,
    effectiveFloorAvg,
    compStep,
    cellMin,
    cellMax,
  };
}

function snapToValidStep(
  val: number,
  compStep: 1 | 2 | 5,
  cellMin: number,
  cellMax: number
): number {
  const clamped = clamp(Math.round(val), cellMin, cellMax);
  if (compStep === 2 || compStep === 5) {
    return snapValueToStep(clamped, compStep, cellMin, cellMax);
  }
  return clamped;
}

function solveWeightedStudentComponents(params: {
  columns: GradeColumn[];
  prevDailyRow: Record<string, number | null>;
  dailyLocks: Record<string, boolean>;
  prevUts: number | null;
  utsLocked: boolean;
  prevUas: number | null;
  uasLocked: boolean;
  targetFinal: number;
  settings: GeneratorSettings;
  rng: () => number;
}): {
  dailyRow: Record<string, number | null>;
  utsScore: number;
  uasScore: number;
  achievedRaw: number;
} {
  const {
    columns,
    prevDailyRow,
    dailyLocks,
    prevUts,
    utsLocked,
    prevUas,
    uasLocked,
    targetFinal,
    settings,
    rng,
  } = params;

  const { variance, effectiveFloorAvg, compStep, cellMin, cellMax } =
    resolveGeneratorBounds(settings);
  const weights = getEffectiveWeights(settings.weights);
  const totalWeight = weights.daily + weights.uts + weights.uas;
  const wD = totalWeight > 0 ? weights.daily / totalWeight : 0.5;
  const wU = totalWeight > 0 ? weights.uts / totalWeight : 0.3;
  const wA = totalWeight > 0 ? weights.uas / totalWeight : 0.2;

  const dailyRow: Record<string, number | null> = {};
  const unlockedDailyIds: string[] = [];
  let lockedDailySum = 0;

  for (const col of columns) {
    const existing = prevDailyRow[col.id];
    if (dailyLocks[col.id] && typeof existing === 'number' && Number.isFinite(existing)) {
      dailyRow[col.id] = existing;
      lockedDailySum += existing;
    } else {
      unlockedDailyIds.push(col.id);
    }
  }

  const hasLockedUts =
    utsLocked && typeof prevUts === 'number' && Number.isFinite(prevUts);
  const hasLockedUas =
    uasLocked && typeof prevUas === 'number' && Number.isFinite(prevUas);

  let utsScore = hasLockedUts
    ? prevUts!
    : snapToValidStep(
        targetFinal + (rng() * 2 - 1) * variance,
        compStep,
        cellMin,
        cellMax
      );
  let uasScore = hasLockedUas
    ? prevUas!
    : snapToValidStep(
        targetFinal + (rng() * 2 - 1) * variance,
        compStep,
        cellMin,
        cellMax
      );

  if (unlockedDailyIds.length > 0) {
    const colCount = columns.length;
    const neededDailyAvg =
      wD > 0.02
        ? (targetFinal - wU * utsScore - wA * uasScore) / wD
        : targetFinal;
    const desiredUnlockedDailySum = neededDailyAvg * colCount - lockedDailySum;

    let distributed: number[];
    if (compStep > 1) {
      const sMin = Math.ceil(cellMin / compStep);
      const sMax = Math.floor(cellMax / compStep);
      if (sMin <= sMax) {
        const sTarget = Math.round(desiredUnlockedDailySum / compStep);
        const sVar = Math.max(1, Math.round(variance / compStep));
        distributed = distributeSumWithVariance(
          unlockedDailyIds.length,
          sTarget,
          sMin,
          sMax,
          sVar,
          rng
        ).map((v) => v * compStep);
      } else {
        distributed = distributeSumWithVariance(
          unlockedDailyIds.length,
          desiredUnlockedDailySum,
          cellMin,
          cellMax,
          variance,
          rng
        );
      }
    } else {
      distributed = distributeSumWithVariance(
        unlockedDailyIds.length,
        desiredUnlockedDailySum,
        cellMin,
        cellMax,
        variance,
        rng
      );
    }

    unlockedDailyIds.forEach((cid, idx) => {
      dailyRow[cid] = distributed[idx];
    });
  }

  const computeCurRaw = (): number => {
    let dSum = 0;
    let dCount = 0;
    for (const col of columns) {
      const v = dailyRow[col.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        dSum += v;
        dCount += 1;
      }
    }
    const dAvg = dCount > 0 ? dSum / dCount : null;
    return computeWeightedFinalRaw(dAvg, utsScore, uasScore, weights) ?? targetFinal;
  };

  // Coordinate-descent polish across all unlocked slots (daily, UTS, UAS)
  for (let iter = 0; iter < 40; iter++) {
    const curRaw = computeCurRaw();
    const curErr = Math.abs(curRaw - targetFinal);
    if (curErr < 0.005) break;

    type CandidateMove = {
      kind: 'daily' | 'uts' | 'uas';
      colId?: string;
      nextVal: number;
      err: number;
      spreadPenalty: number;
    };
    const candidates: CandidateMove[] = [];

    const considerCandidate = (
      kind: 'daily' | 'uts' | 'uas',
      curVal: number,
      delta: number,
      colId?: string
    ) => {
      const nextVal = curVal + delta;
      if (nextVal < cellMin || nextVal > cellMax) return;

      const prevUtsVal = utsScore;
      const prevUasVal = uasScore;
      const prevDailyVal = colId ? dailyRow[colId] : undefined;

      if (kind === 'uts') utsScore = nextVal;
      else if (kind === 'uas') uasScore = nextVal;
      else if (colId) dailyRow[colId] = nextVal;

      const nextRaw = computeCurRaw();
      const nextDisplay = roundAverage(nextRaw, settings.roundingMode);
      const violatesFloor =
        targetFinal >= effectiveFloorAvg && nextDisplay < effectiveFloorAvg;
      const err = Math.abs(nextRaw - targetFinal) + (violatesFloor ? 100 : 0);
      const spreadPenalty = Math.abs(nextVal - targetFinal) * 1e-4;

      if (kind === 'uts') utsScore = prevUtsVal;
      else if (kind === 'uas') uasScore = prevUasVal;
      else if (colId) dailyRow[colId] = prevDailyVal ?? null;

      if (err + 1e-9 < curErr) {
        candidates.push({ kind, colId, nextVal, err, spreadPenalty });
      }
    };

    for (const cid of unlockedDailyIds) {
      const val = dailyRow[cid] ?? cellMin;
      considerCandidate('daily', val, compStep, cid);
      considerCandidate('daily', val, -compStep, cid);
    }
    if (!hasLockedUts) {
      considerCandidate('uts', utsScore, compStep);
      considerCandidate('uts', utsScore, -compStep);
    }
    if (!hasLockedUas) {
      considerCandidate('uas', uasScore, compStep);
      considerCandidate('uas', uasScore, -compStep);
    }

    if (candidates.length === 0) break;
    let bestMove = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i];
      if (
        cand.err < bestMove.err - 1e-9 ||
        (Math.abs(cand.err - bestMove.err) <= 1e-9 &&
          cand.spreadPenalty < bestMove.spreadPenalty)
      ) {
        bestMove = cand;
      }
    }
    if (bestMove.kind === 'uts') utsScore = bestMove.nextVal;
    else if (bestMove.kind === 'uas') uasScore = bestMove.nextVal;
    else if (bestMove.colId) dailyRow[bestMove.colId] = bestMove.nextVal;
  }

  return {
    dailyRow,
    utsScore,
    uasScore,
    achievedRaw: computeCurRaw(),
  };
}

function computeStudentAchievableFinalRange(
  columns: GradeColumn[],
  prevDailyRow: Record<string, number | null>,
  dailyLocks: Record<string, boolean>,
  prevUts: number | null,
  utsLocked: boolean,
  prevUas: number | null,
  uasLocked: boolean,
  settings: GeneratorSettings
): { minFinal: number; maxFinal: number } {
  const { effectiveFloorAvg, cellMin, cellMax } = resolveGeneratorBounds(settings);
  const weights = getEffectiveWeights(settings.weights);

  let minDailySum = 0;
  let maxDailySum = 0;
  let unlockedCount = 0;
  for (const col of columns) {
    const existing = prevDailyRow[col.id];
    if (dailyLocks[col.id] && typeof existing === 'number' && Number.isFinite(existing)) {
      minDailySum += existing;
      maxDailySum += existing;
    } else {
      minDailySum += cellMin;
      maxDailySum += cellMax;
      unlockedCount += 1;
    }
  }

  const colCount = columns.length;
  const minDailyAvg = colCount > 0 ? minDailySum / colCount : null;
  const maxDailyAvg = colCount > 0 ? maxDailySum / colCount : null;

  const hasLockedUts =
    utsLocked && typeof prevUts === 'number' && Number.isFinite(prevUts);
  const hasLockedUas =
    uasLocked && typeof prevUas === 'number' && Number.isFinite(prevUas);

  const minUts = hasLockedUts ? prevUts! : cellMin;
  const maxUts = hasLockedUts ? prevUts! : cellMax;
  const minUas = hasLockedUas ? prevUas! : cellMin;
  const maxUas = hasLockedUas ? prevUas! : cellMax;

  const hasAnyUnlocked = unlockedCount > 0 || !hasLockedUts || !hasLockedUas;
  const rawMin = computeWeightedFinalRaw(minDailyAvg, minUts, minUas, weights) ?? cellMin;
  const rawMax = computeWeightedFinalRaw(maxDailyAvg, maxUts, maxUas, weights) ?? cellMax;

  const minFinal = hasAnyUnlocked
    ? clamp(Math.max(rawMin, effectiveFloorAvg), 0, Math.max(rawMin, rawMax))
    : rawMin;
  const maxFinal = Math.max(minFinal, rawMax);

  return { minFinal, maxFinal };
}

/**
 * Generate realistic Daily + UTS + UAS scores for a complete SubjectData so that
 * weighted Nilai Akhir (max 100) respects [minScore, maxScore], locked cells, and targetRanks.
 */
export function generateRankedSubjectScores(
  students: Student[],
  subject: SubjectData,
  targetRanks: Record<string, number | null>,
  settingsOverride?: Partial<GeneratorSettings>,
  rng: () => number = Math.random
): {
  scores: Record<string, Record<string, number | null>>;
  utsScores: Record<string, number | null>;
  uasScores: Record<string, number | null>;
} {
  const settings: GeneratorSettings = {
    ...subject.generatorSettings,
    ...(settingsOverride ?? {}),
  };

  if (students.length === 0) {
    return {
      scores: subject.scores,
      utsScores: subject.utsScores ?? {},
      uasScores: subject.uasScores ?? {},
    };
  }

  const ranked = students.map((s, originalIdx) => {
    const r = targetRanks[s.id];
    const rank =
      typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : Number.MAX_SAFE_INTEGER;
    const prevDaily = subject.scores[s.id] ?? {};
    const dLocks = subject.lockedCells[s.id] ?? {};
    const prevUts = subject.utsScores?.[s.id] ?? null;
    const uLock = Boolean(subject.lockedUts?.[s.id]);
    const prevUas = subject.uasScores?.[s.id] ?? null;
    const aLock = Boolean(subject.lockedUas?.[s.id]);

    const bounds = computeStudentAchievableFinalRange(
      subject.columns,
      prevDaily,
      dLocks,
      prevUts,
      uLock,
      prevUas,
      aLock,
      settings
    );

    return {
      student: s,
      rank,
      originalIdx,
      prevDaily,
      dLocks,
      prevUts,
      uLock,
      prevUas,
      aLock,
      ...bounds,
    };
  });

  ranked.sort((a, b) =>
    a.rank !== b.rank ? a.rank - b.rank : a.originalIdx - b.originalIdx
  );

  // Group into rank tiers
  const tiers: Array<{
    rank: number;
    items: typeof ranked;
    minFinal: number;
    maxFinal: number;
  }> = [];
  for (const item of ranked) {
    const last = tiers[tiers.length - 1];
    if (!last || last.rank !== item.rank) {
      tiers.push({
        rank: item.rank,
        items: [item],
        minFinal: item.minFinal,
        maxFinal: item.maxFinal,
      });
    } else {
      last.items.push(item);
      last.minFinal = Math.max(last.minFinal, item.minFinal);
      last.maxFinal = Math.min(last.maxFinal, item.maxFinal);
    }
  }

  const K = tiers.length;
  const globalSpan = Math.max(
    0,
    (tiers[0]?.maxFinal ?? 95) - (tiers[K - 1]?.minFinal ?? 75)
  );
  const rawMaxUniformStep = K > 1 ? (globalSpan * 0.9) / (K - 1) : 0;
  const stepQ =
    K <= 1
      ? 0
      : globalSpan >= (K - 1) * 1.15
      ? 1.0
      : Math.max(0.1, Math.floor(rawMaxUniformStep * 10) / 10);

  // Backward bounds pass
  const lo = new Array<number>(K);
  lo[K - 1] = Math.min(tiers[K - 1].minFinal, tiers[K - 1].maxFinal);
  for (let t = K - 2; t >= 0; t--) {
    const tMin = Math.min(tiers[t].minFinal, tiers[t].maxFinal);
    const tMax = Math.max(tiers[t].minFinal, tiers[t].maxFinal);
    const desired = lo[t + 1] + stepQ;
    lo[t] = Math.max(tMin, desired <= tMax ? desired : lo[t + 1]);
  }

  // Forward pass picking organic target finals
  const tierTargets = new Array<number>(K);
  let prevTarget = Number.POSITIVE_INFINITY;
  for (let t = 0; t < K; t++) {
    const tMin = Math.min(tiers[t].minFinal, tiers[t].maxFinal);
    const tMax = Math.max(tiers[t].minFinal, tiers[t].maxFinal);
    const strictHi = Number.isFinite(prevTarget)
      ? Math.min(tMax, prevTarget - stepQ)
      : tMax;
    const strictLo = Math.max(tMin, Math.min(lo[t], tMax));

    let chosen: number;
    if (K === 1) {
      chosen = tMin + (0.35 + rng() * 0.35) * (tMax - tMin);
    } else if (strictLo <= strictHi) {
      const progress = 1 - t / (K - 1);
      const basePos = strictLo + progress * (strictHi - strictLo);
      const jitter = (rng() - 0.5) * (strictHi - strictLo) * 0.35;
      chosen = clamp(basePos + jitter, strictLo, strictHi);
    } else {
      const relaxedHi = Number.isFinite(prevTarget) ? Math.min(tMax, prevTarget) : tMax;
      chosen = strictLo <= relaxedHi ? strictLo : clamp(prevTarget, tMin, tMax);
    }
    tierTargets[t] = Math.round(chosen * 10) / 10;
    prevTarget = tierTargets[t];
  }

  const nextScores: Record<string, Record<string, number | null>> = {};
  const nextUts: Record<string, number | null> = {};
  const nextUas: Record<string, number | null> = {};

  for (let t = 0; t < K; t++) {
    const tier = tiers[t];
    const baseTarget = tierTargets[t];
    let tieTemplate: {
      dailyValues: Array<number | null>;
      uts: number;
      uas: number;
      achievedRaw: number;
    } | null = null;

    for (const item of tier.items) {
      const sid = item.student.id;
      const hasAnyLock =
        item.uLock ||
        item.aLock ||
        subject.columns.some((c) => Boolean(item.dLocks[c.id]));

      // For tied students without locks, clone weighted pattern with shuffled daily order so ties stay exact
      if (tieTemplate && !hasAnyLock && subject.columns.length === tieTemplate.dailyValues.length) {
        const shuffledVals = [...tieTemplate.dailyValues];
        for (let i = shuffledVals.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [shuffledVals[i], shuffledVals[j]] = [shuffledVals[j], shuffledVals[i]];
        }
        const clonedDaily: Record<string, number | null> = {};
        subject.columns.forEach((col, idx) => {
          clonedDaily[col.id] = shuffledVals[idx];
        });
        nextScores[sid] = clonedDaily;
        nextUts[sid] = tieTemplate.uts;
        nextUas[sid] = tieTemplate.uas;
        continue;
      }

      const solved = solveWeightedStudentComponents({
        columns: subject.columns,
        prevDailyRow: item.prevDaily,
        dailyLocks: item.dLocks,
        prevUts: item.prevUts,
        utsLocked: item.uLock,
        prevUas: item.prevUas,
        uasLocked: item.aLock,
        targetFinal: tieTemplate ? tieTemplate.achievedRaw : baseTarget,
        settings,
        rng,
      });

      nextScores[sid] = solved.dailyRow;
      nextUts[sid] = solved.utsScore;
      nextUas[sid] = solved.uasScore;

      if (!tieTemplate) {
        tieTemplate = {
          dailyValues: subject.columns.map((c) => solved.dailyRow[c.id] ?? null),
          uts: solved.utsScore,
          uas: solved.uasScore,
          achievedRaw: solved.achievedRaw,
        };
      }
    }
  }

  return { scores: nextScores, utsScores: nextUts, uasScores: nextUas };
}

/**
 * Randomize unlocked daily, UTS, and UAS scores for a SINGLE student row,
 * keeping weighted Nilai Akhir aligned with other students' targetRanks.
 */
export function generateRowSubjectScores(
  studentId: string,
  allStudents: Student[],
  subject: SubjectData,
  targetRanks: Record<string, number | null>,
  settingsOverride?: Partial<GeneratorSettings>,
  rng: () => number = Math.random
): {
  dailyRow: Record<string, number | null>;
  utsScore: number | null;
  uasScore: number | null;
} {
  const settings: GeneratorSettings = {
    ...subject.generatorSettings,
    ...(settingsOverride ?? {}),
  };
  const prevDaily = subject.scores[studentId] ?? {};
  const dLocks = subject.lockedCells[studentId] ?? {};
  const prevUts = subject.utsScores?.[studentId] ?? null;
  const uLock = Boolean(subject.lockedUts?.[studentId]);
  const prevUas = subject.uasScores?.[studentId] ?? null;
  const aLock = Boolean(subject.lockedUas?.[studentId]);

  const { minFinal, maxFinal } = computeStudentAchievableFinalRange(
    subject.columns,
    prevDaily,
    dLocks,
    prevUts,
    uLock,
    prevUas,
    aLock,
    settings
  );

  const rawMyRank = targetRanks[studentId];
  const myRank =
    typeof rawMyRank === 'number' && Number.isFinite(rawMyRank) && rawMyRank > 0
      ? rawMyRank
      : Number.MAX_SAFE_INTEGER;

  const existingMetrics = computeSubjectMetrics(allStudents, {
    ...subject,
    generatorSettings: settings,
  });

  let tiedRaw: number | null = null;
  let upperBound = Number.POSITIVE_INFINITY;
  let lowerBound = Number.NEGATIVE_INFINITY;
  let hasOtherScores = false;

  for (const other of allStudents) {
    if (other.id === studentId) continue;
    const om = existingMetrics[other.id];
    if (!om || om.rawAvg === null) continue;
    hasOtherScores = true;
    const r = targetRanks[other.id];
    const otherRank =
      typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : Number.MAX_SAFE_INTEGER;

    if (otherRank === myRank) {
      tiedRaw = om.rawAvg;
    } else if (otherRank < myRank) {
      upperBound = Math.min(upperBound, om.rawAvg);
    } else if (otherRank > myRank) {
      lowerBound = Math.max(lowerBound, om.rawAvg);
    }
  }

  if (!hasOtherScores) {
    const full = generateRankedSubjectScores(
      allStudents,
      subject,
      targetRanks,
      settings,
      rng
    );
    return {
      dailyRow: full.scores[studentId] ?? prevDaily,
      utsScore: full.utsScores[studentId] ?? prevUts,
      uasScore: full.uasScores[studentId] ?? prevUas,
    };
  }

  let targetFinal: number;
  if (tiedRaw !== null) {
    targetFinal = clamp(tiedRaw, minFinal, maxFinal);
  } else {
    const strictHi = Number.isFinite(upperBound)
      ? Math.min(maxFinal, upperBound - 0.15)
      : maxFinal;
    const strictLo = Number.isFinite(lowerBound)
      ? Math.max(minFinal, lowerBound + 0.15)
      : minFinal;

    if (strictLo <= strictHi) {
      const mid = (strictLo + strictHi) / 2;
      const spread = (strictHi - strictLo) * 0.35;
      targetFinal = clamp(mid + (rng() * 2 - 1) * spread, strictLo, strictHi);
    } else {
      const hiCap = Number.isFinite(upperBound) ? Math.min(maxFinal, upperBound) : maxFinal;
      const loCap = Number.isFinite(lowerBound) ? Math.max(minFinal, lowerBound) : minFinal;
      targetFinal =
        loCap <= hiCap
          ? (loCap + hiCap) / 2
          : clamp((minFinal + maxFinal) / 2, minFinal, maxFinal);
    }
  }

  const solved = solveWeightedStudentComponents({
    columns: subject.columns,
    prevDailyRow: prevDaily,
    dailyLocks: dLocks,
    prevUts,
    utsLocked: uLock,
    prevUas,
    uasLocked: aLock,
    targetFinal,
    settings,
    rng,
  });

  return {
    dailyRow: solved.dailyRow,
    utsScore: solved.utsScore,
    uasScore: solved.uasScore,
  };
}

/**
 * Generate randomized scores for a SINGLE daily column inside a SubjectData,
 * accounting for other daily columns, UTS, UAS, and percentage weights so weighted Nilai Akhir
 * stays synchronized with targetRanks.
 */
export function generateDailyColumnSubjectScores(
  colId: string,
  students: Student[],
  subject: SubjectData,
  targetRanks: Record<string, number | null>,
  settingsOverride?: Partial<GeneratorSettings>,
  rng: () => number = Math.random
): Record<string, Record<string, number | null>> {
  if (students.length === 0) return subject.scores;
  const settings: GeneratorSettings = {
    ...subject.generatorSettings,
    ...(settingsOverride ?? {}),
  };
  const { compStep, cellMin, cellMax, effectiveFloorAvg } =
    resolveGeneratorBounds(settings);
  const weights = getEffectiveWeights(settings.weights);

  const otherColIds = subject.columns
    .filter((c) => c.id !== colId)
    .map((c) => c.id);
  const totalColCount = otherColIds.length + 1;

  const evalFinalForCellVal = (
    otherSum: number,
    uts: number | null,
    uas: number | null,
    val: number
  ): number => {
    const dailyAvg = (otherSum + val) / totalColCount;
    return computeWeightedFinalRaw(dailyAvg, uts, uas, weights) ?? val;
  };

  const ranked = students.map((s, idx) => {
    const r = targetRanks[s.id];
    const sScores = subject.scores[s.id] ?? {};
    let otherSum = 0;
    for (const cid of otherColIds) {
      const v = sScores[cid];
      if (typeof v === 'number' && Number.isFinite(v)) otherSum += v;
    }
    const uts = subject.utsScores?.[s.id] ?? null;
    const uas = subject.uasScores?.[s.id] ?? null;
    const isLocked = Boolean(subject.lockedCells[s.id]?.[colId]);
    const existingVal = sScores[colId];
    const lockedVal =
      isLocked && typeof existingVal === 'number' && Number.isFinite(existingVal)
        ? existingVal
        : null;

    let effMin = cellMin;
    if (lockedVal === null) {
      // Raise effMin if needed to satisfy effectiveFloorAvg
      for (let v = cellMin; v <= cellMax; v += compStep) {
        if (roundAverage(evalFinalForCellVal(otherSum, uts, uas, v), settings.roundingMode) >= effectiveFloorAvg) {
          effMin = v;
          break;
        }
      }
    }

    const totalMin =
      lockedVal !== null
        ? evalFinalForCellVal(otherSum, uts, uas, lockedVal)
        : evalFinalForCellVal(otherSum, uts, uas, effMin);
    const totalMax =
      lockedVal !== null
        ? evalFinalForCellVal(otherSum, uts, uas, lockedVal)
        : evalFinalForCellVal(otherSum, uts, uas, cellMax);

    return {
      id: s.id,
      rank:
        typeof r === 'number' && Number.isFinite(r) && r > 0
          ? r
          : Number.MAX_SAFE_INTEGER,
      idx,
      otherSum,
      uts,
      uas,
      lockedVal,
      colMin: effMin,
      colMax: cellMax,
      totalMin,
      totalMax,
    };
  });

  ranked.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));

  const tiers: Array<{
    rank: number;
    items: typeof ranked;
    minFinal: number;
    maxFinal: number;
  }> = [];
  for (const item of ranked) {
    const last = tiers[tiers.length - 1];
    if (!last || last.rank !== item.rank) {
      tiers.push({
        rank: item.rank,
        items: [item],
        minFinal: item.totalMin,
        maxFinal: item.totalMax,
      });
    } else {
      last.items.push(item);
      last.minFinal = Math.max(last.minFinal, item.totalMin);
      last.maxFinal = Math.min(last.maxFinal, item.totalMax);
    }
  }

  const K = tiers.length;
  const lo = new Array<number>(K);
  lo[K - 1] = Math.min(tiers[K - 1].minFinal, tiers[K - 1].maxFinal);
  for (let t = K - 2; t >= 0; t--) {
    const desired = lo[t + 1] + 0.1;
    lo[t] = Math.max(
      tiers[t].minFinal,
      desired <= tiers[t].maxFinal ? desired : lo[t + 1]
    );
  }

  const nextScores: Record<string, Record<string, number | null>> = {
    ...subject.scores,
  };
  let prevTotal = Number.POSITIVE_INFINITY;
  for (let t = 0; t < K; t++) {
    const tMin = Math.min(tiers[t].minFinal, tiers[t].maxFinal);
    const tMax = Math.max(tiers[t].minFinal, tiers[t].maxFinal);
    const strictHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal - 0.1) : tMax;
    const strictLo = Math.max(tMin, Math.min(lo[t], tMax));

    let targetFinal: number;
    if (strictLo <= strictHi) {
      const progress = K === 1 ? 0.5 : 1 - t / (K - 1);
      const basePos = strictLo + progress * (strictHi - strictLo);
      const jitter = (rng() - 0.5) * (strictHi - strictLo) * 0.6;
      targetFinal = clamp(basePos + jitter, strictLo, strictHi);
    } else {
      const relaxedHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal) : tMax;
      targetFinal = strictLo <= relaxedHi ? strictLo : clamp(prevTotal, tMin, tMax);
    }
    prevTotal = targetFinal;

    for (const item of tiers[t].items) {
      if (item.lockedVal !== null) continue;
      let bestVal = item.colMin;
      let bestErr = Number.POSITIVE_INFINITY;
      for (let v = item.colMin; v <= item.colMax; v += compStep) {
        const cand = evalFinalForCellVal(item.otherSum, item.uts, item.uas, v);
        const err = Math.abs(cand - targetFinal);
        if (err < bestErr) {
          bestErr = err;
          bestVal = v;
        }
      }
      nextScores[item.id] = {
        ...(subject.scores[item.id] ?? {}),
        [colId]: bestVal,
      };
    }
  }

  return nextScores;
}

/**
 * Generate randomized scores for UTS or UAS column across all unlocked students,
 * accounting for daily scores, the other exam score, and percentage weights so weighted
 * Nilai Akhir stays synchronized with targetRanks.
 */
export function generateSpecialColumnScores(
  kind: 'uts' | 'uas',
  students: Student[],
  subject: SubjectData,
  targetRanks: Record<string, number | null>,
  settingsOverride?: Partial<GeneratorSettings>,
  rng: () => number = Math.random
): Record<string, number | null> {
  const existingMap =
    kind === 'uts' ? subject.utsScores ?? {} : subject.uasScores ?? {};
  const lockedMap =
    kind === 'uts' ? subject.lockedUts ?? {} : subject.lockedUas ?? {};
  if (students.length === 0) return existingMap;

  const settings: GeneratorSettings = {
    ...subject.generatorSettings,
    ...(settingsOverride ?? {}),
  };
  const { compStep, cellMin, cellMax, effectiveFloorAvg } =
    resolveGeneratorBounds(settings);
  const weights = getEffectiveWeights(settings.weights);

  const evalFinalForSpecial = (
    dailyAvg: number | null,
    otherExam: number | null,
    val: number
  ): number => {
    const uts = kind === 'uts' ? val : otherExam;
    const uas = kind === 'uts' ? otherExam : val;
    return computeWeightedFinalRaw(dailyAvg, uts, uas, weights) ?? val;
  };

  const ranked = students.map((s, idx) => {
    const r = targetRanks[s.id];
    const sScores = subject.scores[s.id] ?? {};
    let dSum = 0;
    let dCount = 0;
    for (const c of subject.columns) {
      const v = sScores[c.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        dSum += v;
        dCount += 1;
      }
    }
    const dailyAvg = dCount > 0 ? dSum / dCount : null;
    const otherExam =
      kind === 'uts'
        ? subject.uasScores?.[s.id] ?? null
        : subject.utsScores?.[s.id] ?? null;

    const existingVal = existingMap[s.id];
    const lockedVal =
      Boolean(lockedMap[s.id]) &&
      typeof existingVal === 'number' &&
      Number.isFinite(existingVal)
        ? existingVal
        : null;

    let effMin = cellMin;
    if (lockedVal === null) {
      for (let v = cellMin; v <= cellMax; v += compStep) {
        if (
          roundAverage(
            evalFinalForSpecial(dailyAvg, otherExam, v),
            settings.roundingMode
          ) >= effectiveFloorAvg
        ) {
          effMin = v;
          break;
        }
      }
    }

    const totalMin =
      lockedVal !== null
        ? evalFinalForSpecial(dailyAvg, otherExam, lockedVal)
        : evalFinalForSpecial(dailyAvg, otherExam, effMin);
    const totalMax =
      lockedVal !== null
        ? evalFinalForSpecial(dailyAvg, otherExam, lockedVal)
        : evalFinalForSpecial(dailyAvg, otherExam, cellMax);

    return {
      id: s.id,
      rank:
        typeof r === 'number' && Number.isFinite(r) && r > 0
          ? r
          : Number.MAX_SAFE_INTEGER,
      idx,
      dailyAvg,
      otherExam,
      lockedVal,
      colMin: effMin,
      colMax: cellMax,
      totalMin,
      totalMax,
    };
  });

  ranked.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));

  const tiers: Array<{
    rank: number;
    items: typeof ranked;
    minFinal: number;
    maxFinal: number;
  }> = [];
  for (const item of ranked) {
    const last = tiers[tiers.length - 1];
    if (!last || last.rank !== item.rank) {
      tiers.push({
        rank: item.rank,
        items: [item],
        minFinal: item.totalMin,
        maxFinal: item.totalMax,
      });
    } else {
      last.items.push(item);
      last.minFinal = Math.max(last.minFinal, item.totalMin);
      last.maxFinal = Math.min(last.maxFinal, item.totalMax);
    }
  }

  const K = tiers.length;
  const lo = new Array<number>(K);
  lo[K - 1] = Math.min(tiers[K - 1].minFinal, tiers[K - 1].maxFinal);
  for (let t = K - 2; t >= 0; t--) {
    const desired = lo[t + 1] + 0.1;
    lo[t] = Math.max(
      tiers[t].minFinal,
      desired <= tiers[t].maxFinal ? desired : lo[t + 1]
    );
  }

  const nextSpecial: Record<string, number | null> = { ...existingMap };
  let prevTotal = Number.POSITIVE_INFINITY;
  for (let t = 0; t < K; t++) {
    const tMin = Math.min(tiers[t].minFinal, tiers[t].maxFinal);
    const tMax = Math.max(tiers[t].minFinal, tiers[t].maxFinal);
    const strictHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal - 0.1) : tMax;
    const strictLo = Math.max(tMin, Math.min(lo[t], tMax));

    let targetFinal: number;
    if (strictLo <= strictHi) {
      const progress = K === 1 ? 0.5 : 1 - t / (K - 1);
      const basePos = strictLo + progress * (strictHi - strictLo);
      const jitter = (rng() - 0.5) * (strictHi - strictLo) * 0.6;
      targetFinal = clamp(basePos + jitter, strictLo, strictHi);
    } else {
      const relaxedHi = Number.isFinite(prevTotal) ? Math.min(tMax, prevTotal) : tMax;
      targetFinal = strictLo <= relaxedHi ? strictLo : clamp(prevTotal, tMin, tMax);
    }
    prevTotal = targetFinal;

    for (const item of tiers[t].items) {
      if (item.lockedVal !== null) continue;
      let bestVal = item.colMin;
      let bestErr = Number.POSITIVE_INFINITY;
      for (let v = item.colMin; v <= item.colMax; v += compStep) {
        const cand = evalFinalForSpecial(item.dailyAvg, item.otherExam, v);
        const err = Math.abs(cand - targetFinal);
        if (err < bestErr) {
          bestErr = err;
          bestVal = v;
        }
      }
      nextSpecial[item.id] = bestVal;
    }
  }

  return nextSpecial;
}

export function roundSpecialColumnScores(
  students: Student[],
  existingScores: Record<string, number | null> | undefined,
  lockedMap: Record<string, boolean> | undefined,
  step: 2 | 5,
  minScore: number,
  maxScore: number
): Record<string, number | null> {
  const next: Record<string, number | null> = { ...(existingScores ?? {}) };
  for (const student of students) {
    if (lockedMap?.[student.id]) continue;
    const val = next[student.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      next[student.id] = snapValueToStep(val, step, minScore, maxScore);
    }
  }
  return next;
}

export function roundRowSubjectScores(
  studentId: string,
  subject: SubjectData,
  step: 2 | 5
): {
  dailyRow: Record<string, number | null>;
  utsScore: number | null;
  uasScore: number | null;
} {
  const { minScore, maxScore } = subject.generatorSettings;
  const dailyRow = roundRowScores(
    studentId,
    subject.columns,
    subject.scores,
    subject.lockedCells,
    step,
    minScore,
    maxScore
  );
  const prevUts = subject.utsScores?.[studentId] ?? null;
  const utsScore =
    !subject.lockedUts?.[studentId] &&
    typeof prevUts === 'number' &&
    Number.isFinite(prevUts)
      ? snapValueToStep(prevUts, step, minScore, maxScore)
      : prevUts;

  const prevUas = subject.uasScores?.[studentId] ?? null;
  const uasScore =
    !subject.lockedUas?.[studentId] &&
    typeof prevUas === 'number' &&
    Number.isFinite(prevUas)
      ? snapValueToStep(prevUas, step, minScore, maxScore)
      : prevUas;

  return { dailyRow, utsScore, uasScore };
}

function countSubjectRankMatches(
  students: Student[],
  subject: SubjectData,
  targetRanks: Record<string, number | null>
): number {
  const metrics = computeSubjectMetrics(students, subject);
  let matched = 0;
  for (const s of students) {
    const target = targetRanks[s.id];
    if (typeof target === 'number' && Number.isFinite(target) && target > 0) {
      if (metrics[s.id]?.actualRank === target) matched += 1;
    }
  }
  return matched;
}

function nudgeStudentSubjectSum(
  students: Student[],
  subject: SubjectData,
  studentId: string,
  direction: -1 | 1,
  targetRanks: Record<string, number | null>,
  preserveSubjectSync: boolean
): { updated: SubjectData; displayAvgDelta: number } | null {
  const settings = subject.generatorSettings;
  const { effectiveFloorAvg, compStep, cellMin, cellMax } =
    resolveGeneratorBounds(settings);

  const prevRow = { ...(subject.scores[studentId] ?? {}) };
  const locks = subject.lockedCells[studentId] ?? {};
  type SlotRef = { kind: 'daily' | 'uts' | 'uas'; colId?: string; val: number };
  const unlockedCandidates: SlotRef[] = [];

  for (const col of subject.columns) {
    if (locks[col.id]) continue;
    const val = prevRow[col.id];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    if (direction === 1 && val + compStep <= cellMax) {
      unlockedCandidates.push({ kind: 'daily', colId: col.id, val });
    } else if (direction === -1 && val - compStep >= cellMin) {
      unlockedCandidates.push({ kind: 'daily', colId: col.id, val });
    }
  }

  const utsVal = subject.utsScores?.[studentId];
  if (
    !subject.lockedUts?.[studentId] &&
    typeof utsVal === 'number' &&
    Number.isFinite(utsVal)
  ) {
    if (
      (direction === 1 && utsVal + compStep <= cellMax) ||
      (direction === -1 && utsVal - compStep >= cellMin)
    ) {
      unlockedCandidates.push({ kind: 'uts', val: utsVal });
    }
  }

  const uasVal = subject.uasScores?.[studentId];
  if (
    !subject.lockedUas?.[studentId] &&
    typeof uasVal === 'number' &&
    Number.isFinite(uasVal)
  ) {
    if (
      (direction === 1 && uasVal + compStep <= cellMax) ||
      (direction === -1 && uasVal - compStep >= cellMin)
    ) {
      unlockedCandidates.push({ kind: 'uas', val: uasVal });
    }
  }

  if (unlockedCandidates.length === 0) return null;

  const beforeMetrics = computeSubjectMetrics(students, subject)[studentId];
  const beforeDisplayAvg = beforeMetrics?.displayAvg;
  if (beforeDisplayAvg === null || beforeDisplayAvg === undefined) return null;

  const beforeSyncCount = preserveSubjectSync
    ? countSubjectRankMatches(students, subject, targetRanks)
    : 0;

  const workingRow = { ...prevRow };
  let workingUts = utsVal ?? null;
  let workingUas = uasVal ?? null;

  const getSlotVal = (s: SlotRef): number =>
    s.kind === 'uts'
      ? workingUts ?? s.val
      : s.kind === 'uas'
      ? workingUas ?? s.val
      : workingRow[s.colId!] ?? s.val;

  const maxEdits = Math.min(unlockedCandidates.length * 3, subject.columns.length + 6);
  for (let attempt = 0; attempt < maxEdits; attempt++) {
    unlockedCandidates.sort((a, b) =>
      direction === 1
        ? getSlotVal(a) - getSlotVal(b)
        : getSlotVal(b) - getSlotVal(a)
    );
    const pick = unlockedCandidates.find((c) => {
      const cur = getSlotVal(c);
      return direction === 1 ? cur + compStep <= cellMax : cur - compStep >= cellMin;
    });
    if (!pick) break;

    const nextSlotVal = getSlotVal(pick) + direction * compStep;
    if (pick.kind === 'uts') workingUts = nextSlotVal;
    else if (pick.kind === 'uas') workingUas = nextSlotVal;
    else if (pick.colId) workingRow[pick.colId] = nextSlotVal;

    const candidateSubject: SubjectData = {
      ...subject,
      scores: {
        ...subject.scores,
        [studentId]: workingRow,
      },
      utsScores: {
        ...(subject.utsScores ?? {}),
        ...(workingUts !== null ? { [studentId]: workingUts } : {}),
      },
      uasScores: {
        ...(subject.uasScores ?? {}),
        ...(workingUas !== null ? { [studentId]: workingUas } : {}),
      },
    };
    const afterMetrics = computeSubjectMetrics(students, candidateSubject)[studentId];
    const afterDisplayAvg = afterMetrics?.displayAvg;
    if (afterDisplayAvg === null || afterDisplayAvg === undefined) continue;
    if (afterDisplayAvg < effectiveFloorAvg) {
      return null;
    }

    const delta = afterDisplayAvg - beforeDisplayAvg;
    if ((direction === 1 && delta > 0) || (direction === -1 && delta < 0)) {
      if (preserveSubjectSync) {
        const afterSyncCount = countSubjectRankMatches(
          students,
          candidateSubject,
          targetRanks
        );
        if (afterSyncCount < beforeSyncCount) {
          return null;
        }
      }
      return { updated: candidateSubject, displayAvgDelta: delta };
    }
  }

  return null;
}

/**
 * Generate grades (Daily + UTS + UAS) for ALL subjects simultaneously so the overall class ranking
 * in the Leger Keseluruhan matches `overallTargetRanks` while keeping per-subject weighted scores
 * realistic, varied across subjects, and locked cells untouched.
 */
export function generateAllSubjectsByOverallRank(
  students: Student[],
  subjects: SubjectData[],
  overallTargetRanks: Record<string, number | null>,
  overrideSettings?: Partial<GeneratorSettings>,
  rng: () => number = Math.random
): SubjectData[] {
  const generated = subjects.map((subject) => {
    const mergedSettings: GeneratorSettings = {
      ...subject.generatorSettings,
      ...(overrideSettings ?? {}),
    };
    const result = generateRankedSubjectScores(
      students,
      {
        ...subject,
        generatorSettings: mergedSettings,
      },
      overallTargetRanks,
      mergedSettings,
      rng
    );
    return {
      ...subject,
      targetRanks: { ...overallTargetRanks },
      scores: result.scores,
      utsScores: result.utsScores,
      uasScores: result.uasScores,
      generatorSettings: mergedSettings,
    };
  });

  if (students.length <= 1 || generated.length === 0) {
    return generated;
  }

  const rankedItems = students
    .map((s, idx) => {
      const r = overallTargetRanks[s.id];
      return {
        id: s.id,
        rank: typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : null,
        idx,
      };
    })
    .filter((item): item is { id: string; rank: number; idx: number } => item.rank !== null)
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));

  if (rankedItems.length <= 1) {
    return generated;
  }

  // Group into rank tiers in ascending rank order
  const tierGroups: Array<{ rank: number; studentIds: string[] }> = [];
  for (const item of rankedItems) {
    const last = tierGroups[tierGroups.length - 1];
    if (!last || last.rank !== item.rank) {
      tierGroups.push({ rank: item.rank, studentIds: [item.id] });
    } else {
      last.studentIds.push(item.id);
    }
  }

  const currentSubjects: SubjectData[] = generated.map((s) => ({ ...s }));
  const maxPasses = Math.max(16, tierGroups.length + 8);

  // Reconcile cross-subject Leger totals so ties stay equal and higher ranks strictly exceed lower ranks
  for (let pass = 0; pass < maxPasses; pass++) {
    const ledger = computeOverallLedger(students, currentSubjects);
    const byId = new Map(ledger.map((r) => [r.student.id, r]));

    const allSynced = rankedItems.every(
      (item) => byId.get(item.id)?.overallRank === item.rank
    );
    if (allSynced) break;

    let changedInPass = false;
    const preserveSubjectSync = pass < 4;

    // 1. Align tied students within the same rank tier toward the tier median totalSum
    for (const group of tierGroups) {
      if (group.studentIds.length < 2) continue;
      const sums = group.studentIds
        .map((id) => ({ id, totalSum: byId.get(id)?.totalSum ?? 0 }))
        .sort((a, b) => a.totalSum - b.totalSum);
      const targetMedian = sums[Math.floor(sums.length / 2)].totalSum;
      for (const entry of sums) {
        if (Math.abs(entry.totalSum - targetMedian) <= 1e-6) continue;
        const dir: -1 | 1 = entry.totalSum < targetMedian ? 1 : -1;
        for (let sIdx = 0; sIdx < currentSubjects.length; sIdx++) {
          const res = nudgeStudentSubjectSum(
            students,
            currentSubjects[sIdx],
            entry.id,
            dir,
            overallTargetRanks,
            preserveSubjectSync
          );
          if (res) {
            currentSubjects[sIdx] = res.updated;
            changedInPass = true;
            break;
          }
        }
      }
    }

    // 2. Enforce strictly decreasing totalSum across consecutive rank tiers
    // Alternate forward lowering and backward lifting so cascades resolve cleanly
    for (let t = 1; t < tierGroups.length; t++) {
      const latestLedger = computeOverallLedger(students, currentSubjects);
      const latestById = new Map(latestLedger.map((r) => [r.student.id, r]));
      const prevIds = tierGroups[t - 1].studentIds;
      const currIds = tierGroups[t].studentIds;
      const prevMinTotal = Math.min(
        ...prevIds.map((id) => latestById.get(id)?.totalSum ?? Number.POSITIVE_INFINITY)
      );

      for (const currId of currIds) {
        const currTotal = latestById.get(currId)?.totalSum;
        if (currTotal === undefined || currTotal < prevMinTotal - 1e-6) continue;

        let fixed = false;
        for (let sIdx = 0; sIdx < currentSubjects.length; sIdx++) {
          const subIdx = (sIdx + pass) % currentSubjects.length;
          const res = nudgeStudentSubjectSum(
            students,
            currentSubjects[subIdx],
            currId,
            -1,
            overallTargetRanks,
            preserveSubjectSync
          );
          if (res) {
            currentSubjects[subIdx] = res.updated;
            changedInPass = true;
            fixed = true;
            break;
          }
        }
        if (!fixed) {
          for (const prevId of prevIds) {
            const pTotal = latestById.get(prevId)?.totalSum ?? 0;
            if (pTotal > currTotal + 1e-6) continue;
            for (let sIdx = 0; sIdx < currentSubjects.length; sIdx++) {
              const subIdx = (sIdx + pass) % currentSubjects.length;
              const res = nudgeStudentSubjectSum(
                students,
                currentSubjects[subIdx],
                prevId,
                1,
                overallTargetRanks,
                preserveSubjectSync
              );
              if (res) {
                currentSubjects[subIdx] = res.updated;
                changedInPass = true;
                break;
              }
            }
          }
        }
      }
    }

    if (!changedInPass) {
      if (preserveSubjectSync) continue;
      break;
    }
  }

  return currentSubjects;
}

/**
 * Compute overall cross-subject ledger rows for all students.
 */
export function computeOverallLedger(
  students: Student[],
  subjects: SubjectData[]
): OverallLedgerRow[] {
  const subjectMetricsMap: Record<string, Record<string, StudentSubjectMetrics>> = {};
  for (const subject of subjects) {
    subjectMetricsMap[subject.id] = computeSubjectMetrics(students, subject);
  }

  const rows: OverallLedgerRow[] = students.map((student, idx) => {
    const subjectAverages: Record<string, number | null> = {};
    let totalSum = 0;
    let completedSubjects = 0;

    for (const subject of subjects) {
      const metric = subjectMetricsMap[subject.id]?.[student.id];
      const avg = metric?.displayAvg ?? null;
      subjectAverages[subject.id] = avg;
      if (avg !== null) {
        totalSum += avg;
        completedSubjects += 1;
      }
    }

    const overallAvg =
      completedSubjects > 0
        ? Math.round((totalSum / completedSubjects) * 100) / 100
        : null;

    return {
      student,
      absen: idx + 1,
      subjectAverages,
      totalSum: Math.round(totalSum * 100) / 100,
      completedSubjects,
      overallAvg,
      overallRank: null,
    };
  });

  // Calculate overall class ranking
  const rankable = rows
    .filter((r) => r.overallAvg !== null)
    .sort((a, b) => {
      const avgDiff = (b.overallAvg ?? 0) - (a.overallAvg ?? 0);
      if (Math.abs(avgDiff) > 1e-9) return avgDiff;
      return b.totalSum - a.totalSum;
    });

  for (let i = 0; i < rankable.length; i++) {
    if (i === 0) {
      rankable[i].overallRank = 1;
    } else {
      const prev = rankable[i - 1];
      const curr = rankable[i];
      const isTie =
        Math.abs((curr.overallAvg ?? 0) - (prev.overallAvg ?? 0)) <= 1e-9 &&
        Math.abs(curr.totalSum - prev.totalSum) <= 1e-9;
      curr.overallRank = isTie ? prev.overallRank : i + 1;
    }
  }

  return rows;
}

/**
 * Parse bulk pasted student names (newline, tab-separated Excel rows, or numbered lines).
 */
export function parseBulkStudentInput(rawText: string): Array<{ name: string; targetRank?: number }> {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const parsed: Array<{ name: string; targetRank?: number }> = [];

  for (const line of lines) {
    // Support Excel paste with tabs: "1\tAhmad Fauzi\t3" or "Ahmad Fauzi\t3" or "1. Ahmad Fauzi"
    const cols = line.split('\t').map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 2) {
      // Check if first col is just an index number
      const firstIsNum = /^\d+$/.test(cols[0]);
      if (firstIsNum && cols.length >= 3) {
        const maybeRank = Number(cols[2]);
        parsed.push({
          name: cols[1],
          targetRank: Number.isFinite(maybeRank) && maybeRank > 0 ? Math.round(maybeRank) : undefined,
        });
        continue;
      }
      if (firstIsNum) {
        parsed.push({ name: cols[1] });
        continue;
      }
      const secondIsNum = /^\d+$/.test(cols[1]);
      if (secondIsNum) {
        const rank = Number(cols[1]);
        parsed.push({
          name: cols[0],
          targetRank: rank > 0 ? rank : undefined,
        });
        continue;
      }
      parsed.push({ name: cols[0] });
      continue;
    }

    // Single line: strip leading "1. " or "1) " if pasted from numbered Word list
    const cleaned = line.replace(/^\d+[\.\)]\s+/, '').trim();
    if (cleaned.length > 0) {
      parsed.push({ name: cleaned });
    }
  }

  return parsed;
}

export type BoostTargetScope = 'uts' | 'uas' | 'all_components' | string;

export interface BoostPreviewStats {
  actualMin: number | null;
  actualMax: number | null;
  unlockedCount: number;
  lockedCount: number;
  sampleRows: Array<{
    studentId: string;
    studentName: string;
    before: number | null;
    after: number | null;
    locked: boolean;
  }>;
}

/**
 * Fair linear grade scaling ("Mengatrol Nilai Secara Adil" — Hoesnaeni formula):
 *   result = targetMin + ((raw - actualMin) / (actualMax - actualMin)) * (targetMax - targetMin)
 */
export function computeKatrolValue(
  rawScore: number,
  actualMin: number,
  actualMax: number,
  targetMin: number,
  targetMax: number,
  step: 1 | 2 | 5 = 1
): number {
  const tLow = clamp(Math.round(Math.min(targetMin, targetMax)), 0, 100);
  const tHigh = clamp(Math.round(Math.max(targetMin, targetMax)), tLow, 100);

  let rawResult: number;
  if (actualMax <= actualMin) {
    rawResult =
      rawScore >= tLow && rawScore <= tHigh ? rawScore : (tLow + tHigh) / 2;
  } else {
    rawResult =
      tLow + ((rawScore - actualMin) / (actualMax - actualMin)) * (tHigh - tLow);
  }

  const rounded = Math.round(rawResult);
  if (step === 2 || step === 5) {
    return snapValueToStep(rounded, step, tLow, tHigh);
  }
  return clamp(rounded, tLow, tHigh);
}

function collectScopeEntries(
  students: Student[],
  subject: SubjectData,
  scope: BoostTargetScope
): {
  values: number[];
  unlockedCount: number;
  lockedCount: number;
} {
  const values: number[] = [];
  let unlockedCount = 0;
  let lockedCount = 0;

  for (const s of students) {
    if (scope === 'uts') {
      const v = subject.utsScores?.[s.id];
      const locked = Boolean(subject.lockedUts?.[s.id]);
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (locked) lockedCount += 1;
        else {
          unlockedCount += 1;
          values.push(v);
        }
      }
    } else if (scope === 'uas') {
      const v = subject.uasScores?.[s.id];
      const locked = Boolean(subject.lockedUas?.[s.id]);
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (locked) lockedCount += 1;
        else {
          unlockedCount += 1;
          values.push(v);
        }
      }
    } else if (scope === 'all_components') {
      for (const col of subject.columns) {
        const v = subject.scores[s.id]?.[col.id];
        const locked = Boolean(subject.lockedCells[s.id]?.[col.id]);
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (locked) lockedCount += 1;
          else {
            unlockedCount += 1;
            values.push(v);
          }
        }
      }
      const u = subject.utsScores?.[s.id];
      if (typeof u === 'number' && Number.isFinite(u)) {
        if (subject.lockedUts?.[s.id]) lockedCount += 1;
        else {
          unlockedCount += 1;
          values.push(u);
        }
      }
      const a = subject.uasScores?.[s.id];
      if (typeof a === 'number' && Number.isFinite(a)) {
        if (subject.lockedUas?.[s.id]) lockedCount += 1;
        else {
          unlockedCount += 1;
          values.push(a);
        }
      }
    } else {
      const v = subject.scores[s.id]?.[scope];
      const locked = Boolean(subject.lockedCells[s.id]?.[scope]);
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (locked) lockedCount += 1;
        else {
          unlockedCount += 1;
          values.push(v);
        }
      }
    }
  }

  return { values, unlockedCount, lockedCount };
}

export function applyFairBoostToSubject(
  students: Student[],
  subject: SubjectData,
  scope: BoostTargetScope,
  targetMin: number,
  targetMax: number,
  step: 1 | 2 | 5 = 1
): {
  updated: SubjectData;
  actualMin: number | null;
  actualMax: number | null;
  affectedCount: number;
} {
  const { values } = collectScopeEntries(students, subject, scope);
  if (values.length === 0) {
    return {
      updated: subject,
      actualMin: null,
      actualMax: null,
      affectedCount: 0,
    };
  }

  const actualMin = Math.min(...values);
  const actualMax = Math.max(...values);
  let affectedCount = 0;

  if (scope === 'uts') {
    const nextUts: Record<string, number | null> = { ...(subject.utsScores ?? {}) };
    for (const s of students) {
      if (subject.lockedUts?.[s.id]) continue;
      const v = nextUts[s.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        nextUts[s.id] = computeKatrolValue(v, actualMin, actualMax, targetMin, targetMax, step);
        affectedCount += 1;
      }
    }
    return {
      updated: { ...subject, utsScores: nextUts },
      actualMin,
      actualMax,
      affectedCount,
    };
  }

  if (scope === 'uas') {
    const nextUas: Record<string, number | null> = { ...(subject.uasScores ?? {}) };
    for (const s of students) {
      if (subject.lockedUas?.[s.id]) continue;
      const v = nextUas[s.id];
      if (typeof v === 'number' && Number.isFinite(v)) {
        nextUas[s.id] = computeKatrolValue(v, actualMin, actualMax, targetMin, targetMax, step);
        affectedCount += 1;
      }
    }
    return {
      updated: { ...subject, uasScores: nextUas },
      actualMin,
      actualMax,
      affectedCount,
    };
  }

  if (scope === 'all_components') {
    const nextScores: Record<string, Record<string, number | null>> = {};
    const nextUts: Record<string, number | null> = { ...(subject.utsScores ?? {}) };
    const nextUas: Record<string, number | null> = { ...(subject.uasScores ?? {}) };

    for (const s of students) {
      const prevRow = subject.scores[s.id] ?? {};
      const nextRow: Record<string, number | null> = { ...prevRow };
      for (const col of subject.columns) {
        if (subject.lockedCells[s.id]?.[col.id]) continue;
        const v = prevRow[col.id];
        if (typeof v === 'number' && Number.isFinite(v)) {
          nextRow[col.id] = computeKatrolValue(
            v,
            actualMin,
            actualMax,
            targetMin,
            targetMax,
            step
          );
          affectedCount += 1;
        }
      }
      nextScores[s.id] = nextRow;

      if (!subject.lockedUts?.[s.id]) {
        const u = nextUts[s.id];
        if (typeof u === 'number' && Number.isFinite(u)) {
          nextUts[s.id] = computeKatrolValue(
            u,
            actualMin,
            actualMax,
            targetMin,
            targetMax,
            step
          );
          affectedCount += 1;
        }
      }
      if (!subject.lockedUas?.[s.id]) {
        const a = nextUas[s.id];
        if (typeof a === 'number' && Number.isFinite(a)) {
          nextUas[s.id] = computeKatrolValue(
            a,
            actualMin,
            actualMax,
            targetMin,
            targetMax,
            step
          );
          affectedCount += 1;
        }
      }
    }

    return {
      updated: {
        ...subject,
        scores: nextScores,
        utsScores: nextUts,
        uasScores: nextUas,
      },
      actualMin,
      actualMax,
      affectedCount,
    };
  }

  // Single daily column
  const nextScores: Record<string, Record<string, number | null>> = { ...subject.scores };
  for (const s of students) {
    if (subject.lockedCells[s.id]?.[scope]) continue;
    const v = subject.scores[s.id]?.[scope];
    if (typeof v === 'number' && Number.isFinite(v)) {
      nextScores[s.id] = {
        ...(subject.scores[s.id] ?? {}),
        [scope]: computeKatrolValue(v, actualMin, actualMax, targetMin, targetMax, step),
      };
      affectedCount += 1;
    }
  }
  return {
    updated: { ...subject, scores: nextScores },
    actualMin,
    actualMax,
    affectedCount,
  };
}

export function inspectSubjectBoostScope(
  students: Student[],
  subject: SubjectData,
  scope: BoostTargetScope,
  targetMin: number,
  targetMax: number,
  step: 1 | 2 | 5 = 1
): BoostPreviewStats {
  const { values, unlockedCount, lockedCount } = collectScopeEntries(
    students,
    subject,
    scope
  );
  if (values.length === 0) {
    return {
      actualMin: null,
      actualMax: null,
      unlockedCount,
      lockedCount,
      sampleRows: [],
    };
  }

  const boosted = applyFairBoostToSubject(
    students,
    subject,
    scope,
    targetMin,
    targetMax,
    step
  );
  const beforeMetrics =
    scope === 'all_components' ? computeSubjectMetrics(students, subject) : null;
  const afterMetrics =
    scope === 'all_components' ? computeSubjectMetrics(students, boosted.updated) : null;

  const sampleRows = students.slice(0, 6).map((s) => {
    if (scope === 'uts') {
      return {
        studentId: s.id,
        studentName: s.name,
        before: subject.utsScores?.[s.id] ?? null,
        after: boosted.updated.utsScores?.[s.id] ?? null,
        locked: Boolean(subject.lockedUts?.[s.id]),
      };
    }
    if (scope === 'uas') {
      return {
        studentId: s.id,
        studentName: s.name,
        before: subject.uasScores?.[s.id] ?? null,
        after: boosted.updated.uasScores?.[s.id] ?? null,
        locked: Boolean(subject.lockedUas?.[s.id]),
      };
    }
    if (scope === 'all_components') {
      return {
        studentId: s.id,
        studentName: s.name,
        before: beforeMetrics?.[s.id]?.displayAvg ?? null,
        after: afterMetrics?.[s.id]?.displayAvg ?? null,
        locked: false,
      };
    }
    return {
      studentId: s.id,
      studentName: s.name,
      before: subject.scores[s.id]?.[scope] ?? null,
      after: boosted.updated.scores[s.id]?.[scope] ?? null,
      locked: Boolean(subject.lockedCells[s.id]?.[scope]),
    };
  });

  return {
    actualMin: boosted.actualMin,
    actualMax: boosted.actualMax,
    unlockedCount,
    lockedCount,
    sampleRows,
  };
}
