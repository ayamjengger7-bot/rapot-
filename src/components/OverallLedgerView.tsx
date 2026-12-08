import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Dices,
  FileSpreadsheet,
  Layers,
  ListOrdered,
  Printer,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  RoundingMode,
  ScoreWeights,
  Student,
  SubjectData,
} from '../types/gradebook';
import { computeOverallLedger, getEffectiveWeights } from '../utils/gradeGenerator';
import { NumericRangeInput } from './NumericRangeInput';

interface OverallLedgerViewProps {
  students: Student[];
  subjects: SubjectData[];
  overallTargetRanks: Record<string, number | null>;
  onUpdateOverallTargetRank: (studentId: string, rank: number | null) => void;
  onAutoFillOverallRanks: () => void;
  onShuffleOverallRanks: () => void;
  onGenerateAllByOverallRank: (params: {
    minScore: number;
    maxScore: number;
    variance: number;
    roundingMode: RoundingMode;
    componentStep?: 1 | 2 | 5;
    snapComponents?: boolean;
    weights?: ScoreWeights;
  }) => void;
  onUpdateAllGeneratorSettings: (params: {
    minScore?: number;
    maxScore?: number;
    variance?: number;
    roundingMode?: RoundingMode;
    componentStep?: 1 | 2 | 5;
    snapComponents?: boolean;
    weights?: ScoreWeights;
  }) => void;
  onExportLegerExcel: () => void;
  onPrint: () => void;
  onSelectSubjectTab: (subjectId: string) => void;
}

function normalizeWeightsTo100(w: ScoreWeights): ScoreWeights {
  const sum = w.daily + w.uts + w.uas;
  if (sum <= 0) return { daily: 50, uts: 30, uas: 20 };
  const daily = Math.round((w.daily / sum) * 100);
  const uts = Math.round((w.uts / sum) * 100);
  const uas = Math.max(0, 100 - daily - uts);
  return { daily, uts, uas };
}

function moveLedgerRankFocus(currentRow: number, delta: -1 | 1, maxRow: number) {
  const nextRow = currentRow + delta;
  if (nextRow < 0 || nextRow >= maxRow) return;
  const target = document.querySelector<HTMLInputElement>(
    `input[data-leger-rank-row="${nextRow}"]`
  );
  if (target) {
    target.focus();
    target.select();
  }
}

export const OverallLedgerView: React.FC<OverallLedgerViewProps> = ({
  students,
  subjects,
  overallTargetRanks,
  onUpdateOverallTargetRank,
  onAutoFillOverallRanks,
  onShuffleOverallRanks,
  onGenerateAllByOverallRank,
  onUpdateAllGeneratorSettings,
  onExportLegerExcel,
  onPrint,
  onSelectSubjectTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'absen' | 'rank' | 'target'>('absen');
  const [mobileParamsOpen, setMobileParamsOpen] = useState(false);

  const baseSettings = subjects[0]?.generatorSettings;
  const [minScore, setMinScore] = useState(baseSettings?.minScore ?? 76);
  const [maxScore, setMaxScore] = useState(baseSettings?.maxScore ?? 95);
  const [variance, setVariance] = useState(baseSettings?.variance ?? 5);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>(
    baseSettings?.roundingMode ?? 'integer'
  );
  const [componentStep, setComponentStep] = useState<1 | 2 | 5>(
    baseSettings?.componentStep ?? 1
  );
  const [weights, setWeights] = useState<ScoreWeights>(() =>
    getEffectiveWeights(baseSettings?.weights)
  );

  useEffect(() => {
    if (!baseSettings) return;
    setMinScore(baseSettings.minScore);
    setMaxScore(baseSettings.maxScore);
    setVariance(baseSettings.variance);
    setRoundingMode(baseSettings.roundingMode);
    setComponentStep(baseSettings.componentStep ?? 1);
    setWeights(getEffectiveWeights(baseSettings.weights));
  }, [
    baseSettings?.minScore,
    baseSettings?.maxScore,
    baseSettings?.variance,
    baseSettings?.roundingMode,
    baseSettings?.componentStep,
    baseSettings?.weights?.daily,
    baseSettings?.weights?.uts,
    baseSettings?.weights?.uas,
  ]);

  const ledgerRows = useMemo(
    () => computeOverallLedger(students, subjects),
    [students, subjects]
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? ledgerRows.filter((row) => row.student.name.toLowerCase().includes(q))
      : [...ledgerRows];

    if (sortBy === 'rank') {
      list.sort((a, b) => {
        const ra = a.overallRank ?? Number.MAX_SAFE_INTEGER;
        const rb = b.overallRank ?? Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return a.absen - b.absen;
      });
    } else if (sortBy === 'target') {
      list.sort((a, b) => {
        const ra = overallTargetRanks[a.student.id] ?? Number.MAX_SAFE_INTEGER;
        const rb = overallTargetRanks[b.student.id] ?? Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return a.absen - b.absen;
      });
    }
    return list;
  }, [ledgerRows, searchQuery, sortBy, overallTargetRanks]);

  const classSummary = useMemo(() => {
    const avgs = ledgerRows
      .map((r) => r.overallAvg)
      .filter((v): v is number => v !== null);
    const syncedCount = ledgerRows.filter((r) => {
      const target = overallTargetRanks[r.student.id];
      return typeof target === 'number' && r.overallRank === target;
    }).length;
    if (avgs.length === 0) {
      return { avg: null, syncedCount: 0 };
    }
    const total = avgs.reduce((a, b) => a + b, 0);
    return {
      avg: Math.round((total / avgs.length) * 100) / 100,
      syncedCount,
    };
  }, [ledgerRows, overallTargetRanks]);

  const weightSum = weights.daily + weights.uts + weights.uas;

  const updateWeight = (field: keyof ScoreWeights, val: number) => {
    const next = { ...weights, [field]: val };
    setWeights(next);
    onUpdateAllGeneratorSettings({ weights: next });
  };

  const triggerGenerateAll = () =>
    onGenerateAllByOverallRank({
      minScore,
      maxScore,
      variance,
      roundingMode,
      componentStep,
      snapComponents: componentStep > 1,
      weights,
    });

  return (
    <div className="flex flex-col gap-4">
      {/* Unified Overall Generator Control Panel */}
      <section
        aria-label="Generator Ranking Leger Keseluruhan"
        className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3"
      >
        <div className="flex sm:hidden items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileParamsOpen((prev) => !prev)}
            aria-expanded={mobileParamsOpen}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
            <span>
              {minScore}–{maxScore} · {weights.daily}/{weights.uts}/{weights.uas}%
            </span>
            {mobileParamsOpen ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={students.length === 0}
            onClick={triggerGenerateAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Generate Semua Mapel</span>
          </button>
        </div>

        <div
          className={`${
            mobileParamsOpen ? 'flex' : 'hidden sm:flex'
          } flex-col gap-3`}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 flex-1">
              <div>
                <label
                  htmlFor="leger-min"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Nilai Minimum
                </label>
                <NumericRangeInput
                  id="leger-min"
                  value={minScore}
                  min={0}
                  max={100}
                  onCommit={(v) => {
                    setMinScore(v);
                    onUpdateAllGeneratorSettings({ minScore: v });
                  }}
                  onBlurReconcile={(v) => {
                    if (maxScore < v) {
                      setMaxScore(v);
                      onUpdateAllGeneratorSettings({ minScore: v, maxScore: v });
                    }
                  }}
                  className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="leger-max"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Nilai Maksimum
                </label>
                <NumericRangeInput
                  id="leger-max"
                  value={maxScore}
                  min={0}
                  max={100}
                  onCommit={(v) => {
                    setMaxScore(v);
                    onUpdateAllGeneratorSettings({ maxScore: v });
                  }}
                  onBlurReconcile={(v) => {
                    if (v < minScore) {
                      setMinScore(v);
                      onUpdateAllGeneratorSettings({ minScore: v, maxScore: v });
                    }
                  }}
                  className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="leger-var"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Variasi Acak (±)
                </label>
                <NumericRangeInput
                  id="leger-var"
                  value={variance}
                  min={0}
                  max={30}
                  onCommit={(v) => {
                    setVariance(v);
                    onUpdateAllGeneratorSettings({ variance: v });
                  }}
                  className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="leger-round"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Pembulatan Rapor
                </label>
                <select
                  id="leger-round"
                  value={roundingMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as RoundingMode;
                    setRoundingMode(nextMode);
                    onUpdateAllGeneratorSettings({ roundingMode: nextMode });
                  }}
                  className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 cursor-pointer"
                >
                  <option value="integer">Bulat (88)</option>
                  <option value="decimal1">1 Desimal (88.4)</option>
                  <option value="even">Genap (88)</option>
                  <option value="multiple5">Kelipatan 5 (85)</option>
                </select>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label
                  htmlFor="leger-step"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Kelipatan Sel
                </label>
                <select
                  id="leger-step"
                  value={componentStep}
                  onChange={(e) => {
                    const nextStep = Number(e.target.value) as 1 | 2 | 5;
                    setComponentStep(nextStep);
                    onUpdateAllGeneratorSettings({
                      componentStep: nextStep,
                      snapComponents: nextStep > 1,
                    });
                  }}
                  className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 cursor-pointer"
                >
                  <option value={1}>Bebas (80, 81, 82)</option>
                  <option value={2}>Genap (80, 82, 84)</option>
                  <option value={5}>Kelipatan 5 (80, 85)</option>
                </select>
              </div>
            </div>

            <div className="hidden sm:block shrink-0">
              <button
                type="button"
                disabled={students.length === 0}
                onClick={triggerGenerateAll}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>Generate Semua Mapel</span>
              </button>
            </div>
          </div>

          {/* Percentage Weights Bar across all subjects */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-2.5 border-t border-slate-100">
            <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Bobot Semua Mapel (Maks. 100):
            </span>
            <label
              htmlFor="leger-weight-daily"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>Harian</span>
              <NumericRangeInput
                id="leger-weight-daily"
                value={weights.daily}
                min={0}
                max={100}
                onCommit={(v) => updateWeight('daily', v)}
                className="w-14 px-2 py-1 text-right text-xs font-mono-num font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <span>%</span>
            </label>
            <label
              htmlFor="leger-weight-uts"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>UTS</span>
              <NumericRangeInput
                id="leger-weight-uts"
                value={weights.uts}
                min={0}
                max={100}
                onCommit={(v) => updateWeight('uts', v)}
                className="w-14 px-2 py-1 text-right text-xs font-mono-num font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <span>%</span>
            </label>
            <label
              htmlFor="leger-weight-uas"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>UAS</span>
              <NumericRangeInput
                id="leger-weight-uas"
                value={weights.uas}
                min={0}
                max={100}
                onCommit={(v) => updateWeight('uas', v)}
                className="w-14 px-2 py-1 text-right text-xs font-mono-num font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <span>%</span>
            </label>
            <span
              className={`text-xs font-mono-num font-medium whitespace-nowrap ${
                weightSum === 100 ? 'text-teal-700' : 'text-amber-700'
              }`}
            >
              Total: {weightSum}%{weightSum !== 100 ? ' (disesuaikan ke 100%)' : ''}
            </span>
            {weightSum !== 100 && (
              <button
                type="button"
                onClick={() => {
                  const balanced = normalizeWeightsTo100(weights);
                  setWeights(balanced);
                  onUpdateAllGeneratorSettings({ weights: balanced });
                }}
                className="px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap cursor-pointer"
              >
                Pas 100%
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">1 Ranking Semua Mapel</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Perubahan kolom Ranking di sini otomatis berlaku di semua mata pelajaran.</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={students.length === 0}
              onClick={onAutoFillOverallRanks}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ranking 1–{students.length}</span>
            </button>
            <button
              type="button"
              disabled={students.length === 0}
              onClick={onShuffleOverallRanks}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Acak Ranking</span>
            </button>
          </div>
        </div>
      </section>

      {/* Ledger Table */}
      <section
        aria-label="Rekap Leger Keseluruhan"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden print-table-wrap"
      >
        <div className="no-print p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Rekap Leger Nilai Keseluruhan
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
              <span>
                Mapel: <strong className="font-mono-num text-slate-900">{subjects.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Siswa: <strong className="font-mono-num text-slate-900">{students.length}</strong>
              </span>
              {classSummary.avg !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Rata-Rata:{' '}
                    <strong className="font-mono-num text-slate-900">{classSummary.avg}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sinkron:{' '}
                    <strong className="font-mono-num text-teal-700">
                      {classSummary.syncedCount}/{students.length}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari nama siswa di leger"
                placeholder="Cari siswa..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 w-36 sm:w-40"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setSortBy((prev) =>
                  prev === 'absen' ? 'rank' : prev === 'rank' ? 'target' : 'absen'
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {sortBy === 'absen'
                  ? 'Urut: Absen'
                  : sortBy === 'rank'
                  ? 'Urut: Aktual'
                  : 'Urut: Ranking'}
              </span>
            </button>

            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              onClick={onExportLegerExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Leger (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto table-scroll">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-2.5 px-2.5 text-center w-12 sticky left-0 z-20 bg-slate-100 border-r border-slate-200">
                  No.
                </th>
                <th className="py-2.5 px-3 min-w-[180px] sticky left-12 z-20 bg-slate-100 border-r border-slate-200">
                  Nama Siswa
                </th>
                <th
                  title="1 Ranking berlaku untuk semua mata pelajaran"
                  className="no-print py-2.5 px-2.5 text-center w-24 border-r border-slate-200 whitespace-nowrap"
                >
                  Ranking
                </th>
                {subjects.map((sub) => (
                  <th
                    key={sub.id}
                    className="py-2.5 px-3 text-right min-w-[110px] border-r border-slate-200 whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSubjectTab(sub.id)}
                      title={`Buka tab nilai ${sub.name}`}
                      className="hover:text-teal-700 underline-offset-2 hover:underline cursor-pointer"
                    >
                      {sub.name}
                    </button>
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right min-w-[100px] bg-slate-100 border-r border-slate-200 whitespace-nowrap">
                  Total SUM
                </th>
                <th className="py-2.5 px-3 text-right min-w-[110px] bg-slate-100 border-r border-slate-200 whitespace-nowrap">
                  Rata-Rata
                </th>
                <th className="py-2.5 px-3 text-center min-w-[115px] bg-slate-100 whitespace-nowrap">
                  Rank Aktual
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={subjects.length + 6}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    Tidak ada siswa yang sesuai dengan pencarian.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((row, rowIdx) => {
                  const targetRank = overallTargetRanks[row.student.id];
                  const isSynced =
                    typeof targetRank === 'number' &&
                    row.overallRank !== null &&
                    row.overallRank === targetRank;

                  return (
                    <tr key={row.student.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-1.5 px-2.5 text-center font-mono-num text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200">
                        {row.absen}
                      </td>
                      <td className="py-1.5 px-3 font-medium text-slate-900 sticky left-12 z-10 bg-white border-r border-slate-200 whitespace-nowrap">
                        {row.student.name}
                      </td>
                      <td className="no-print py-1 px-2 text-center border-r border-slate-200">
                        <input
                          type="number"
                          min={1}
                          aria-label={`Target ranking keseluruhan ${row.student.name}`}
                          data-leger-rank-row={rowIdx}
                          value={targetRank ?? ''}
                          onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              moveLedgerRankFocus(rowIdx, 1, filteredAndSorted.length);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              moveLedgerRankFocus(rowIdx, -1, filteredAndSorted.length);
                            }
                          }}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            if (raw === '') {
                              onUpdateOverallTargetRank(row.student.id, null);
                              return;
                            }
                            const num = Math.max(1, Math.round(Number(raw)));
                            if (!Number.isNaN(num)) {
                              onUpdateOverallTargetRank(row.student.id, num);
                            }
                          }}
                          className="w-14 px-1.5 py-1 text-center text-sm font-mono-num font-semibold text-teal-800 bg-teal-50/50 border border-teal-200/80 rounded focus:bg-white focus:border-teal-600 focus:outline-none"
                        />
                      </td>
                      {subjects.map((sub) => {
                        const avg = row.subjectAverages[sub.id];
                        return (
                          <td
                            key={sub.id}
                            className="py-1.5 px-3 text-right font-mono-num text-slate-800 border-r border-slate-200"
                          >
                            {avg !== null ? avg : <span className="text-slate-300">—</span>}
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-3 text-right font-mono-num font-medium text-slate-800 bg-slate-50/50 border-r border-slate-200">
                        {row.completedSubjects > 0 ? row.totalSum : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono-num font-bold text-slate-900 bg-slate-50/50 border-r border-slate-200">
                        {row.overallAvg !== null ? row.overallAvg.toFixed(2) : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-center font-mono-num font-semibold bg-slate-50/50">
                        {row.overallRank !== null ? (
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <span
                              className={
                                row.overallRank <= 3 ? 'text-teal-800 font-bold' : 'text-slate-900'
                              }
                            >
                              {row.overallRank}
                            </span>
                            {isSynced && (
                              <Check
                                className="w-3.5 h-3.5 text-teal-700 shrink-0"
                                aria-label="Sesuai target ranking keseluruhan"
                              />
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
