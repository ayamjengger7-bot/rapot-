import React, { useMemo, useState } from 'react';
import { FolderPlus, Layers, Trash2, Users, X } from 'lucide-react';
import { ClassGroup, ClassIdentity } from '../types/gradebook';
import { parseBulkStudentInput } from '../utils/gradeGenerator';

interface ClassGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: ClassGroup[];
  activeGroupId: string;
  currentIdentity: ClassIdentity;
  onSelectGroup: (groupId: string) => void;
  onCreateGroup: (payload: {
    groupName: string;
    identity: ClassIdentity;
    rawStudentsText: string;
    copySubjectsFromCurrent: boolean;
  }) => void;
  onUpdateActiveGroupIdentity: (groupName: string, identity: ClassIdentity) => void;
  onDeleteGroup: (groupId: string) => void;
}

export const ClassGroupModal: React.FC<ClassGroupModalProps> = ({
  isOpen,
  onClose,
  groups,
  activeGroupId,
  currentIdentity,
  onSelectGroup,
  onCreateGroup,
  onUpdateActiveGroupIdentity,
  onDeleteGroup,
}) => {
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];
  const [mode, setMode] = useState<'manage' | 'create'>('manage');

  // Edit active group state
  const [editGroupName, setEditGroupName] = useState(activeGroup?.groupName ?? '');
  const [editIdentity, setEditIdentity] = useState<ClassIdentity>(currentIdentity);

  // Create new group state
  const [newGroupName, setNewGroupName] = useState('');
  const [newSchool, setNewSchool] = useState(currentIdentity.schoolName);
  const [newTeacher, setNewTeacher] = useState('');
  const [newTeacherNip, setNewTeacherNip] = useState('');
  const [newPrincipal, setNewPrincipal] = useState(currentIdentity.principalName ?? '');
  const [newPrincipalNip, setNewPrincipalNip] = useState(currentIdentity.principalNip ?? '');
  const [newClassSem, setNewClassSem] = useState('');
  const [newYear, setNewYear] = useState(currentIdentity.academicYear);
  const [rawStudents, setRawStudents] = useState('');
  const [copySubjects, setCopySubjects] = useState(true);

  const parsedNewStudents = useMemo(
    () => parseBulkStudentInput(rawStudents),
    [rawStudents]
  );

  // Sync edit form whenever active group or modal opens
  React.useEffect(() => {
    if (isOpen && activeGroup) {
      setEditGroupName(activeGroup.groupName);
      setEditIdentity(currentIdentity);
    }
  }, [isOpen, activeGroup, currentIdentity]);

  if (!isOpen) return null;

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateActiveGroupIdentity(
      editGroupName.trim() || editIdentity.classSemester || 'Grup Kelas',
      editIdentity
    );
    onClose();
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const classSem = newClassSem.trim() || newGroupName.trim() || 'Kelas Baru';
    onCreateGroup({
      groupName: newGroupName.trim() || classSem,
      identity: {
        schoolName: newSchool.trim() || currentIdentity.schoolName,
        teacherName: newTeacher.trim() || 'Guru Kelas',
        teacherNip: newTeacherNip.trim(),
        principalName: newPrincipal.trim(),
        principalNip: newPrincipalNip.trim(),
        classSemester: classSem,
        academicYear: newYear.trim() || currentIdentity.academicYear,
      },
      rawStudentsText: rawStudents,
      copySubjectsFromCurrent: copySubjects,
    });
    setNewGroupName('');
    setNewTeacher('');
    setNewTeacherNip('');
    setNewClassSem('');
    setRawStudents('');
    setMode('manage');
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-group-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 id="class-group-modal-title" className="text-base font-semibold text-slate-900">
              Grup Kelas & Identitas Sekolah / Guru / Siswa
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal grup kelas"
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setMode('manage')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              mode === 'manage'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Kelola Grup Aktif ({groups.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'create'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buat Grup Kelas Baru (Guru + Siswa)</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {mode === 'manage' ? (
            <div className="flex flex-col gap-5">
              {/* Group list selector */}
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-2">
                  Daftar Grup / Rombel Kelas Tersimpan
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {groups.map((grp) => {
                    const isActive = grp.id === activeGroupId;
                    return (
                      <div
                        key={grp.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border transition-colors ${
                          isActive
                            ? 'bg-teal-50/70 border-teal-600'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectGroup(grp.id)}
                          className="flex-1 text-left cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-slate-900">
                            {grp.groupName}
                          </div>
                          <div className="text-xs text-slate-600">
                            {grp.identity.teacherName} · {grp.students.length} siswa
                          </div>
                        </button>
                        {groups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteGroup(grp.id)}
                            aria-label={`Hapus grup ${grp.groupName}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Edit active group's complete identity (including NIP & Kepala Sekolah) */}
              <form onSubmit={handleSaveEdit} className="pt-4 border-t border-slate-200 flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Edit Lengkap Identitas Grup Aktif
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="grp-edit-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Grup / Rombel
                    </label>
                    <input
                      id="grp-edit-name"
                      type="text"
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-school" className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Sekolah
                    </label>
                    <input
                      id="grp-edit-school"
                      type="text"
                      value={editIdentity.schoolName}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, schoolName: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-teacher" className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Guru
                    </label>
                    <input
                      id="grp-edit-teacher"
                      type="text"
                      value={editIdentity.teacherName}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, teacherName: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-tnip" className="block text-xs font-medium text-slate-700 mb-1">
                      NIP Guru (Opsional untuk Cetak)
                    </label>
                    <input
                      id="grp-edit-tnip"
                      type="text"
                      placeholder="Contoh: 19880512..."
                      value={editIdentity.teacherNip ?? ''}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, teacherNip: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-principal" className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Kepala Sekolah (Opsional)
                    </label>
                    <input
                      id="grp-edit-principal"
                      type="text"
                      placeholder="Untuk tanda tangan cetak PDF"
                      value={editIdentity.principalName ?? ''}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, principalName: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-pnip" className="block text-xs font-medium text-slate-700 mb-1">
                      NIP Kepala Sekolah (Opsional)
                    </label>
                    <input
                      id="grp-edit-pnip"
                      type="text"
                      value={editIdentity.principalNip ?? ''}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, principalNip: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-class" className="block text-xs font-medium text-slate-700 mb-1">
                      Kelas / Semester
                    </label>
                    <input
                      id="grp-edit-class"
                      type="text"
                      value={editIdentity.classSemester}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, classSemester: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="grp-edit-year" className="block text-xs font-medium text-slate-700 mb-1">
                      Tahun Pelajaran
                    </label>
                    <input
                      id="grp-edit-year"
                      type="text"
                      value={editIdentity.academicYear}
                      onChange={(e) =>
                        setEditIdentity({ ...editIdentity, academicYear: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                    />
                  </div>
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    Simpan Identitas Grup
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
              <p className="text-xs text-slate-600">
                Buat grup kelas/rombel baru sekaligus memasukkan identitas guru, sekolah, dan daftar siswanya dalam satu formulir.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-grp-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Grup / Rombel
                  </label>
                  <input
                    id="new-grp-name"
                    type="text"
                    required
                    placeholder="Contoh: Kelas 5B / Semester 1"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-school" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Sekolah
                  </label>
                  <input
                    id="new-grp-school"
                    type="text"
                    value={newSchool}
                    onChange={(e) => setNewSchool(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-teacher" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Guru Kelas / Mapel
                  </label>
                  <input
                    id="new-grp-teacher"
                    type="text"
                    required
                    placeholder="Contoh: Latif Al Ahmasi, S.Pd."
                    value={newTeacher}
                    onChange={(e) => setNewTeacher(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-tnip" className="block text-xs font-medium text-slate-700 mb-1">
                    NIP Guru (Opsional)
                  </label>
                  <input
                    id="new-grp-tnip"
                    type="text"
                    value={newTeacherNip}
                    onChange={(e) => setNewTeacherNip(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-principal" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Kepala Sekolah (Opsional)
                  </label>
                  <input
                    id="new-grp-principal"
                    type="text"
                    value={newPrincipal}
                    onChange={(e) => setNewPrincipal(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-pnip" className="block text-xs font-medium text-slate-700 mb-1">
                    NIP Kepala Sekolah (Opsional)
                  </label>
                  <input
                    id="new-grp-pnip"
                    type="text"
                    value={newPrincipalNip}
                    onChange={(e) => setNewPrincipalNip(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-class" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelas / Semester
                  </label>
                  <input
                    id="new-grp-class"
                    type="text"
                    placeholder="Contoh: Kelas 5B / Semester 1"
                    value={newClassSem}
                    onChange={(e) => setNewClassSem(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-grp-year" className="block text-xs font-medium text-slate-700 mb-1">
                    Tahun Pelajaran
                  </label>
                  <input
                    id="new-grp-year"
                    type="text"
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="new-grp-students" className="block text-xs font-medium text-slate-700">
                    Daftar Siswa Grup Ini (Satu per baris, opsional + Tab Ranking)
                  </label>
                  <span className="text-xs text-slate-500 font-mono-num inline-flex items-center gap-1">
                    <Users className="w-3 h-3" aria-hidden="true" />
                    {parsedNewStudents.length} siswa terdeteksi
                  </span>
                </div>
                <textarea
                  id="new-grp-students"
                  rows={5}
                  value={rawStudents}
                  onChange={(e) => setRawStudents(e.target.value)}
                  placeholder={'Tempel daftar nama siswa dari Excel/Word...\n1. Andi Wijaya\n2. Bela Saputri'}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-600"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copySubjects}
                  onChange={(e) => setCopySubjects(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>Salin struktur mata pelajaran & kolom dari grup saat ini</span>
              </label>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  Simpan & Buka Grup Kelas
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
