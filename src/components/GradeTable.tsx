import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Dices,
  Download,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  Unlock,
  UserPlus,
} from 'lucide-react';
import { Student, SubjectData } from '../types/gradebook';
import {
  BoostTargetScope,
  computeSubjectMetrics,
  getEffectiveWeights,
} from '../utils/gradeGenerator';
import {
  isColumnFullyLocked,
  isColumnPartiallyLocked,
  isRowFullyLocked,
  isRowPartiallyLocked,
  isSpecialColumnFullyLocked,
  isSpecialColumnPartiallyLocked,
  isTableFullyLocked,
} from '../utils/gradebookOps';

interface GradeTableProps {
  subject: SubjectData;
  students: Student[];
  unifiedRanks: Record<string, number | null>;
  onAddColumn: () => void;
  onRenameColumn: (colId: string, newLabel: string) => void;
  onDeleteColumn: (colId: string) => void;
  onUpdateStudentName: (studentId: string, name: string) => void;
  onDeleteStudent: (studentId: string) => void;
  onUpdateTargetRank: (studentId: string, rank: number | null) => void;
  onUpdateScore: (studentId: string, colId: string, score: number | null) => void;
  onUpdateSpecialScore: (
    kind: 'uts' | 'uas',
    studentId: string,
    score: number | null
  ) => void;
  onToggleLockCell: (studentId: string, colId: string) => void;
  onToggleLockSpecialCell: (kind: 'uts' | 'uas', studentId: string) => void;
  onToggleLockRow: (studentId: string) => void;
  onToggleLockColumn: (colId: string) => void;
  onToggleLockSpecialColumn: (kind: 'uts' | 'uas') => void;
  onToggleLockAll: () => void;
  onGenerateRow: (studentId: string, stepOverride?: 1 | 2 | 5) => void;
  onGenerateColumn: (colId: string, stepOverride?: 1 | 2 | 5) => void;
  onGenerateSpecialColumn: (kind: 'uts' | 'uas', stepOverride?: 1 | 2 | 5) => void;
  onRoundRow: (studentId: string, step: 2 | 5) => void;
  onRoundColumn: (colId: string, step: 2 | 5) => void;
  onRoundSpecialColumn: (kind: 'uts' | 'uas', step: 2 | 5) => void;
  onOpenBoostModal: (initialScope?: BoostTargetScope) => void;
  onAddStudent: () => void;
  onOpenBulkPaste: () => void;
  onExportCsv: () => void;
}

interface QuickMenuState {
  kind: 'row' | 'col' | 'uts' | 'uas';
  targetId: string;
  title: string;
  top: number;
  left: number;
}

function moveVerticalFocus(
  currentRow: number,
  colKey: string,
  delta: -1 | 1,
  maxRow: number
) {
  const nextRow = currentRow + delta;
  if (nextRow < 0 || nextRow >= maxRow) return;
  const target = document.querySelector<HTMLInputElement>(
    `input[data-grid-row="${nextRow}"][data-grid-col="${colKey}"]`
  );
  if (target) {
    target.focus();
    target.select();
  }
}

export const GradeTable: React.FC<GradeTableProps> = ({
  subject,
  students,
  unifiedRanks,
  onAddColumn,
  onRenameColumn,
  onDeleteColumn,
  onUpdateStudentName,
  onDeleteStudent,
  onUpdateTargetRank,
  onUpdateScore,
  onUpdateSpecialScore,
  onToggleLockCell,
  onToggleLockSpecialCell,
  onToggleLockRow,
  onToggleLockColumn,
  onToggleLockSpecialColumn,
  onToggleLockAll,
  onGenerateRow,
  onGenerateColumn,
  onGenerateSpecialColumn,
  onRoundRow,
  onRoundColumn,
  onRoundSpecialColumn,
  onOpenBoostModal,
  onAddStudent,
  onOpenBulkPaste,
  onExportCsv,
}) => {
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [colDraft, setColDraft] = useState('');
  const [quickMenu, setQuickMenu] = useState<QuickMenuState | null>(null);

  useEffect(() => {
    if (!quickMenu) return;
    const handleClose = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-quick-menu="true"]')) return;
      setQuickMenu(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickMenu(null);
    };
    document.addEventListener('mousedown', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [quickMenu]);

  const openQuickMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    kind: 'row' | 'col' | 'uts' | 'uas',
    targetId: string,
    title: string
  ) => {
    e.stopPropagation();
    if (quickMenu && quickMenu.kind === kind && quickMenu.targetId === targetId) {
      setQuickMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 244;
    const menuHeight = kind === 'col' ? 336 : 310;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    const top =
      rect.bottom + menuHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - menuHeight - 4)
        : rect.bottom + 4;
    setQuickMenu({ kind, targetId, title, top, left });
  };

  const metrics = useMemo(
    () => computeSubjectMetrics(students, subject),
    [students, subject]
  );

  const summaryStats = useMemo(() => {
    const avgs = students
      .map((s) => metrics[s.id]?.displayAvg)
      .filter((v): v is number => v !== null);
    if (avgs.length === 0) {
      return { classAvg: null, highest: null, lowest: null, syncedCount: 0 };
    }
    const sum = avgs.reduce((a, b) => a + b, 0);
    const highest = Math.max(...avgs);
    const lowest = Math.min(...avgs);
    const syncedCount = students.filter((s) => {
      const target = unifiedRanks[s.id];
      const actual = metrics[s.id]?.actualRank;
      return typeof target === 'number' && actual === target;
    }).length;
    return {
      classAvg: Math.round((sum / avgs.length) * 10) / 10,
      highest,
      lowest,
      syncedCount,
    };
  }, [students, metrics, unifiedRanks]);

  if (students.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center flex flex-col items-center gap-4">
        <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
          <UserPlus className="w-5 h-5" />
        </div>
        <div className="max-w-md">
          <h2 className="text-base font-semibold text-slate-900">
            Daftar Siswa Masih Kosong
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Tambahkan siswa satu per satu atau tempel daftar nama siswa langsung dari Excel atau Word untuk mulai mengolah nilai.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onAddStudent}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Siswa Pertama</span>
          </button>
          <button
            type="button"
            onClick={onOpenBulkPaste}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Paste Massal Siswa</span>
          </button>
        </div>
      </div>
    );
  }

  const weights = getEffectiveWeights(subject.generatorSettings.weights);
  const specialLocks = {
    lockedUts: subject.lockedUts,
    lockedUas: subject.lockedUas,
  };

  const tableFullyLocked = isTableFullyLocked(
    subject.lockedCells,
    students,
    subject.columns,
    specialLocks
  );

  const utsColLocked = isSpecialColumnFullyLocked(subject.lockedUts, students);
  const utsColPartial = isSpecialColumnPartiallyLocked(subject.lockedUts, students);
  const uasColLocked = isSpecialColumnFullyLocked(subject.lockedUas, students);
  const uasColPartial = isSpecialColumnPartiallyLocked(subject.lockedUas, students);

  const activeMenuColumn =
    quickMenu?.kind === 'col'
      ? subject.columns.find((c) => c.id === quickMenu.targetId)
      : undefined;

  const activeMenuColLocked = activeMenuColumn
    ? isColumnFullyLocked(subject.lockedCells, students, activeMenuColumn.id)
    : quickMenu?.kind === 'uts'
    ? utsColLocked
    : quickMenu?.kind === 'uas'
    ? uasColLocked
    : false;

  const activeMenuRowLocked =
    quickMenu?.kind === 'row'
      ? isRowFullyLocked(
          subject.lockedCells,
          subject.columns,
          quickMenu.targetId,
          specialLocks
        )
      : false;

  return (
    <section
      aria-label={`Tabel Nilai ${subject.name}`}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden print-table-wrap"
    >
      {/* Clean Table Toolbar */}
      <div className="no-print px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
          <span>
            Siswa: <strong className="font-mono-num text-slate-900">{students.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Harian: <strong className="font-mono-num text-slate-900">{subject.columns.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Bobot:{' '}
            <strong className="font-mono-num text-slate-900">
              {weights.daily}/{weights.uts}/{weights.uas}%
            </strong>
          </span>
          {summaryStats.classAvg !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Rata-Rata:{' '}
                <strong className="font-mono-num text-slate-900">{summaryStats.classAvg}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Rentang:{' '}
                <strong className="font-mono-num text-slate-900">
                  {summaryStats.lowest}–{summaryStats.highest}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Sinkron:{' '}
                <strong className="font-mono-num text-teal-700">
                  {summaryStats.syncedCount}/{students.length}
                </strong>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap table-scroll pb-0.5 sm:pb-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onOpenBoostModal('all_components')}
            title="Dongkrak / katrol nilai secara adil dan proporsional"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-white hover:bg-teal-50 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dongkrak Nilai</span>
          </button>
          <button
            type="button"
            onClick={onToggleLockAll}
            aria-pressed={tableFullyLocked}
            title={
              tableFullyLocked
                ? 'Buka kunci seluruh nilai pada tabel mapel ini'
                : 'Kunci seluruh nilai pada tabel mapel ini agar tidak ikut diacak'
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tableFullyLocked
                ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300'
                : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200'
            }`}
          >
            {tableFullyLocked ? (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{tableFullyLocked ? 'Buka Kunci Tabel' : 'Kunci Semua Nilai'}</span>
          </button>
          <button
            type="button"
            onClick={onAddColumn}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tambah Kolom</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="overflow-x-auto table-scroll">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-700">
              <th className="py-2.5 px-1.5 sm:px-2 text-center w-9 sm:w-10 sticky left-0 z-20 bg-slate-100 border-r border-slate-200">
                No.
              </th>
              <th className="py-2.5 px-2.5 sm:px-3 min-w-[168px] sm:min-w-[215px] sticky left-9 sm:left-10 z-20 bg-slate-100 border-r border-slate-200">
                Nama Siswa
              </th>
              <th
                title="1 Ranking berlaku untuk semua mata pelajaran"
                className="py-2.5 px-2 text-center w-20 sm:w-24 border-r border-slate-200 whitespace-nowrap"
              >
                Ranking
              </th>

              {subject.columns.map((col) => {
                const isEditingCol = editingColId === col.id;
                const colLocked = isColumnFullyLocked(
                  subject.lockedCells,
                  students,
                  col.id
                );
                const colPartial = isColumnPartiallyLocked(
                  subject.lockedCells,
                  students,
                  col.id
                );
                return (
                  <th
                    key={col.id}
                    className="py-2 px-2 text-center min-w-[96px] border-r border-slate-200"
                  >
                    {isEditingCol ? (
                      <div className="flex items-center gap-1 justify-center">
                        <input
                          type="text"
                          aria-label={`Edit label kolom ${col.label}`}
                          value={colDraft}
                          onChange={(e) => setColDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (colDraft.trim()) onRenameColumn(col.id, colDraft.trim());
                              setEditingColId(null);
                            }
                            if (e.key === 'Escape') setEditingColId(null);
                          }}
                          autoFocus
                          className="w-16 px-1 py-0.5 text-xs bg-white border border-teal-600 rounded text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (colDraft.trim()) onRenameColumn(col.id, colDraft.trim());
                            setEditingColId(null);
                          }}
                          aria-label="Simpan nama kolom"
                          className="p-0.5 text-teal-700 hover:bg-teal-50 rounded cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingColId(col.id);
                            setColDraft(col.label);
                          }}
                          title="Klik untuk ubah nama kolom"
                          className="hover:text-teal-700 transition-colors whitespace-nowrap px-0.5 cursor-pointer"
                        >
                          {col.label}
                        </button>
                        {(colLocked || colPartial) && (
                          <Lock
                            className={`w-3 h-3 shrink-0 ${
                              colLocked ? 'text-amber-700' : 'text-amber-500'
                            }`}
                            aria-label={colLocked ? 'Kolom terkunci' : 'Sebagian kolom terkunci'}
                          />
                        )}
                        <button
                          type="button"
                          data-quick-menu="true"
                          onClick={(e) =>
                            openQuickMenu(e, 'col', col.id, `Kolom ${col.label}`)
                          }
                          aria-label={`Opsi kolom ${col.label}`}
                          title={`Opsi acak, kunci, ubah nama, atau hapus ${col.label}`}
                          className="no-print p-1 text-slate-400 hover:text-teal-700 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </th>
                );
              })}

              <th
                title="Rata-rata seluruh kolom nilai harian"
                className="py-2.5 px-2.5 text-right w-22 bg-slate-100/90 border-r border-slate-200 whitespace-nowrap"
              >
                RATA HARIAN
              </th>

              <th className="py-2 px-2 text-center min-w-[96px] bg-slate-100/90 border-r border-slate-200 whitespace-nowrap">
                <div className="flex items-center justify-center gap-1">
                  <span title={`Ujian Tengah Semester (${weights.uts}%)`}>UTS</span>
                  {(utsColLocked || utsColPartial) && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        utsColLocked ? 'text-amber-700' : 'text-amber-500'
                      }`}
                      aria-label={utsColLocked ? 'Kolom UTS terkunci' : 'Sebagian UTS terkunci'}
                    />
                  )}
                  <button
                    type="button"
                    data-quick-menu="true"
                    onClick={(e) => openQuickMenu(e, 'uts', 'uts', 'Kolom UTS')}
                    aria-label="Opsi kolom UTS"
                    title="Opsi acak, dongkrak, atau kunci kolom UTS"
                    className="no-print p-1 text-slate-400 hover:text-teal-700 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              </th>

              <th className="py-2 px-2 text-center min-w-[96px] bg-slate-100/90 border-r border-slate-200 whitespace-nowrap">
                <div className="flex items-center justify-center gap-1">
                  <span title={`Ujian Akhir Semester (${weights.uas}%)`}>UAS</span>
                  {(uasColLocked || uasColPartial) && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        uasColLocked ? 'text-amber-700' : 'text-amber-500'
                      }`}
                      aria-label={uasColLocked ? 'Kolom UAS terkunci' : 'Sebagian UAS terkunci'}
                    />
                  )}
                  <button
                    type="button"
                    data-quick-menu="true"
                    onClick={(e) => openQuickMenu(e, 'uas', 'uas', 'Kolom UAS')}
                    aria-label="Opsi kolom UAS"
                    title="Opsi acak, dongkrak, atau kunci kolom UAS"
                    className="no-print p-1 text-slate-400 hover:text-teal-700 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              </th>

              <th
                title={`Bobot: Harian ${weights.daily}% + UTS ${weights.uts}% + UAS ${weights.uas}% (Maks. 100)`}
                className="py-2.5 px-3 text-right w-24 bg-teal-50/70 text-teal-900 border-r border-slate-200 whitespace-nowrap"
              >
                NILAI AKHIR
              </th>
              <th className="py-2.5 px-3 text-center w-24 bg-slate-100/90 border-r border-slate-200 whitespace-nowrap">
                RANK AKTUAL
              </th>
              <th className="no-print py-2.5 px-2 text-center w-20 bg-slate-100/90 whitespace-nowrap">
                Aksi
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {students.map((student, rowIdx) => {
              const rowMetrics = metrics[student.id];
              const targetRank = unifiedRanks[student.id];
              const studentScores = subject.scores[student.id] ?? {};
              const studentLocks = subject.lockedCells[student.id] ?? {};
              const utsVal = subject.utsScores?.[student.id];
              const uasVal = subject.uasScores?.[student.id];
              const isUtsLocked = Boolean(subject.lockedUts?.[student.id]);
              const isUasLocked = Boolean(subject.lockedUas?.[student.id]);
              const isUtsBelowMin =
                typeof utsVal === 'number' && utsVal < subject.generatorSettings.minScore;
              const isUasBelowMin =
                typeof uasVal === 'number' && uasVal < subject.generatorSettings.minScore;

              const isBelowFloor =
                rowMetrics?.displayAvg !== null &&
                rowMetrics.displayAvg < subject.generatorSettings.minScore;

              const isRankMatched =
                typeof targetRank === 'number' &&
                rowMetrics?.actualRank !== null &&
                rowMetrics.actualRank === targetRank;

              const isRankMismatch =
                typeof targetRank === 'number' &&
                rowMetrics?.actualRank !== null &&
                rowMetrics.actualRank !== targetRank;

              const rowLocked = isRowFullyLocked(
                subject.lockedCells,
                subject.columns,
                student.id,
                specialLocks
              );
              const rowPartial = isRowPartiallyLocked(
                subject.lockedCells,
                subject.columns,
                student.id,
                specialLocks
              );

              return (
                <tr
                  key={student.id}
                  className="hover:bg-slate-50/90 transition-colors group"
                >
                  {/* No. Absen */}
                  <td className="py-1.5 px-1.5 sm:px-2 text-center font-mono-num text-xs text-slate-500 sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200">
                    {rowIdx + 1}
                  </td>

                  {/* Nama Siswa */}
                  <td className="py-1 px-1.5 sm:px-2 sticky left-9 sm:left-10 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label={`Nama siswa absen ${rowIdx + 1}`}
                        data-grid-row={rowIdx}
                        data-grid-col="name"
                        value={student.name}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'name', 1, students.length);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'name', -1, students.length);
                          }
                        }}
                        onChange={(e) => onUpdateStudentName(student.id, e.target.value)}
                        className="w-full px-1.5 py-1 text-xs sm:text-sm font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-teal-600 focus:outline-none rounded"
                      />
                      {(rowLocked || rowPartial) && (
                        <Lock
                          className={`no-print w-3 h-3 shrink-0 ${
                            rowLocked ? 'text-amber-700' : 'text-amber-500'
                          }`}
                          aria-label={rowLocked ? 'Baris terkunci' : 'Sebagian baris terkunci'}
                        />
                      )}
                    </div>
                  </td>

                  {/* Unified Target Ranking (applies to ALL subjects) */}
                  <td className="py-1 px-1.5 text-center border-r border-slate-200">
                    <input
                      type="number"
                      min={1}
                      aria-label={`Target ranking ${student.name}`}
                      data-grid-row={rowIdx}
                      data-grid-col="rank"
                      value={targetRank ?? ''}
                      onFocus={(e) => e.currentTarget.select()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'ArrowDown') {
                          e.preventDefault();
                          moveVerticalFocus(rowIdx, 'rank', 1, students.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          moveVerticalFocus(rowIdx, 'rank', -1, students.length);
                        }
                      }}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === '') {
                          onUpdateTargetRank(student.id, null);
                          return;
                        }
                        const num = Math.max(1, Math.round(Number(raw)));
                        if (!Number.isNaN(num)) {
                          onUpdateTargetRank(student.id, num);
                        }
                      }}
                      className="w-14 px-1.5 py-1 text-center text-sm font-mono-num font-semibold text-teal-800 bg-teal-50/50 border border-teal-200/80 rounded focus:bg-white focus:border-teal-600 focus:outline-none"
                    />
                  </td>

                  {/* Dynamic Nilai 1..N columns */}
                  {subject.columns.map((col) => {
                    const val = studentScores[col.id];
                    const isLocked = Boolean(studentLocks[col.id]);
                    const isCellBelowMin =
                      typeof val === 'number' && val < subject.generatorSettings.minScore;

                    return (
                      <td
                        key={col.id}
                        className={`py-1 px-1 border-r border-slate-200 group/cell ${
                          isLocked ? 'bg-amber-50/60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-center gap-0.5">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={100}
                            aria-label={`${col.label} untuk ${student.name}`}
                            data-grid-row={rowIdx}
                            data-grid-col={col.id}
                            value={val ?? ''}
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                                e.preventDefault();
                                moveVerticalFocus(rowIdx, col.id, 1, students.length);
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                moveVerticalFocus(rowIdx, col.id, -1, students.length);
                              }
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === '') {
                                onUpdateScore(student.id, col.id, null);
                                return;
                              }
                              const num = Math.max(0, Math.min(100, Math.round(Number(raw))));
                              if (!Number.isNaN(num)) {
                                onUpdateScore(student.id, col.id, num);
                              }
                            }}
                            className={`w-13 px-1.5 py-1 text-right text-sm font-mono-num rounded border focus:outline-none focus:ring-1 ${
                              isCellBelowMin
                                ? 'text-red-700 bg-red-50/60 border-red-300 focus:border-red-600 focus:ring-red-600'
                                : isLocked
                                ? 'text-amber-950 bg-white border-amber-300 font-semibold focus:border-amber-600 focus:ring-amber-600'
                                : 'text-slate-900 bg-transparent border-transparent hover:border-slate-200 focus:bg-white focus:border-teal-600 focus:ring-teal-600'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => onToggleLockCell(student.id, col.id)}
                            aria-label={
                              isLocked
                                ? `Buka kunci ${col.label} ${student.name}`
                                : `Kunci manual ${col.label} ${student.name}`
                            }
                            aria-pressed={isLocked}
                            title={
                              isLocked
                                ? 'Terkunci (tidak berubah saat Generate)'
                                : 'Kunci nilai agar tidak ikut di-generate ulang'
                            }
                            className={`no-print p-1 rounded transition-opacity cursor-pointer ${
                              isLocked
                                ? 'text-amber-700 bg-amber-100 hover:bg-amber-200 opacity-100'
                                : 'text-slate-400 hover:text-slate-700 opacity-35 sm:opacity-0 sm:group-hover/cell:opacity-100 focus-visible:opacity-100'
                            }`}
                          >
                            {isLocked ? (
                              <Lock className="w-3 h-3" />
                            ) : (
                              <Unlock className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                    );
                  })}

                  {/* Rata-rata Harian */}
                  <td className="py-1.5 px-2.5 text-right font-mono-num text-sm font-medium text-slate-700 bg-slate-50/50 border-r border-slate-200">
                    {rowMetrics?.dailyAvg ?? '—'}
                  </td>

                  {/* UTS */}
                  <td
                    className={`py-1 px-1 border-r border-slate-200 group/cell ${
                      isUtsLocked ? 'bg-amber-50/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={100}
                        aria-label={`UTS untuk ${student.name}`}
                        data-grid-row={rowIdx}
                        data-grid-col="uts"
                        value={utsVal ?? ''}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'uts', 1, students.length);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'uts', -1, students.length);
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === '') {
                            onUpdateSpecialScore('uts', student.id, null);
                            return;
                          }
                          const num = Math.max(0, Math.min(100, Math.round(Number(raw))));
                          if (!Number.isNaN(num)) {
                            onUpdateSpecialScore('uts', student.id, num);
                          }
                        }}
                        className={`w-13 px-1.5 py-1 text-right text-sm font-mono-num rounded border focus:outline-none focus:ring-1 ${
                          isUtsBelowMin
                            ? 'text-red-700 bg-red-50/60 border-red-300 focus:border-red-600 focus:ring-red-600'
                            : isUtsLocked
                            ? 'text-amber-950 bg-white border-amber-300 font-semibold focus:border-amber-600 focus:ring-amber-600'
                            : 'text-slate-900 bg-transparent border-transparent hover:border-slate-200 focus:bg-white focus:border-teal-600 focus:ring-teal-600'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => onToggleLockSpecialCell('uts', student.id)}
                        aria-label={
                          isUtsLocked
                            ? `Buka kunci UTS ${student.name}`
                            : `Kunci manual UTS ${student.name}`
                        }
                        aria-pressed={isUtsLocked}
                        title={
                          isUtsLocked
                            ? 'Terkunci (tidak berubah saat Generate)'
                            : 'Kunci nilai UTS agar tidak ikut di-generate ulang'
                        }
                        className={`no-print p-1 rounded transition-opacity cursor-pointer ${
                          isUtsLocked
                            ? 'text-amber-700 bg-amber-100 hover:bg-amber-200 opacity-100'
                            : 'text-slate-400 hover:text-slate-700 opacity-35 sm:opacity-0 sm:group-hover/cell:opacity-100 focus-visible:opacity-100'
                        }`}
                      >
                        {isUtsLocked ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </td>

                  {/* UAS */}
                  <td
                    className={`py-1 px-1 border-r border-slate-200 group/cell ${
                      isUasLocked ? 'bg-amber-50/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-center gap-0.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={100}
                        aria-label={`UAS untuk ${student.name}`}
                        data-grid-row={rowIdx}
                        data-grid-col="uas"
                        value={uasVal ?? ''}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'uas', 1, students.length);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            moveVerticalFocus(rowIdx, 'uas', -1, students.length);
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === '') {
                            onUpdateSpecialScore('uas', student.id, null);
                            return;
                          }
                          const num = Math.max(0, Math.min(100, Math.round(Number(raw))));
                          if (!Number.isNaN(num)) {
                            onUpdateSpecialScore('uas', student.id, num);
                          }
                        }}
                        className={`w-13 px-1.5 py-1 text-right text-sm font-mono-num rounded border focus:outline-none focus:ring-1 ${
                          isUasBelowMin
                            ? 'text-red-700 bg-red-50/60 border-red-300 focus:border-red-600 focus:ring-red-600'
                            : isUasLocked
                            ? 'text-amber-950 bg-white border-amber-300 font-semibold focus:border-amber-600 focus:ring-amber-600'
                            : 'text-slate-900 bg-transparent border-transparent hover:border-slate-200 focus:bg-white focus:border-teal-600 focus:ring-teal-600'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => onToggleLockSpecialCell('uas', student.id)}
                        aria-label={
                          isUasLocked
                            ? `Buka kunci UAS ${student.name}`
                            : `Kunci manual UAS ${student.name}`
                        }
                        aria-pressed={isUasLocked}
                        title={
                          isUasLocked
                            ? 'Terkunci (tidak berubah saat Generate)'
                            : 'Kunci nilai UAS agar tidak ikut di-generate ulang'
                        }
                        className={`no-print p-1 rounded transition-opacity cursor-pointer ${
                          isUasLocked
                            ? 'text-amber-700 bg-amber-100 hover:bg-amber-200 opacity-100'
                            : 'text-slate-400 hover:text-slate-700 opacity-35 sm:opacity-0 sm:group-hover/cell:opacity-100 focus-visible:opacity-100'
                        }`}
                      >
                        {isUasLocked ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </td>

                  {/* NILAI AKHIR (bobot Harian + UTS + UAS, maks 100) */}
                  <td
                    title={`Harian ${rowMetrics?.dailyAvg ?? '-'}×${weights.daily}% + UTS ${rowMetrics?.utsScore ?? '-'}×${weights.uts}% + UAS ${rowMetrics?.uasScore ?? '-'}×${weights.uas}%`}
                    className={`py-1.5 px-3 text-right font-mono-num text-sm font-bold border-r border-slate-200 ${
                      isBelowFloor
                        ? 'text-red-700 bg-red-50/60'
                        : 'text-teal-950 bg-teal-50/35'
                    }`}
                  >
                    <div className="inline-flex items-center justify-end gap-1">
                      {isBelowFloor && (
                        <AlertTriangle
                          className="w-3.5 h-3.5 text-red-600 shrink-0"
                          aria-label="Di bawah nilai minimum"
                        />
                      )}
                      <span>{rowMetrics?.displayAvg ?? '—'}</span>
                    </div>
                  </td>

                  {/* RANKING AKTUAL */}
                  <td className="py-1.5 px-3 text-center font-mono-num text-sm font-semibold bg-slate-50/50 border-r border-slate-200">
                    {rowMetrics?.actualRank !== null ? (
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <span
                          className={
                            isRankMismatch ? 'text-amber-700' : 'text-slate-900'
                          }
                        >
                          {rowMetrics.actualRank}
                        </span>
                        {isRankMatched && (
                          <Check
                            className="w-3.5 h-3.5 text-teal-700 shrink-0"
                            aria-label="Sesuai target ranking"
                          />
                        )}
                        {isRankMismatch && (
                          <span className="text-[11px] font-sans font-normal text-amber-700">
                            (≠{targetRank})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>

                  {/* Clean Row Actions */}
                  <td className="no-print py-1 px-2 text-center bg-slate-50/30">
                    <div className="inline-flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => onGenerateRow(student.id)}
                        aria-label={`Acak nilai baris ${student.name}`}
                        title={`Acak nilai untuk ${student.name}`}
                        className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded transition-colors cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-quick-menu="true"
                        onClick={(e) =>
                          openQuickMenu(e, 'row', student.id, student.name)
                        }
                        aria-label={`Opsi baris ${student.name}`}
                        title={`Opsi acak, kunci, atau hapus ${student.name}`}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {quickMenu && (
        <div
          data-quick-menu="true"
          role="menu"
          aria-label={`Opsi ${quickMenu.title}`}
          style={{ top: quickMenu.top, left: quickMenu.left }}
          className="no-print fixed z-50 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-left"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100 truncate">
            {quickMenu.title}
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onGenerateRow(quickMenu.targetId, 1);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onGenerateSpecialColumn(quickMenu.kind, 1);
              else onGenerateColumn(quickMenu.targetId, 1);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-800 flex items-center justify-between cursor-pointer"
          >
            <span>Acak Bebas (80, 81, 82)</span>
            <Dices className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onGenerateRow(quickMenu.targetId, 2);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onGenerateSpecialColumn(quickMenu.kind, 2);
              else onGenerateColumn(quickMenu.targetId, 2);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-800 flex items-center justify-between cursor-pointer"
          >
            <span>Acak Genap (80, 82, 84)</span>
            <span className="font-mono-num text-[11px] text-teal-700 font-semibold">×2</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onGenerateRow(quickMenu.targetId, 5);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onGenerateSpecialColumn(quickMenu.kind, 5);
              else onGenerateColumn(quickMenu.targetId, 5);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-800 flex items-center justify-between cursor-pointer"
          >
            <span>Acak Kelipatan 5 (80, 85)</span>
            <span className="font-mono-num text-[11px] text-teal-700 font-semibold">×5</span>
          </button>

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onRoundRow(quickMenu.targetId, 2);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onRoundSpecialColumn(quickMenu.kind, 2);
              else onRoundColumn(quickMenu.targetId, 2);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-800 flex items-center justify-between cursor-pointer"
          >
            <span>Bulatkan Nilai ke Genap</span>
            <span className="font-mono-num text-[11px] text-slate-500">×2</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onRoundRow(quickMenu.targetId, 5);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onRoundSpecialColumn(quickMenu.kind, 5);
              else onRoundColumn(quickMenu.targetId, 5);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-800 flex items-center justify-between cursor-pointer"
          >
            <span>Bulatkan Nilai ke Kelipatan 5</span>
            <span className="font-mono-num text-[11px] text-slate-500">×5</span>
          </button>

          {quickMenu.kind !== 'row' && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetScope =
                    quickMenu.kind === 'uts' || quickMenu.kind === 'uas'
                      ? quickMenu.kind
                      : quickMenu.targetId;
                  setQuickMenu(null);
                  onOpenBoostModal(targetScope);
                }}
                className="w-full px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 flex items-center justify-between cursor-pointer"
              >
                <span>Dongkrak / Katrol Kolom Ini...</span>
                <TrendingUp className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              </button>
            </>
          )}

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (quickMenu.kind === 'row') onToggleLockRow(quickMenu.targetId);
              else if (quickMenu.kind === 'uts' || quickMenu.kind === 'uas')
                onToggleLockSpecialColumn(quickMenu.kind);
              else onToggleLockColumn(quickMenu.targetId);
              setQuickMenu(null);
            }}
            className="w-full px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-50 flex items-center justify-between cursor-pointer"
          >
            <span>
              {quickMenu.kind === 'row'
                ? activeMenuRowLocked
                  ? 'Buka Kunci Baris Ini'
                  : 'Kunci Semua Nilai Baris'
                : activeMenuColLocked
                ? 'Buka Kunci Kolom Ini'
                : 'Kunci Semua Nilai Kolom'}
            </span>
            <Lock className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
          </button>

          {quickMenu.kind === 'col' && activeMenuColumn && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setEditingColId(activeMenuColumn.id);
                  setColDraft(activeMenuColumn.label);
                  setQuickMenu(null);
                }}
                className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
              >
                <span>Ubah Nama Kolom</span>
                <Pencil className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              </button>
              {subject.columns.length > 1 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDeleteColumn(activeMenuColumn.id);
                    setQuickMenu(null);
                  }}
                  className="w-full px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 flex items-center justify-between cursor-pointer"
                >
                  <span>Hapus Kolom Ini</span>
                  <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                </button>
              )}
            </>
          )}

          {quickMenu.kind === 'row' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDeleteStudent(quickMenu.targetId);
                setQuickMenu(null);
              }}
              className="w-full px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 flex items-center justify-between cursor-pointer"
            >
              <span>Hapus Siswa Ini</span>
              <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
