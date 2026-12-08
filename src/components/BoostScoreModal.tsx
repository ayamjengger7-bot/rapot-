import React, { useEffect, useMemo, useState } from 'react';
import { Lock, TrendingUp, X } from 'lucide-react';
import { Student, SubjectData } from '../types/gradebook';
import {
  BoostTargetScope,
  inspectSubjectBoostScope,
} from '../utils/gradeGenerator';
import { NumericRangeInput } from './NumericRangeInput';

interface BoostScoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  subject: SubjectData;
  students: Student[];
  initialScope?: BoostTargetScope;
  onApplyBoost: (params: {
    scope: BoostTargetScope;
    targetMin: number;
    targetMax: number;
    step: 1 | 2 | 5;
  }) => void;
}

export const BoostScoreModal: React.FC<BoostScoreModalProps> = ({
  isOpen,
  onClose,
  subject,
  students,
  initialScope = 'all_components',
  onApplyBoost,
}) => {
  const [scope, setScope] = useState<BoostTargetScope>(initialScope);
  const [targetMin, setTargetMin] = useState<number>(
    subject.generatorSettings.minScore ?? 75
  );
  const [targetMax, setTargetMax] = useState<number>(
    subject.generatorSettings.maxScore ?? 95
  );
  const [step, setStep] = useState<1 | 2 | 5>(
    subject.generatorSettings.componentStep ?? 1
  );

  useEffect(() => {
    if (!isOpen) return;
    setScope(initialScope || 'all_components');
    setTargetMin(subject.generatorSettings.minScore ?? 75);
    setTargetMax(subject.generatorSettings.maxScore ?? 95);
    setStep(subject.generatorSettings.componentStep ?? 1);
  }, [
    isOpen,
    initialScope,
    subject.generatorSettings.minScore,
    subject.generatorSettings.maxScore,
    subject.generatorSettings.componentStep,
  ]);

  const preview = useMemo(
    () =>
      inspectSubjectBoostScope(
        students,
        subject,
        scope,
        targetMin,
        targetMax,
        step
      ),
    [students, subject, scope, targetMin, targetMax, step]
  );

  if (!isOpen) return null;

  const tLow = Math.min(targetMin, targetMax);
  const tHigh = Math.max(targetMin, targetMax);
  const hasValues =
    preview.actualMin !== null &&
    preview.actualMax !== null &&
    preview.unlockedCount > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="boost-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="boost-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Dongkrak Nilai Adil ({subject.name})
              </h2>
              <p className="text-xs text-slate-500">
                Skala proporsional adil dari rentang nilai aktual ke rentang target
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog dongkrak nilai"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="boost-scope"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Target Nilai yang Didongkrak
              </label>
              <select
                id="boost-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 cursor-pointer"
              >
                <option value="all_components">
                  Semua Komponen (Nilai Harian, UTS & UAS)
                </option>
                <option value="uts">Kolom UTS Saja</option>
                <option value="uas">Kolom UAS Saja</option>
                {subject.columns.map((col) => (
                  <option key={col.id} value={col.id}>
                    Kolom {col.label} Saja
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="boost-target-min"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nilai Terkecil Diinginkan (KKM)
              </label>
              <NumericRangeInput
                id="boost-target-min"
                value={targetMin}
                min={0}
                max={100}
                onCommit={(v) => setTargetMin(v)}
                onBlurReconcile={(v) => {
                  if (targetMax < v) setTargetMax(v);
                }}
                className="w-full px-3 py-2 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="boost-target-max"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nilai Terbesar Diinginkan
              </label>
              <NumericRangeInput
                id="boost-target-max"
                value={targetMax}
                min={0}
                max={100}
                onCommit={(v) => setTargetMax(v)}
                onBlurReconcile={(v) => {
                  if (v < targetMin) setTargetMin(v);
                }}
                className="w-full px-3 py-2 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="boost-step"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kelipatan Hasil
              </label>
              <select
                id="boost-step"
                value={step}
                onChange={(e) => setStep(Number(e.target.value) as 1 | 2 | 5)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 cursor-pointer"
              >
                <option value={1}>Bulat (75, 76, 77)</option>
                <option value={2}>Genap (76, 78, 80)</option>
                <option value={5}>Kelipatan 5 (75, 80, 85)</option>
              </select>
            </div>
          </div>

          {hasValues ? (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600 flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span>
                    Aktual:{' '}
                    <strong className="font-mono-num text-slate-900">
                      {preview.actualMin}–{preview.actualMax}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Target:{' '}
                    <strong className="font-mono-num text-teal-800">
                      {tLow}–{tHigh}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sel akan diubah:{' '}
                    <strong className="font-mono-num text-slate-900">
                      {preview.unlockedCount}
                    </strong>
                  </span>
                  {preview.lockedCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700">
                        Terkunci (tetap): {preview.lockedCount}
                      </span>
                    </>
                  )}
                </div>
                <div className="font-mono-num text-[11px] text-slate-500">
                  Rumus: {tLow} + ((Nilai − {preview.actualMin}) / ({preview.actualMax} −{' '}
                  {preview.actualMin})) × ({tHigh} − {tLow})
                </div>
              </div>

              {preview.sampleRows.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3 text-left font-medium">
                          Pratinjau ({scope === 'all_components' ? 'Nilai Akhir' : 'Nilai Kolom'})
                        </th>
                        <th className="py-2 px-3 text-right font-medium w-24">
                          Sebelum
                        </th>
                        <th className="py-2 px-3 text-right font-medium w-24">
                          Sesudah
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.sampleRows.map((row) => (
                        <tr key={row.studentId}>
                          <td className="py-1.5 px-3 text-slate-800 font-medium truncate max-w-[220px]">
                            {row.studentName}
                            {row.locked && (
                              <Lock
                                className="inline-block w-3 h-3 ml-1.5 text-amber-600"
                                aria-label="Terkunci"
                              />
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono-num text-slate-500">
                            {row.before ?? '—'}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono-num font-semibold text-teal-800">
                            {row.after ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-3 text-xs text-amber-800">
              Belum ada nilai terbuka pada target yang dipilih. Isi atau buka kunci nilai terlebih dahulu sebelum mendongkrak.
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!hasValues}
            onClick={() => {
              onApplyBoost({
                scope,
                targetMin: tLow,
                targetMax: tHigh,
                step,
              });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg cursor-pointer"
          >
            <TrendingUp className="w-4 h-4" aria-hidden="true" />
            <span>Terapkan Dongkrak</span>
          </button>
        </div>
      </div>
    </div>
  );
};
