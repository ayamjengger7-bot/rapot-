import React, { useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Dices,
  Layers,
  ListOrdered,
  Play,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { GeneratorSettings, RoundingMode, ScoreWeights } from '../types/gradebook';
import { getEffectiveWeights } from '../utils/gradeGenerator';
import { NumericRangeInput } from './NumericRangeInput';

interface GeneratorControlPanelProps {
  subjectName: string;
  settings: GeneratorSettings;
  onUpdateSettings: (partial: Partial<GeneratorSettings>) => void;
  onApplyWeightsToAllSubjects: (weights: ScoreWeights) => void;
  onGenerateGrades: () => void;
  onGenerateAllSubjects: () => void;
  onAddStudent: () => void;
  onOpenBulkPaste: () => void;
  onAutoFillRanks: () => void;
  onShuffleRanks: () => void;
  onSortByTargetRank: () => void;
  studentCount: number;
}

function normalizeWeightsTo100(w: ScoreWeights): ScoreWeights {
  const sum = w.daily + w.uts + w.uas;
  if (sum <= 0) return { daily: 50, uts: 30, uas: 20 };
  const daily = Math.round((w.daily / sum) * 100);
  const uts = Math.round((w.uts / sum) * 100);
  const uas = Math.max(0, 100 - daily - uts);
  return { daily, uts, uas };
}

export const GeneratorControlPanel: React.FC<GeneratorControlPanelProps> = ({
  subjectName,
  settings,
  onUpdateSettings,
  onApplyWeightsToAllSubjects,
  onGenerateGrades,
  onGenerateAllSubjects,
  onAddStudent,
  onOpenBulkPaste,
  onAutoFillRanks,
  onShuffleRanks,
  onSortByTargetRank,
  studentCount,
}) => {
  const [mobileParamsOpen, setMobileParamsOpen] = useState(false);
  const weights = getEffectiveWeights(settings.weights);
  const weightSum = weights.daily + weights.uts + weights.uas;

  const updateWeight = (field: keyof ScoreWeights, val: number) => {
    onUpdateSettings({
      weights: {
        ...weights,
        [field]: val,
      },
    });
  };

  return (
    <section
      aria-label="Pengaturan Generator Nilai"
      className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3"
    >
      {/* Mobile quick bar: lets users generate immediately & expand parameter inputs only when needed */}
      <div className="flex sm:hidden flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileParamsOpen((prev) => !prev)}
          aria-expanded={mobileParamsOpen}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
          <span>
            {settings.minScore}–{settings.maxScore} · {weights.daily}/{weights.uts}/{weights.uas}%
          </span>
          {mobileParamsOpen ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={studentCount === 0}
            onClick={onGenerateGrades}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Mapel Ini</span>
          </button>
          <button
            type="button"
            disabled={studentCount === 0}
            onClick={onGenerateAllSubjects}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Semua Mapel</span>
          </button>
        </div>
      </div>

      {/* Generator parameters + desktop primary CTAs */}
      <div
        className={`${
          mobileParamsOpen ? 'flex' : 'hidden sm:flex'
        } flex-col gap-3`}
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 flex-1">
            <div>
              <label
                htmlFor="gen-min"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Nilai Minimum
              </label>
              <NumericRangeInput
                id="gen-min"
                value={settings.minScore}
                min={0}
                max={100}
                onCommit={(v) => onUpdateSettings({ minScore: v })}
                onBlurReconcile={(v) => {
                  if (settings.maxScore < v) {
                    onUpdateSettings({ minScore: v, maxScore: v });
                  }
                }}
                className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="gen-max"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Nilai Maksimum
              </label>
              <NumericRangeInput
                id="gen-max"
                value={settings.maxScore}
                min={0}
                max={100}
                onCommit={(v) => onUpdateSettings({ maxScore: v })}
                onBlurReconcile={(v) => {
                  if (v < settings.minScore) {
                    onUpdateSettings({ minScore: v, maxScore: v });
                  }
                }}
                className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="gen-var"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Variasi Acak (±)
              </label>
              <NumericRangeInput
                id="gen-var"
                value={settings.variance}
                min={0}
                max={30}
                onCommit={(v) => onUpdateSettings({ variance: v })}
                className="w-full px-3 py-1.5 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="gen-round"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Pembulatan Rapor
              </label>
              <select
                id="gen-round"
                value={settings.roundingMode}
                onChange={(e) =>
                  onUpdateSettings({ roundingMode: e.target.value as RoundingMode })
                }
                className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 cursor-pointer"
              >
                <option value="integer">Bulat (88)</option>
                <option value="decimal1">1 Desimal (88.4)</option>
                <option value="even">Genap (88)</option>
                <option value="multiple5">Kelipatan 5 (85)</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label
                htmlFor="gen-step"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Kelipatan Sel
              </label>
              <select
                id="gen-step"
                value={
                  settings.componentStep ??
                  (settings.snapComponents
                    ? settings.roundingMode === 'multiple5'
                      ? 5
                      : settings.roundingMode === 'even'
                      ? 2
                      : 1
                    : 1)
                }
                onChange={(e) =>
                  onUpdateSettings({
                    componentStep: Number(e.target.value) as 1 | 2 | 5,
                    snapComponents: Number(e.target.value) > 1,
                  })
                }
                className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 cursor-pointer"
              >
                <option value={1}>Bebas (80, 81, 82)</option>
                <option value={2}>Genap (80, 82, 84)</option>
                <option value={5}>Kelipatan 5 (80, 85)</option>
              </select>
            </div>
          </div>

          {/* Desktop Generate CTAs */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={studentCount === 0}
              onClick={onGenerateGrades}
              title={`Generate ulang hanya untuk mata pelajaran ${subjectName}`}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Generate Mapel Ini</span>
            </button>

            <button
              type="button"
              disabled={studentCount === 0}
              onClick={onGenerateAllSubjects}
              title="Generate nilai untuk semua mata pelajaran sekaligus sesuai 1 ranking kelas"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
              <span>Generate Semua Mapel</span>
            </button>
          </div>
        </div>

        {/* Percentage Weights Bar (Harian %, UTS %, UAS % -> Nilai Akhir Max 100) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Bobot Nilai Akhir (Maks. 100):
            </span>

            <label
              htmlFor="weight-daily"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>Harian</span>
              <NumericRangeInput
                id="weight-daily"
                value={weights.daily}
                min={0}
                max={100}
                onCommit={(v) => updateWeight('daily', v)}
                className="w-14 px-2 py-1 text-right text-xs font-mono-num font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <span>%</span>
            </label>

            <label
              htmlFor="weight-uts"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>UTS</span>
              <NumericRangeInput
                id="weight-uts"
                value={weights.uts}
                min={0}
                max={100}
                onCommit={(v) => updateWeight('uts', v)}
                className="w-14 px-2 py-1 text-right text-xs font-mono-num font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-teal-600"
              />
              <span>%</span>
            </label>

            <label
              htmlFor="weight-uas"
              className="inline-flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span>UAS</span>
              <NumericRangeInput
                id="weight-uas"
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
                onClick={() =>
                  onUpdateSettings({ weights: normalizeWeightsTo100(weights) })
                }
                className="px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap cursor-pointer"
              >
                Pas 100%
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              onApplyWeightsToAllSubjects(
                weightSum === 100 ? weights : normalizeWeightsTo100(weights)
              )
            }
            className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Samakan Bobot ke Semua Mapel
          </button>
        </div>
      </div>

      {/* Unified Ranking & Student Quick Actions Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
        <div className="text-xs text-slate-600 truncate">
          <span className="font-semibold text-slate-800">{subjectName}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>1 Ranking untuk semua mapel</span>
          <span className="hidden sm:inline">
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Minimal {settings.minScore}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap table-scroll pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={onAddStudent}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tambah Siswa</span>
          </button>

          <button
            type="button"
            onClick={onOpenBulkPaste}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Paste Siswa</span>
          </button>

          <button
            type="button"
            disabled={studentCount === 0}
            onClick={onAutoFillRanks}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ranking 1–{studentCount}</span>
          </button>

          <button
            type="button"
            disabled={studentCount === 0}
            onClick={onShuffleRanks}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Acak Ranking</span>
          </button>

          <button
            type="button"
            disabled={studentCount === 0}
            onClick={onSortByTargetRank}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Urutkan Tabel</span>
          </button>
        </div>
      </div>
    </section>
  );
};
