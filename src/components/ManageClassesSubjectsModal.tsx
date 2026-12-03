import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { ClassId, ClassInfo, SubjectItem } from '../shared/types';

interface ManageClassesSubjectsModalProps {
  isOpen: boolean;
  initialTab?: 'classes' | 'subjects';
  onClose: () => void;
  classes: ClassInfo[];
  subjects: SubjectItem[];
  onAddClass: (classInfo: ClassInfo) => void;
  onDeleteClass: (classId: ClassId) => void;
  onAddSubject: (subject: SubjectItem) => void;
  onDeleteSubject: (subjectCode: string) => void;
}

const GRADE_ROMAN: Record<7 | 8 | 9, string> = {
  7: 'VII',
  8: 'VIII',
  9: 'IX',
};

export const ManageClassesSubjectsModal: React.FC<ManageClassesSubjectsModalProps> = ({
  isOpen,
  initialTab = 'classes',
  onClose,
  classes,
  subjects,
  onAddClass,
  onDeleteClass,
  onAddSubject,
  onDeleteSubject,
}) => {
  const [tab, setTab] = useState<'classes' | 'subjects'>(initialTab);
  const [grade, setGrade] = useState<7 | 8 | 9>(7);
  const [section, setSection] = useState('I');
  const [classError, setClassError] = useState('');

  const [subjectCode, setSubjectCode] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [subjectError, setSubjectError] = useState('');

  if (!isOpen) return null;

  const handleAddClass = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSection = section.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanSection) {
      setClassError('Masukkan huruf/kode rombel (misal: I atau J).');
      return;
    }
    const id = `${grade}${cleanSection}`;
    if (classes.some((c) => c.id === id)) {
      setClassError(`Kelas ${id} sudah terdaftar.`);
      return;
    }
    setClassError('');
    onAddClass({
      id,
      roman: `${GRADE_ROMAN[grade]}-${cleanSection}`,
      grade,
      section: cleanSection,
    });
    setSection('');
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const code = subjectCode.trim().toUpperCase().replace(/\s+/g, '');
    const name = subjectName.trim();
    if (!code || !name) {
      setSubjectError('Kode dan nama mata pelajaran wajib diisi.');
      return;
    }
    if (subjects.some((s) => s.code === code)) {
      setSubjectError(`Kode mapel ${code} sudah ada.`);
      return;
    }
    setSubjectError('');
    onAddSubject({ code, name });
    setSubjectCode('');
    setSubjectName('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Kelola Kelas & Mata Pelajaran
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perubahan daftar kelas dan mata pelajaran langsung disinkronkan ke seluruh pengguna.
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

        {/* Tabs */}
        <div className="border-b border-slate-100 px-6 py-2.5 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('classes')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'classes'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Daftar Kelas ({classes.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('subjects')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'subjects'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Mata Pelajaran ({subjects.length})
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'classes' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleAddClass}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Tambah Kelas Baru
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <select
                    value={grade}
                    onChange={(e) => setGrade(Number(e.target.value) as 7 | 8 | 9)}
                    aria-label="Jenjang"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value={7}>Kelas 7 (VII)</option>
                    <option value={8}>Kelas 8 (VIII)</option>
                    <option value={9}>Kelas 9 (IX)</option>
                  </select>
                  <input
                    type="text"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    placeholder="Rombel (mis. I, J)"
                    maxLength={3}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </div>
                {classError && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">{classError}</p>
                )}
              </form>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div>
                      <p className="font-mono font-bold text-slate-900 dark:text-white">
                        {cls.roman} ({cls.id})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Kelas {cls.grade}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteClass(cls.id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title={`Hapus kelas ${cls.roman}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <form
                onSubmit={handleAddSubject}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Tambah Mata Pelajaran Baru
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <input
                    type="text"
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    placeholder="Kode (mis. TIK)"
                    maxLength={6}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    placeholder="Nama Mata Pelajaran"
                    className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </div>
                {subjectError && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">{subjectError}</p>
                )}
              </form>

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {subjects.map((subj) => (
                  <div
                    key={subj.code}
                    className="flex items-center justify-between px-3.5 py-2 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-12 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {subj.code}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {subj.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSubject(subj.code)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title={`Hapus mapel ${subj.code}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
