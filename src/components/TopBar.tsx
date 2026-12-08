import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudAlert,
  FileSpreadsheet,
  Loader2,
  LogIn,
  Pencil,
  Printer,
  Settings,
} from 'lucide-react';

export type CloudSyncStatus = 'offline' | 'syncing' | 'synced' | 'error';

export interface CloudUserSummary {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

interface TopBarProps {
  activeView: 'subject' | 'leger';
  onSelectSubjectView: () => void;
  onSelectLegerView: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onOpenSettings: () => void;
  lastSavedText: string;
  cloudUser: CloudUserSummary | null;
  cloudSyncStatus: CloudSyncStatus;
  isAuthBusy?: boolean;
  onGoogleSignIn: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectSubjectView,
  onSelectLegerView,
  onExportExcel,
  onPrint,
  onOpenSettings,
  cloudUser,
  cloudSyncStatus,
  isAuthBusy = false,
  onGoogleSignIn,
}) => {
  const shortUserName = cloudUser
    ? (cloudUser.displayName || cloudUser.email?.split('@')[0] || 'Akun').split(' ')[0]
    : '';

  return (
    <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Nilai Rapor Otomatis
        </span>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={onSelectSubjectView}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'subject'
                ? 'border-teal-700 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Input Nilai
          </button>
          <button
            type="button"
            onClick={onSelectLegerView}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'leger'
                ? 'border-teal-700 text-slate-900 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Leger Semua Mapel
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cetak PDF</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pengaturan & Cloud</span>
          </button>
        </nav>

        {/* Zone 3: Cloud Sync action + primary Export action + compact mobile utility buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {cloudUser ? (
            <button
              type="button"
              onClick={onOpenSettings}
              title={`Tersinkron dengan ${cloudUser.email ?? cloudUser.displayName ?? 'Akun Google'}`}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {cloudSyncStatus === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : cloudSyncStatus === 'error' ? (
                <CloudAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-[72px] sm:max-w-[120px] truncate">{shortUserName}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isAuthBusy}
              onClick={onGoogleSignIn}
              title="Masuk Google agar data otomatis tersinkron di HP dan laptop"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isAuthBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Masuk Google</span>
              <span className="sm:hidden">Sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Pengaturan dan Cloud Sync"
            className="md:hidden p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onPrint}
            aria-label="Cetak PDF"
            className="md:hidden p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Export Excel</span>
            <span className="sm:hidden">Excel</span>
          </button>
        </div>
      </div>
    </header>
  );
};

interface IdentityBarProps {
  schoolName: string;
  teacherName: string;
  classSemester: string;
  academicYear: string;
  lastSavedText: string;
  groups: Array<{ id: string; groupName: string }>;
  activeGroupId: string;
  onSelectGroup: (groupId: string) => void;
  onOpenGroupModal: () => void;
  onChangeIdentity: (
    field: 'schoolName' | 'teacherName' | 'classSemester' | 'academicYear',
    value: string
  ) => void;
  cloudUserEmail?: string | null;
  cloudSyncStatus?: CloudSyncStatus;
  cloudLastSyncedText?: string | null;
  onGoogleSignIn?: () => void;
  onRetryCloudSync?: () => void;
}

export const IdentityBar: React.FC<IdentityBarProps> = ({
  schoolName,
  teacherName,
  classSemester,
  academicYear,
  lastSavedText,
  groups,
  activeGroupId,
  onSelectGroup,
  onOpenGroupModal,
  onChangeIdentity,
  cloudUserEmail,
  cloudSyncStatus = 'offline',
  cloudLastSyncedText,
  onGoogleSignIn,
  onRetryCloudSync,
}) => {
  const [isEditingIdentity, setIsEditingIdentity] = React.useState(false);

  return (
    <section
      aria-label="Identitas Kelas"
      className="no-print bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="active-group-select" className="sr-only">
              Pilih Grup Kelas
            </label>
            <select
              id="active-group-select"
              value={activeGroupId}
              onChange={(e) => onSelectGroup(e.target.value)}
              className="px-2.5 py-1 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 cursor-pointer"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.groupName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenGroupModal}
              className="px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Kelola Kelas
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 truncate">
            <span className="font-medium text-slate-800 truncate max-w-[180px]">{schoolName}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[180px]">{teacherName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-slate-500">{academicYear}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsEditingIdentity((prev) => !prev)}
            aria-expanded={isEditingIdentity}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Pencil className="w-3 h-3" aria-hidden="true" />
            <span>{isEditingIdentity ? 'Tutup Edit' : 'Edit Identitas'}</span>
            {isEditingIdentity ? (
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          {cloudUserEmail ? (
            <>
              {cloudSyncStatus === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 text-teal-700 animate-spin shrink-0" aria-hidden="true" />
              ) : cloudSyncStatus === 'error' ? (
                <CloudAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              )}
              <span>
                {cloudSyncStatus === 'syncing'
                  ? 'Menyinkronkan...'
                  : cloudSyncStatus === 'error'
                  ? 'Sync tertunda'
                  : `Sync (${cloudUserEmail})`}
              </span>
              {cloudSyncStatus === 'error' && onRetryCloudSync && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onRetryCloudSync}
                    className="font-semibold text-amber-800 hover:text-amber-900 underline underline-offset-2 cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </>
              )}
              {cloudLastSyncedText && cloudSyncStatus !== 'syncing' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{cloudLastSyncedText}</span>
                </>
              )}
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span>Tersimpan</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{lastSavedText}</span>
              {onGoogleSignIn && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    className="hidden sm:inline font-medium text-teal-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                  >
                    Sync Cloud
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Compact mobile 1-line summary when collapsed */}
      {!isEditingIdentity && (
        <p className="sm:hidden mt-1 text-xs text-slate-500 truncate">
          {schoolName} · {teacherName} · {academicYear}
        </p>
      )}

      {isEditingIdentity && (
        <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="id-school" className="block text-xs font-medium text-slate-600 mb-1">
              Nama Sekolah
            </label>
            <input
              id="id-school"
              type="text"
              value={schoolName}
              onChange={(e) => onChangeIdentity('schoolName', e.target.value)}
              placeholder="Contoh: SDN Paketingan 03"
              className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="id-teacher" className="block text-xs font-medium text-slate-600 mb-1">
              Nama Guru
            </label>
            <input
              id="id-teacher"
              type="text"
              value={teacherName}
              onChange={(e) => onChangeIdentity('teacherName', e.target.value)}
              placeholder="Contoh: Latif Al Ahmasi, S.Pd."
              className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="id-class" className="block text-xs font-medium text-slate-600 mb-1">
              Kelas / Semester
            </label>
            <input
              id="id-class"
              type="text"
              value={classSemester}
              onChange={(e) => onChangeIdentity('classSemester', e.target.value)}
              placeholder="Contoh: Kelas 5 / Semester 1"
              className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="id-year" className="block text-xs font-medium text-slate-600 mb-1">
              Tahun Pelajaran
            </label>
            <input
              id="id-year"
              type="text"
              value={academicYear}
              onChange={(e) => onChangeIdentity('academicYear', e.target.value)}
              placeholder="Contoh: 2026/2027"
              className="w-full px-3 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 transition-colors font-mono-num"
            />
          </div>
        </div>
      )}
    </section>
  );
};
