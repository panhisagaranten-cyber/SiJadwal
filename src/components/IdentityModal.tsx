import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ClassId, ClassInfo, Teacher, UserIdentity, UserRole } from '../shared/types';

interface IdentityModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserIdentity;
  teachers: Teacher[];
  classes: ClassInfo[];
  onSave: (next: UserIdentity) => void;
}

export const IdentityModal: React.FC<IdentityModalProps> = ({
  isOpen,
  onClose,
  user,
  teachers,
  classes,
  onSave,
}) => {
  const [role, setRole] = useState<UserRole>(user.role);
  const [teacherCode, setTeacherCode] = useState<string>(user.teacherCode ?? '24');
  const [classId, setClassId] = useState<ClassId>(user.classId ?? classes[0]?.id ?? '8D');
  const [customName, setCustomName] = useState<string>(user.name);

  if (!isOpen) return null;

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    if (nextRole === 'teacher') {
      const t = teachers.find((item) => item.code === teacherCode);
      if (t) setCustomName(t.name);
    } else if (nextRole === 'admin') {
      setCustomName('Waka Kurikulum');
    } else if (nextRole === 'piket') {
      setCustomName('Guru Piket Harian');
    } else if (nextRole === 'student') {
      const c = classes.find((cls) => cls.id === classId);
      setCustomName(`Wali / Ketua Kelas ${c?.roman ?? classId}`);
    }
  };

  const handleTeacherSelect = (code: string) => {
    setTeacherCode(code);
    const t = teachers.find((item) => item.code === code);
    if (t) setCustomName(t.name);
  };

  const handleClassSelect = (cid: ClassId) => {
    setClassId(cid);
    const c = classes.find((cls) => cls.id === cid);
    setCustomName(`Wali / Ketua Kelas ${c?.roman ?? cid}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      clientId: user.clientId,
      role,
      name: customName.trim() || 'Pengguna Sekolah',
      teacherCode: role === 'teacher' ? teacherCode : undefined,
      classId: role === 'student' ? classId : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Profil & Peran Pengguna
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menyesuaikan pengingat otomatis dan identitas kolaborasi real-time.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Pilih Peran Aktif
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'teacher', label: 'Guru Mapel' },
                  { id: 'admin', label: 'Waka Kurikulum' },
                  { id: 'piket', label: 'Guru Piket' },
                  { id: 'student', label: 'Siswa / Kelas' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleRoleChange(item.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    role === item.id
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {role === 'teacher' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Guru
              </label>
              <select
                value={teacherCode}
                onChange={(e) => handleTeacherSelect(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {teachers.map((t) => (
                  <option key={t.code} value={t.code}>
                    [{t.code}] {t.name} — {t.subjectName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {role === 'student' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Kelas
              </label>
              <select
                value={classId}
                onChange={(e) => handleClassSelect(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.roman}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nama Tampilan Kolaborasi
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Simpan Identitas
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
