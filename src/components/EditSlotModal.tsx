import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Lock, Trash2, X } from 'lucide-react';
import { DAY_LABELS } from '../shared/seedData';
import { getDaySlots, isPbmSlot } from '../shared/scheduleUtils';
import type {
  ClassId,
  ClassInfo,
  DailyScheduleConfig,
  DayName,
  ScheduleGrid,
  ScheduleSlot,
  SubjectItem,
  Teacher,
} from '../shared/types';

interface EditSlotModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: DayName;
  period: number;
  classId: ClassId;
  currentSlot: ScheduleSlot | null;
  teachers: Teacher[];
  classes: ClassInfo[];
  subjects: SubjectItem[];
  grid: ScheduleGrid;
  dailyTimeSlots?: DailyScheduleConfig;
  lockedTeacherCodes?: string[];
  onSave: (day: DayName, period: number, classId: ClassId, slot: ScheduleSlot | null) => void;
}

export const EditSlotModal: React.FC<EditSlotModalProps> = ({
  isOpen,
  onClose,
  day,
  period,
  classId,
  currentSlot,
  teachers,
  classes,
  subjects,
  grid,
  dailyTimeSlots,
  lockedTeacherCodes,
  onSave,
}) => {
  const [teacherCode, setTeacherCode] = useState<string>(currentSlot?.teacherCode ?? '');
  const [subjectCode, setSubjectCode] = useState<string>(currentSlot?.subjectCode ?? '');
  const [note, setNote] = useState<string>(currentSlot?.note ?? '');

  useEffect(() => {
    setTeacherCode(currentSlot?.teacherCode ?? '');
    setSubjectCode(currentSlot?.subjectCode ?? '');
    setNote(currentSlot?.note ?? '');
  }, [currentSlot, day, period, classId]);

  const classInfo = useMemo(() => classes.find((c) => c.id === classId), [classes, classId]);
  const periodInfo = useMemo(
    () => getDaySlots(day, dailyTimeSlots).find((p) => isPbmSlot(p) && p.period === period),
    [day, dailyTimeSlots, period]
  );

  const conflictingClasses = useMemo(() => {
    if (!teacherCode) return [];
    const row = grid[day]?.[period];
    if (!row) return [];
    return classes
      .filter((c) => c.id !== classId && row[c.id]?.teacherCode === teacherCode)
      .map((c) => c.roman);
  }, [teacherCode, grid, day, period, classId, classes]);

  if (!isOpen) return null;

  const handleTeacherChange = (nextCode: string) => {
    setTeacherCode(nextCode);
    const t = teachers.find((item) => item.code === nextCode);
    if (t && t.subjectCode && t.subjectCode !== '-') {
      setSubjectCode(t.subjectCode);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherCode) {
      onSave(day, period, classId, null);
    } else {
      onSave(day, period, classId, {
        teacherCode,
        subjectCode: subjectCode.trim().toUpperCase() || '-',
        note: note.trim() || undefined,
      });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Ubah Slot Jadwal
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {DAY_LABELS[day]} · Jam Ke-{period} ({periodInfo?.time}) · Kelas{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {classInfo?.roman ?? classId}
              </span>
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
              Guru Pengampu
            </label>
            <select
              value={teacherCode}
              onChange={(e) => handleTeacherChange(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">— Kosongkan Slot —</option>
              {teachers.map((t) => (
                <option key={t.code} value={t.code}>
                  [{t.code}] {t.name} ({t.subjectCode})
                </option>
              ))}
            </select>
          </div>

          {conflictingClasses.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div>
                <p className="font-semibold">Bentrok Jadwal Terdeteksi</p>
                <p className="mt-0.5">
                  Guru kode <span className="font-mono font-semibold">{teacherCode}</span> sudah
                  mengajar di kelas{' '}
                  <span className="font-semibold">{conflictingClasses.join(', ')}</span> pada jam
                  yang sama.
                </p>
              </div>
            </div>
          )}

          {((teacherCode && lockedTeacherCodes?.includes(teacherCode)) ||
            (currentSlot?.teacherCode &&
              lockedTeacherCodes?.includes(currentSlot.teacherCode))) && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Jadwal Guru Terkunci</p>
                <p className="mt-0.5">
                  Guru terkait saat ini dikunci agar tidak digeser oleh fitur perbaikan otomatis.
                  Perubahan manual tetap diperbolehkan.
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Mata Pelajaran
            </label>
            <select
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              disabled={!teacherCode}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:disabled:bg-slate-800/50"
            >
              <option value="">Pilih Mata Pelajaran</option>
              {subjects.map((s) => (
                <option key={s.code} value={s.code}>
                  [{s.code}] {s.name}
                </option>
              ))}
              {subjectCode && !subjects.some((s) => s.code === subjectCode) && (
                <option value={subjectCode}>{subjectCode}</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Catatan / Keterangan (Opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Misal: Guru pengganti sementara"
              maxLength={80}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => {
                onSave(day, period, classId, null);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Kosongkan
            </button>

            <div className="flex items-center gap-2">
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
                Simpan & Sinkronkan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
