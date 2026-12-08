import React, { useState } from 'react';
import { BookOpen, Check, LayoutGrid, Pencil, Plus, Trash2, X } from 'lucide-react';
import { SubjectData } from '../types/gradebook';

interface SubjectTabsProps {
  subjects: SubjectData[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onAddSubject: (name: string) => void;
  onRenameSubject: (subjectId: string, newName: string) => void;
  onDeleteSubject: (subjectId: string) => void;
}

export const SubjectTabs: React.FC<SubjectTabsProps> = ({
  subjects,
  activeTabId,
  onSelectTab,
  onAddSubject,
  onRenameSubject,
  onDeleteSubject,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddSubject(trimmed);
    setNewName('');
    setIsAdding(false);
  };

  const startRename = (subject: SubjectData) => {
    setEditingId(subject.id);
    setEditValue(subject.name);
    setConfirmDeleteId(null);
  };

  const commitRename = (subjectId: string) => {
    const trimmed = editValue.trim();
    if (trimmed) {
      onRenameSubject(subjectId, trimmed);
    }
    setEditingId(null);
  };

  return (
    <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="Tab Mata Pelajaran"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 table-scroll flex-1 min-w-0"
      >
        {subjects.map((subject) => {
          const isActive = activeTabId === subject.id;
          const isEditing = editingId === subject.id;
          const isConfirmingDelete = confirmDeleteId === subject.id;

          if (isEditing) {
            return (
              <div
                key={subject.id}
                className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-teal-600 rounded-lg shrink-0"
              >
                <input
                  type="text"
                  aria-label={`Ubah nama mata pelajaran ${subject.name}`}
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(subject.id);
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  autoFocus
                  className="w-32 px-1.5 py-0.5 text-sm text-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => commitRename(subject.id)}
                  aria-label="Simpan nama mata pelajaran"
                  className="p-1 text-teal-700 hover:bg-teal-50 rounded cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  aria-label="Batal ubah nama"
                  className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          if (isConfirmingDelete) {
            return (
              <div
                key={subject.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 shrink-0 whitespace-nowrap"
              >
                <span>Hapus {subject.name}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteSubject(subject.id);
                    setConfirmDeleteId(null);
                  }}
                  className="px-2 py-0.5 bg-red-600 text-white rounded font-medium hover:bg-red-700 cursor-pointer"
                >
                  Ya
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2 py-0.5 bg-white border border-slate-200 text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            );
          }

          return (
            <div
              key={subject.id}
              className={`inline-flex items-center rounded-lg border transition-colors shrink-0 ${
                isActive
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(subject.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                <span>{subject.name}</span>
              </button>

              {isActive && (
                <div className="flex items-center pr-1.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => startRename(subject)}
                    aria-label={`Ubah nama mapel ${subject.name}`}
                    title="Ubah nama mata pelajaran"
                    className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  {subjects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(subject.id)}
                      aria-label={`Hapus mapel ${subject.name}`}
                      title="Hapus mata pelajaran"
                      className="p-1 text-slate-300 hover:text-red-300 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {isAdding ? (
          <form
            onSubmit={handleAddSubmit}
            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-teal-600 rounded-lg shrink-0"
          >
            <input
              type="text"
              aria-label="Nama mata pelajaran baru"
              placeholder="Nama mapel..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsAdding(false);
                  setNewName('');
                }
              }}
              autoFocus
              className="w-36 px-1.5 py-0.5 text-sm text-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Simpan mata pelajaran baru"
              className="px-2 py-1 text-xs font-semibold bg-teal-700 text-white rounded hover:bg-teal-800 cursor-pointer whitespace-nowrap"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setNewName('');
              }}
              aria-label="Batal tambah mata pelajaran"
              className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs sm:text-sm font-medium text-teal-700 bg-white border border-dashed border-teal-300 hover:border-teal-600 hover:bg-teal-50/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tambah Mapel</span>
          </button>
        )}
      </div>

      {/* Pinned outside horizontal scroll so Leger is always 1-click reachable on desktop and mobile */}
      <div className="shrink-0">
        <button
          type="button"
          role="tab"
          aria-selected={activeTabId === 'leger'}
          onClick={() => onSelectTab('leger')}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTabId === 'leger'
              ? 'bg-teal-700 border-teal-700 text-white'
              : 'bg-white border-slate-200 text-slate-800 hover:border-teal-600 hover:text-teal-800'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Rekap Leger Keseluruhan</span>
        </button>
      </div>
    </div>
  );
};
