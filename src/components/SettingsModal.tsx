import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { CloudConfig, GradebookState } from '../types/gradebook';
import {
  downloadFromCloudDatabase,
  parseFirebaseConfigSnippet,
  uploadToCloudDatabase,
  validateImportedGradebook,
} from '../utils/storage';
import { exportStateToJson } from '../utils/exportUtils';
import { syncActiveGroupSnapshot } from '../utils/firebaseSyncPure';
import type { CloudSyncStatus, CloudUserSummary } from './TopBar';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: GradebookState;
  onUpdateCloudConfig: (config: CloudConfig) => void;
  onRestoreState: (newState: GradebookState) => void;
  onResetToDefault: () => void;
  cloudUser: CloudUserSummary | null;
  cloudSyncStatus: CloudSyncStatus;
  cloudLastSyncedText: string | null;
  cloudErrorMessage?: string | null;
  isAuthBusy?: boolean;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onForceCloudPush: () => Promise<void>;
  onForceCloudPull: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  state,
  onUpdateCloudConfig,
  onRestoreState,
  onResetToDefault,
  cloudUser,
  cloudSyncStatus,
  cloudLastSyncedText,
  cloudErrorMessage = null,
  isAuthBusy = false,
  onGoogleSignIn,
  onGoogleSignOut,
  onForceCloudPush,
  onForceCloudPull,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'cloud' | 'backup'>('cloud');
  const [firebaseSnippet, setFirebaseSnippet] = useState('');
  const [syncStatus, setSyncStatus] = useState<{
    type: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ type: 'idle', message: '' });
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const { cloudConfig } = state;

  const handleApplySnippet = () => {
    const parsed = parseFirebaseConfigSnippet(firebaseSnippet);
    if (!parsed.projectId && !parsed.apiKey) {
      setSyncStatus({
        type: 'error',
        message: 'Potongan konfigurasi tidak mengandung projectId atau apiKey yang valid.',
      });
      return;
    }
    onUpdateCloudConfig({
      ...cloudConfig,
      firebase: {
        ...cloudConfig.firebase,
        apiKey: parsed.apiKey ?? cloudConfig.firebase.apiKey,
        projectId: parsed.projectId ?? cloudConfig.firebase.projectId,
      },
    });
    setSyncStatus({
      type: 'success',
      message: 'Project ID dan API Key berhasil diekstrak dari konfigurasi.',
    });
  };

  const handleUploadCloud = async () => {
    setSyncStatus({ type: 'loading', message: 'Menyimpan database ke cloud...' });
    try {
      const { syncedAt } = await uploadToCloudDatabase(
        syncActiveGroupSnapshot(state),
        cloudConfig
      );
      onUpdateCloudConfig({
        ...cloudConfig,
        lastSyncedAt: syncedAt,
      });
      setSyncStatus({
        type: 'success',
        message: `Berhasil Sync ke Cloud pada ${new Date(syncedAt).toLocaleTimeString('id-ID')}.`,
      });
    } catch (err) {
      setSyncStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghubungi server cloud.',
      });
    }
  };

  const handleDownloadCloud = async () => {
    setSyncStatus({ type: 'loading', message: 'Mengambil database dari cloud...' });
    try {
      const restored = await downloadFromCloudDatabase(cloudConfig);
      onRestoreState({
        ...restored,
        cloudConfig: {
          ...cloudConfig,
          lastSyncedAt: new Date().toISOString(),
        },
      });
      setSyncStatus({
        type: 'success',
        message: 'Data kelas berhasil diambil dan dipulihkan dari cloud.',
      });
    } catch (err) {
      setSyncStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengambil data dari cloud.',
      });
    }
  };

  const handleBuiltinPush = async () => {
    setSyncStatus({ type: 'loading', message: 'Menyimpan perubahan terbaru ke Cloud...' });
    try {
      await onForceCloudPush();
      setSyncStatus({
        type: 'success',
        message: 'Semua data grup, siswa, dan nilai berhasil disimpan ke Cloud.',
      });
    } catch (err) {
      setSyncStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan ke Cloud.',
      });
    }
  };

  const handleBuiltinPull = async () => {
    setSyncStatus({ type: 'loading', message: 'Mengambil data terbaru dari Cloud...' });
    try {
      await onForceCloudPull();
      setSyncStatus({
        type: 'success',
        message: 'Data terbaru dari Cloud berhasil dimuat ke perangkat ini.',
      });
    } catch (err) {
      setSyncStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengambil data dari Cloud.',
      });
    }
  };

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const valid = validateImportedGradebook(parsed);
        if (!valid) {
          setSyncStatus({
            type: 'error',
            message: 'Struktur file JSON tidak sesuai format Aplikasi Pengolahan Nilai Rapor.',
          });
          return;
        }
        onRestoreState(valid);
        setSyncStatus({
          type: 'success',
          message: `Backup "${file.name}" berhasil dipulihkan (${valid.students.length} siswa, ${valid.subjects.length} mapel).`,
        });
      } catch {
        setSyncStatus({
          type: 'error',
          message: 'File JSON rusak atau tidak dapat dibaca.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 id="settings-modal-title" className="text-base font-semibold text-slate-900">
              Pengaturan Database & Sinkronisasi Cloud
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('cloud');
              setSyncStatus({ type: 'idle', message: '' });
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'cloud'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Sinkronisasi HP & Laptop
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('backup');
              setSyncStatus({ type: 'idle', message: '' });
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'backup'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Export / Import JSON & Reset
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {syncStatus.type !== 'idle' && (
            <div
              role="status"
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                syncStatus.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : syncStatus.type === 'success'
                  ? 'bg-teal-50 border-teal-200 text-teal-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {syncStatus.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{syncStatus.message}</span>
            </div>
          )}

          {activeSubTab === 'cloud' ? (
            <div className="flex flex-col gap-4">
              {/* Primary Built-In Cross-Device Google Sync */}
              <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/50 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Sinkronisasi Otomatis Lintas Perangkat (Akun Google)
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        Masuk dengan akun Google yang sama di HP maupun laptop agar semua grup kelas, daftar siswa, dan nilai otomatis tersimpan serta tersinkron real-time.
                      </p>
                    </div>
                  </div>
                </div>

                {cloudUser ? (
                  <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {cloudUser.photoURL ? (
                          <img
                            src={cloudUser.photoURL}
                            alt={cloudUser.displayName ?? 'Foto profil'}
                            className="w-8 h-8 rounded-full border border-slate-200 object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-teal-700 text-white text-xs font-bold flex items-center justify-center">
                            {(cloudUser.displayName || cloudUser.email || 'G')[0].toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            {cloudUser.displayName || 'Akun Guru'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {cloudUser.email}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-teal-800 font-medium">
                        {cloudSyncStatus === 'syncing' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyinkronkan...</span>
                          </>
                        ) : cloudSyncStatus === 'error' ? (
                          <>
                            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                            <span className="text-red-700">Sync tertunda</span>
                          </>
                        ) : (
                          <>
                            <Cloud className="w-3.5 h-3.5" />
                            <span>
                              Aktif{cloudLastSyncedText ? ` · ${cloudLastSyncedText}` : ''}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {cloudSyncStatus === 'error' && cloudErrorMessage && (
                      <div className="px-2.5 py-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-800">
                        Sinkronisasi otomatis belum tersimpan ke server. Klik{' '}
                        <strong>Simpan ke Cloud</strong> di bawah untuk mencoba ulang.
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={syncStatus.type === 'loading'}
                          onClick={handleBuiltinPush}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                        >
                          <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Simpan ke Cloud</span>
                        </button>
                        <button
                          type="button"
                          disabled={syncStatus.type === 'loading'}
                          onClick={handleBuiltinPull}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Muat dari Cloud</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={onGoogleSignOut}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-lg cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Keluar</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      disabled={isAuthBusy}
                      onClick={onGoogleSignIn}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {isAuthBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <LogIn className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Masuk dengan Google (Sync Otomatis)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Optional Custom Server / Self-Hosted Config */}
              <details className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <summary className="text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  Opsi Lanjutan: Koneksi Manual Server Sendiri (Firebase / Supabase REST)
                </summary>
                <div className="mt-4 flex flex-col gap-4">
                  {/* Provider Switch */}
                  <div>
                    <span className="block text-xs font-medium text-slate-700 mb-1.5">
                      Pilih Penyedia Cloud Database
                    </span>
                    <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCloudConfig({ ...cloudConfig, provider: 'firebase' })
                        }
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          cloudConfig.provider === 'firebase'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Firebase Firestore
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCloudConfig({ ...cloudConfig, provider: 'supabase' })
                        }
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          cloudConfig.provider === 'supabase'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Supabase
                      </button>
                    </div>
                  </div>

              {cloudConfig.provider === 'firebase' ? (
                <div className="flex flex-col gap-3">
                  <div>
                    <label
                      htmlFor="fb-snippet"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Tempel Firebase Config JSON / JS (Opsional untuk isi cepat)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="fb-snippet"
                        type="text"
                        placeholder='{"apiKey": "...", "projectId": "..."}'
                        value={firebaseSnippet}
                        onChange={(e) => setFirebaseSnippet(e.target.value)}
                        className="flex-1 px-3 py-1.5 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={handleApplySnippet}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        Ekstrak Config
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="fb-project" className="block text-xs font-medium text-slate-700 mb-1">
                        Firebase Project ID
                      </label>
                      <input
                        id="fb-project"
                        type="text"
                        placeholder="contoh-rapor-sd"
                        value={cloudConfig.firebase.projectId}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            firebase: { ...cloudConfig.firebase, projectId: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="fb-apikey" className="block text-xs font-medium text-slate-700 mb-1">
                        Web API Key
                      </label>
                      <input
                        id="fb-apikey"
                        type="password"
                        placeholder="AIzaSy..."
                        value={cloudConfig.firebase.apiKey}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            firebase: { ...cloudConfig.firebase, apiKey: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="fb-col" className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Koleksi Firestore
                      </label>
                      <input
                        id="fb-col"
                        type="text"
                        value={cloudConfig.firebase.collection}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            firebase: { ...cloudConfig.firebase, collection: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="fb-doc" className="block text-xs font-medium text-slate-700 mb-1">
                        ID Dokumen Kelas
                      </label>
                      <input
                        id="fb-doc"
                        type="text"
                        value={cloudConfig.firebase.documentId}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            firebase: { ...cloudConfig.firebase, documentId: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sb-url" className="block text-xs font-medium text-slate-700 mb-1">
                        Supabase Project URL
                      </label>
                      <input
                        id="sb-url"
                        type="url"
                        placeholder="https://xyz.supabase.co"
                        value={cloudConfig.supabase.url}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            supabase: { ...cloudConfig.supabase, url: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="sb-key" className="block text-xs font-medium text-slate-700 mb-1">
                        Supabase Anon Key
                      </label>
                      <input
                        id="sb-key"
                        type="password"
                        placeholder="eyJhbGci..."
                        value={cloudConfig.supabase.anonKey}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            supabase: { ...cloudConfig.supabase, anonKey: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="sb-table" className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Tabel
                      </label>
                      <input
                        id="sb-table"
                        type="text"
                        value={cloudConfig.supabase.tableName}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            supabase: { ...cloudConfig.supabase, tableName: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="sb-id" className="block text-xs font-medium text-slate-700 mb-1">
                        ID Record Kelas
                      </label>
                      <input
                        id="sb-id"
                        type="text"
                        value={cloudConfig.supabase.recordId}
                        onChange={(e) =>
                          onUpdateCloudConfig({
                            ...cloudConfig,
                            supabase: { ...cloudConfig.supabase, recordId: e.target.value },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono-num bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    Skema tabel Supabase: CREATE TABLE {cloudConfig.supabase.tableName || 'rapor_backups'} (id text primary key, data jsonb, updated_at timestamptz);
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  {cloudConfig.lastSyncedAt
                    ? `Terakhir sync: ${new Date(cloudConfig.lastSyncedAt).toLocaleString('id-ID')}`
                    : 'Belum pernah sync ke cloud'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncStatus.type === 'loading'}
                    onClick={handleDownloadCloud}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ambil dari Cloud</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncStatus.type === 'loading'}
                    onClick={handleUploadCloud}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sync ke Cloud</span>
                  </button>
                </div>
              </div>
                </div>
              </details>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Pindahkan Data Antar Perangkat (JSON)
                </h3>
                <p className="text-xs text-slate-600">
                  Unduh seluruh data sekolah, siswa, mata pelajaran, dan nilai dalam satu file JSON, lalu unggah di perangkat lain tanpa memerlukan akun cloud.
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => exportStateToJson(syncActiveGroupSnapshot(state))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export Backup (.json)</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleJsonImport}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Import File (.json)</span>
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Reset Data ke Contoh Awal
                </h3>
                <p className="text-xs text-slate-600">
                  Mengembalikan seluruh daftar siswa, mata pelajaran, dan identitas kelas ke data awal aplikasi.
                </p>
                {confirmReset ? (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs font-medium text-red-700">
                      Yakin reset semua data lokal?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetToDefault();
                        setConfirmReset(false);
                        setSyncStatus({
                          type: 'success',
                          message: 'Data berhasil dikembalikan ke pengaturan awal.',
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      Ya, Reset Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset Data Awal</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
