import React, { useMemo, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import { parseBulkStudentInput } from '../utils/gradeGenerator';

interface BulkPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmImport: (
    entries: Array<{ name: string; targetRank?: number }>,
    mode: 'append' | 'replace'
  ) => void;
}

export const BulkPasteModal: React.FC<BulkPasteModalProps> = ({
  isOpen,
  onClose,
  onConfirmImport,
}) => {
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>('append');

  const parsedEntries = useMemo(() => parseBulkStudentInput(rawText), [rawText]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedEntries.length === 0) return;
    onConfirmImport(parsedEntries, mode);
    setRawText('');
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-paste-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 id="bulk-paste-title" className="text-base font-semibold text-slate-900">
              Paste Massal Daftar Siswa
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal paste massal"
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Salin dan tempel daftar nama siswa dari Excel atau Word (satu siswa per baris). Anda juga dapat menyertakan kolom ranking yang dipisahkan tab dari Excel (contoh:{' '}
            <span className="font-mono-num bg-slate-100 px-1 py-0.5 rounded">
              Ahmad Fauzi [Tab] 1
            </span>
            ).
          </p>

          <div>
            <label
              htmlFor="bulk-student-textarea"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Daftar Nama Siswa
            </label>
            <textarea
              id="bulk-student-textarea"
              rows={8}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'Contoh:\n1. Ahmad Fauzi\n2. Siti Nurhaliza\n3. Budi Santoso'}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="paste-mode"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                  className="accent-teal-700"
                />
                <span>Tambahkan ke daftar</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="paste-mode"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  className="accent-teal-700"
                />
                <span>Ganti seluruh daftar siswa</span>
              </label>
            </div>

            <span className="text-xs text-slate-600 font-mono-num">
              Terdeteksi: <strong className="text-slate-900">{parsedEntries.length}</strong> siswa
            </span>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={parsedEntries.length === 0}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg cursor-pointer"
            >
              Masukkan {parsedEntries.length > 0 ? `${parsedEntries.length} Siswa` : 'Siswa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
