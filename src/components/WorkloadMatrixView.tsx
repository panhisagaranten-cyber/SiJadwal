import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  FileSpreadsheet,
  FolderCog,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  exportTeachersToExcel,
  exportWorkloadsToExcel,
  parseTeachersFromExcel,
  parseWorkloadsFromExcel,
} from '../lib/excelSchedule';
import { DAY_LABELS, DAYS, getPiketDisplayText } from '../shared/seedData';
import {
  computeClassLearningLoad,
  computeWorkloadMatrix,
  detectBlockViolations,
} from '../shared/scheduleUtils';
import type {
  ClassId,
  ClassInfo,
  DayName,
  ScheduleState,
  SubjectItem,
  Teacher,
} from '../shared/types';
import { ManageClassesSubjectsModal } from './ManageClassesSubjectsModal';

interface WorkloadMatrixViewProps {
  state: ScheduleState;
  onSelectTeacherCard: (teacherCode: string) => void;
  onUpdatePiket: (day: DayName, petugas: string) => void;
  onUpdateTeacher: (teacher: Teacher) => void;
  onDeleteTeacher: (teacherCode: string) => void;
  onToggleTeachersLock: (teacherCodes: string[], locked: boolean, summary?: string) => void;
  onImportTeachers: (input: {
    teachers: Teacher[];
    subjectsToAdd?: SubjectItem[];
    workloadTotals?: Record<string, number>;
    summary?: string;
  }) => Promise<void> | void;
  onUpdateWorkloadTarget: (teacherCode: string, classId: ClassId, targetHours: number) => void;
  onImportWorkloads: (input: {
    workloadsByTeacher: Record<string, Record<ClassId, number>>;
    summary?: string;
  }) => Promise<void> | void;
  onUpdateClassLearningTarget: (classId: ClassId, targetHours: number) => void;
  onAutoRepairWorkload: () => void;
  onAddClass: (classInfo: ClassInfo) => void;
  onDeleteClass: (classId: ClassId) => void;
  onAddSubject: (subject: SubjectItem) => void;
  onDeleteSubject: (subjectCode: string) => void;
}

export const WorkloadMatrixView: React.FC<WorkloadMatrixViewProps> = ({
  state,
  onSelectTeacherCard,
  onUpdatePiket,
  onUpdateTeacher,
  onDeleteTeacher,
  onToggleTeachersLock,
  onImportTeachers,
  onUpdateWorkloadTarget,
  onImportWorkloads,
  onUpdateClassLearningTarget,
  onAutoRepairWorkload,
  onAddClass,
  onDeleteClass,
  onAddSubject,
  onDeleteSubject,
}) => {
  const [subTab, setSubTab] = useState<'workload' | 'classload' | 'piket' | 'teachers'>(
    'workload'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyMismatch, setOnlyMismatch] = useState(false);

  const [editingCell, setEditingCell] = useState<{
    teacherCode: string;
    classId: ClassId;
  } | null>(null);
  const [editingCellValue, setEditingCellValue] = useState<string>('0');

  const [editingClassLearningId, setEditingClassLearningId] = useState<ClassId | null>(null);
  const [editingClassLearningValue, setEditingClassLearningValue] = useState<string>('42');

  const [editingPiketDay, setEditingPiketDay] = useState<DayName | null>(null);
  const [piketPetugas, setPiketPetugas] = useState('');

  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [confirmDeleteTeacherCode, setConfirmDeleteTeacherCode] = useState<string | null>(null);
  const [teacherStatus, setTeacherStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [workloadImportStatus, setWorkloadImportStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const teacherExcelInputRef = useRef<HTMLInputElement | null>(null);
  const workloadExcelInputRef = useRef<HTMLInputElement | null>(null);
  const [manageModalOpen, setManageModalOpen] = useState(false);

  const lockedTeacherSet = useMemo(
    () => new Set(state.lockedTeacherCodes ?? []),
    [state.lockedTeacherCodes]
  );

  const sortedClasses = useMemo(() => {
    return [...state.classes].sort((a, b) => {
      if (a.grade !== b.grade) return a.grade - b.grade;
      return a.section.localeCompare(b.section);
    });
  }, [state.classes]);

  const gradeGroups = useMemo(() => {
    const grades: Array<{
      grade: 7 | 8 | 9;
      colSpan: number;
    }> = [];

    for (const g of [7, 8, 9] as const) {
      const inGrade = sortedClasses.filter((c) => c.grade === g);
      if (inGrade.length === 0) continue;
      grades.push({ grade: g, colSpan: inGrade.length });
    }
    return grades;
  }, [sortedClasses]);

  const workloadRows = useMemo(
    () =>
      computeWorkloadMatrix(
        state.grid,
        state.teachers,
        sortedClasses,
        state.targetClassWorkloads,
        state.dailyTimeSlots,
        state.holidays
      ),
    [
      state.grid,
      state.teachers,
      sortedClasses,
      state.targetClassWorkloads,
      state.dailyTimeSlots,
      state.holidays,
    ]
  );

  const blockViolations = useMemo(
    () =>
      detectBlockViolations(
        state.grid,
        state.teachers,
        sortedClasses,
        state.targetClassWorkloads,
        state.dailyTimeSlots,
        state.holidays
      ),
    [
      state.grid,
      state.teachers,
      sortedClasses,
      state.targetClassWorkloads,
      state.dailyTimeSlots,
      state.holidays,
    ]
  );

  const blockViolationMap = useMemo(() => {
    const map = new Map<string, (typeof blockViolations)[number]>();
    for (const v of blockViolations) {
      map.set(`${v.teacherCode}-${v.classId}`, v);
    }
    return map;
  }, [blockViolations]);

  const teacherBlockIssueCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of blockViolations) {
      counts.set(v.teacherCode, (counts.get(v.teacherCode) ?? 0) + 1);
    }
    return counts;
  }, [blockViolations]);

  const classLearningRows = useMemo(
    () =>
      computeClassLearningLoad(
        state.grid,
        sortedClasses,
        state.targetClassWorkloads,
        state.targetClassLearningHours,
        state.dailyTimeSlots,
        state.holidays
      ),
    [
      state.grid,
      sortedClasses,
      state.targetClassWorkloads,
      state.targetClassLearningHours,
      state.dailyTimeSlots,
      state.holidays,
    ]
  );

  const underloadedClasses = useMemo(
    () => classLearningRows.filter((r) => r.isUnderloaded),
    [classLearningRows]
  );

  const mismatchCount = useMemo(
    () => workloadRows.filter((r) => r.isMismatch).length,
    [workloadRows]
  );

  const issueTeacherCount = useMemo(
    () =>
      workloadRows.filter(
        (r) => r.isMismatch || (teacherBlockIssueCount.get(r.teacher.code) ?? 0) > 0
      ).length,
    [workloadRows, teacherBlockIssueCount]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workloadRows.filter((r) => {
      const hasBlockIssue = (teacherBlockIssueCount.get(r.teacher.code) ?? 0) > 0;
      if (onlyMismatch && !r.isMismatch && !hasBlockIssue) return false;
      if (!q) return true;
      return (
        r.teacher.code.toLowerCase().includes(q) ||
        r.teacher.name.toLowerCase().includes(q) ||
        r.teacher.subjectCode.toLowerCase().includes(q) ||
        r.teacher.subjectName.toLowerCase().includes(q)
      );
    });
  }, [workloadRows, searchQuery, onlyMismatch, teacherBlockIssueCount]);

  const totalWeeklyHours = useMemo(
    () => workloadRows.reduce((sum, r) => sum + r.totalHours, 0),
    [workloadRows]
  );

  const totalTargetHours = useMemo(
    () => workloadRows.reduce((sum, r) => sum + r.targetHours, 0),
    [workloadRows]
  );

  const classTargetTotals = useMemo(() => {
    const totals: Record<ClassId, number> = {};
    for (const cls of sortedClasses) {
      totals[cls.id] = workloadRows.reduce((sum, r) => sum + (r.targetByClass[cls.id] ?? 0), 0);
    }
    return totals;
  }, [sortedClasses, workloadRows]);

  const startEditCell = (teacherCode: string, classId: ClassId, currentTarget: number) => {
    setEditingCell({ teacherCode, classId });
    setEditingCellValue(String(currentTarget));
  };

  const commitEditCell = (teacherCode: string, classId: ClassId, previousTarget: number) => {
    const parsed = Math.max(0, Math.min(24, Math.floor(Number(editingCellValue) || 0)));
    setEditingCell(null);
    if (parsed !== previousTarget) {
      onUpdateWorkloadTarget(teacherCode, classId, parsed);
    }
  };

  const startEditClassLearning = (classId: ClassId, currentTarget: number) => {
    setEditingClassLearningId(classId);
    setEditingClassLearningValue(String(currentTarget));
  };

  const commitEditClassLearning = (classId: ClassId, previousTarget: number) => {
    const parsed = Math.max(0, Math.min(48, Math.floor(Number(editingClassLearningValue) || 0)));
    setEditingClassLearningId(null);
    if (parsed !== previousTarget) {
      onUpdateClassLearningTarget(classId, parsed);
    }
  };

  const startEditPiket = (day: DayName, petugas: string) => {
    setEditingPiketDay(day);
    setPiketPetugas(petugas);
  };

  const saveEditPiket = (day: DayName) => {
    onUpdatePiket(day, piketPetugas.trim());
    setEditingPiketDay(null);
  };

  const handleSaveTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) return;
    onUpdateTeacher({
      ...editingTeacher,
      code: editingTeacher.code.trim().padStart(2, '0'),
      subjectCode: editingTeacher.subjectCode.trim().toUpperCase(),
    });
    setEditingTeacher(null);
  };

  const handleImportTeachersExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseTeachersFromExcel(file, state);
      await onImportTeachers({
        teachers: parsed.teachers,
        subjectsToAdd: parsed.subjectsToAdd,
        workloadTotals: parsed.workloadTotals,
        summary: `Impor Excel Guru (${file.name}): ${parsed.matchedRows} guru`,
      });
      setTeacherStatus({
        type: 'ok',
        text: `Berhasil mengimpor ${parsed.matchedRows} data guru dari ${file.name}${
          parsed.subjectsToAdd.length > 0
            ? ` (+${parsed.subjectsToAdd.length} mapel baru)`
            : ''
        }.`,
      });
    } catch (err) {
      setTeacherStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel data guru.',
      });
    }
  };

  const handleExportTeachersExcel = () => {
    exportTeachersToExcel(state);
    setTeacherStatus({
      type: 'ok',
      text: `Data ${state.teachers.length} guru berhasil diekspor ke file Excel.`,
    });
  };

  const handleImportWorkloadsExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseWorkloadsFromExcel(file, state);
      await onImportWorkloads({
        workloadsByTeacher: parsed.workloadsByTeacher,
        summary: `Impor Excel Beban (${file.name}): ${parsed.matchedTeachers} guru, ${parsed.matchedCells} sel kelas`,
      });
      setWorkloadImportStatus({
        type: 'ok',
        text: `Berhasil mengimpor beban mengajar ${parsed.matchedTeachers} guru (${parsed.classColumnsCount} kolom kelas, ${parsed.matchedCells} sel) dari ${file.name}${
          parsed.skippedRows > 0 ? ` · ${parsed.skippedRows} baris dilewati` : ''
        }.`,
      });
    } catch (err) {
      setWorkloadImportStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel beban mengajar.',
      });
    }
  };

  const handleExportWorkloadsExcel = () => {
    exportWorkloadsToExcel(state);
    setWorkloadImportStatus({
      type: 'ok',
      text: `Matriks beban mengajar ${state.teachers.length} guru (${state.classes.length} kelas) berhasil diekspor ke Excel.`,
    });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Rekap Beban Mengajar, Beban Belajar Kelas & Master Mapel
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Akumulasi Target Guru:{' '}
              <span className="font-mono font-semibold tabular-nums">{totalTargetHours}</span> jam ·
              Jadwal Induk:{' '}
              <span className="font-mono font-semibold tabular-nums">{totalWeeklyHours}</span> jam ·
              Susunan Blok:{' '}
              <span className="font-mono font-semibold tabular-nums">
                {blockViolations.length}
              </span>{' '}
              perlu dirapikan · Guru Terkunci:{' '}
              <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {lockedTeacherSet.size}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setSubTab('workload')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'workload'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Matriks Jam (JML)
              </button>
              <button
                type="button"
                onClick={() => setSubTab('classload')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'classload'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <span>Beban Belajar Kelas</span>
                {underloadedClasses.length > 0 && (
                  <span className="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    ({underloadedClasses.length})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSubTab('piket')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'piket'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Guru Piket Harian
              </button>
              <button
                type="button"
                onClick={() => setSubTab('teachers')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'teachers'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Data Guru ({state.teachers.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setManageModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FolderCog className="h-3.5 w-3.5" />
              Kelola Kelas & Mapel
            </button>
          </div>
        </div>

        {/* Teacher Workload & Block Rules Auto-Repair Banner */}
        {(mismatchCount > 0 || blockViolations.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p>
                  <strong>Audit Beban & Blok Jam:</strong>{' '}
                  {mismatchCount > 0
                    ? `${mismatchCount} guru memiliki selisih jam terhadap Jadwal Induk`
                    : 'Total jam guru sesuai target'}
                  {blockViolations.length > 0 &&
                    ` · ${blockViolations.length} blok mengajar terpisah dari aturan baris`}
                  .
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300/90">
                  Aturan blok otomatis: 2 jam → 1 baris (2), 3 jam → 1 baris (3), 5 jam → 2 baris
                  (2 &amp; 3), 6 jam → 3 baris (2, 2 &amp; 2).
                  {lockedTeacherSet.size > 0 &&
                    ` · ${lockedTeacherSet.size} guru terkunci tidak akan digeser otomatis.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {subTab === 'workload' && (
                <button
                  type="button"
                  onClick={() => setOnlyMismatch((v) => !v)}
                  className="rounded-md border border-amber-400 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  {onlyMismatch ? 'Tampilkan Semua Guru' : `Filter Bermasalah (${issueTeacherCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={onAutoRepairWorkload}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Perbaiki Jadwal Otomatis
              </button>
            </div>
          </div>
        )}

        {/* Underloaded Class Learning Warning Banner */}
        {underloadedClasses.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <strong>Peringatan Beban Pembelajaran Kelas:</strong> {underloadedClasses.length}{' '}
                kelas kekurangan jam pembelajaran mingguan (
                {underloadedClasses
                  .slice(0, 4)
                  .map((c) => `${c.classInfo.id}: kurang ${c.deficitHours} jam`)
                  .join(', ')}
                {underloadedClasses.length > 4
                  ? `, +${underloadedClasses.length - 4} kelas lainnya`
                  : ''}
                ).
              </div>
            </div>
            {subTab !== 'classload' && (
              <button
                type="button"
                onClick={() => setSubTab('classload')}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-200"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                Lihat Beban Belajar Kelas
              </button>
            )}
          </div>
        )}

        {(subTab === 'workload' || subTab === 'teachers') && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode guru, nama, atau mata pelajaran..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {subTab === 'workload' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={workloadExcelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleImportWorkloadsExcel(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => workloadExcelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  title="Impor beban mengajar per kelas dari file Excel (kolom KODE GURU & kolom kelas seperti 7A, 7B, dst.)"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Impor Excel Beban
                </button>
                <button
                  type="button"
                  onClick={handleExportWorkloadsExcel}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  title="Unduh matriks beban mengajar saat ini sebagai file/template Excel"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Ekspor Excel Beban
                </button>
                {lockedTeacherSet.size > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleTeachersLock(
                        Array.from(lockedTeacherSet),
                        false,
                        `Membuka kunci ${lockedTeacherSet.size} guru`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300 whitespace-nowrap shrink-0"
                  >
                    <Unlock className="h-3 w-3" />
                    Buka Semua Kunci ({lockedTeacherSet.size})
                  </button>
                )}
              </div>
            )}

            {subTab === 'teachers' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={teacherExcelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleImportTeachersExcel(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => teacherExcelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Impor Excel Guru
                </button>
                <button
                  type="button"
                  onClick={handleExportTeachersExcel}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Ekspor Excel Guru
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingTeacher({
                      code: String(state.teachers.length).padStart(2, '0'),
                      name: '',
                      shortName: '',
                      subjectCode: state.subjects[0]?.code ?? '',
                      subjectName: state.subjects[0]?.name ?? '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Guru
                </button>
              </div>
            )}
          </div>
        )}

        {subTab === 'workload' && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Klik sel kelas untuk edit beban per kelas, atau gunakan <strong>Impor / Ekspor Excel Beban</strong> (kolom <span className="font-mono">KODE GURU</span> + kolom kelas <span className="font-mono">7A, 7B, ...</span>).
            </span>
          </div>
        )}

        {subTab === 'workload' && workloadImportStatus && (
          <div
            className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
              workloadImportStatus.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {workloadImportStatus.text}
          </div>
        )}

        {subTab === 'teachers' && teacherStatus && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              teacherStatus.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {teacherStatus.text}
          </div>
        )}
      </section>

      {subTab === 'workload' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 w-12 border border-slate-200 bg-slate-100 px-2 py-2 text-center font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    KODE
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-12 z-20 min-w-[200px] border border-slate-200 bg-slate-100 px-2.5 py-2 text-left font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    NAMA GURU
                  </th>
                  <th
                    rowSpan={2}
                    className="w-16 border border-slate-200 px-2 py-2 text-center font-semibold dark:border-slate-700"
                  >
                    MAPEL
                  </th>
                  <th
                    rowSpan={2}
                    className="min-w-[130px] border border-slate-200 px-2 py-2 text-left font-semibold dark:border-slate-700"
                  >
                    MATA PELAJARAN
                  </th>
                  {gradeGroups.map((g) => (
                    <th
                      key={g.grade}
                      colSpan={g.colSpan}
                      className="border border-slate-200 bg-slate-100 px-2 py-1 text-center text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800"
                    >
                      KELAS {g.grade}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    title="Akumulasi otomatis beban mengajar seluruh kelas"
                    className="w-16 border border-slate-200 bg-emerald-50 px-2 py-2 text-center font-mono font-bold text-emerald-900 dark:border-slate-700 dark:bg-emerald-950 dark:text-emerald-200"
                  >
                    JML
                  </th>
                  <th
                    rowSpan={2}
                    title="Total jam terjadwal pada Jadwal Induk"
                    className="w-16 border border-slate-200 bg-slate-100 px-2 py-2 text-center font-mono font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    INDUK
                  </th>
                  <th
                    rowSpan={2}
                    title="Kunci jadwal guru agar tidak digeser saat perbaikan otomatis"
                    className="w-24 border border-slate-200 bg-slate-100 px-2 py-2 text-center font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    KUNCI
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky right-0 z-20 min-w-[150px] border border-slate-200 bg-slate-100 px-2 py-2 text-center font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    STATUS
                  </th>
                </tr>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                  {sortedClasses.map((c) => (
                    <th
                      key={c.id}
                      title={c.roman}
                      className="w-10 min-w-[38px] border border-slate-200 px-1 py-1 text-center font-mono dark:border-slate-700"
                    >
                      {c.section}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const blockIssues = teacherBlockIssueCount.get(row.teacher.code) ?? 0;
                  const hasAnyIssue = row.isMismatch || blockIssues > 0;
                  const mismatchSummaryText = row.mismatchedClasses
                    .map(
                      (cid) =>
                        `${cid}: target ${row.targetByClass[cid] ?? 0} ≠ induk ${row.byClass[cid] ?? 0}`
                    )
                    .join(', ');

                  return (
                    <tr
                      key={row.teacher.code}
                      className={
                        hasAnyIssue
                          ? 'bg-amber-50/35 hover:bg-amber-50/60 dark:bg-amber-950/15'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="sticky left-0 z-10 border border-slate-200 bg-white px-2 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        {row.teacher.code}
                      </td>
                      <td className="sticky left-12 z-10 border border-slate-200 bg-white px-2.5 py-1.5 text-left dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectTeacherCard(row.teacher.code)}
                            className="truncate font-medium text-slate-900 hover:text-emerald-700 hover:underline dark:text-slate-100 dark:hover:text-emerald-400"
                          >
                            {row.teacher.name}
                          </button>
                          {lockedTeacherSet.has(row.teacher.code) && (
                            <Lock
                              className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400"
                              aria-label="Jadwal Terkunci"
                            />
                          )}
                        </div>
                      </td>
                      <td className="border border-slate-200 px-2 py-1.5 text-center font-mono font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300">
                        {row.teacher.subjectCode}
                      </td>
                      <td className="border border-slate-200 px-2 py-1.5 text-left text-slate-600 dark:border-slate-700 dark:text-slate-400">
                        {row.teacher.subjectName}
                      </td>
                      {sortedClasses.map((c) => {
                        const targetVal = row.targetByClass[c.id] ?? 0;
                        const actualVal = row.byClass[c.id] ?? 0;
                        const isCellMismatch = targetVal !== actualVal;
                        const cellBlockViol = blockViolationMap.get(`${row.teacher.code}-${c.id}`);
                        const isEditingThis =
                          editingCell?.teacherCode === row.teacher.code &&
                          editingCell?.classId === c.id;

                        const cellTooltip = cellBlockViol
                          ? `Kelas ${c.id} · Target: ${targetVal}j (Blok [${cellBlockViol.expectedBlocks.join('+')}]) · Jadwal Induk: ${actualVal}j (Saat ini [${cellBlockViol.actualBlocks.join('+')}]) — Klik untuk edit`
                          : `Kelas ${c.id} · Target: ${targetVal} jam · Jadwal Induk: ${actualVal} jam (Klik untuk edit)`;

                        return (
                          <td
                            key={c.id}
                            className={`border border-slate-200 p-0.5 text-center font-mono tabular-nums dark:border-slate-700 ${
                              isCellMismatch
                                ? 'bg-amber-100/90 ring-1 ring-inset ring-amber-400 dark:bg-amber-950/60 dark:ring-amber-600'
                                : cellBlockViol
                                  ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-300 dark:bg-amber-950/35 dark:ring-amber-700'
                                  : targetVal > 0
                                    ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                                    : ''
                            }`}
                          >
                            {isEditingThis ? (
                              <input
                                type="number"
                                min={0}
                                max={24}
                                value={editingCellValue}
                                onChange={(e) => setEditingCellValue(e.target.value)}
                                onBlur={() =>
                                  commitEditCell(row.teacher.code, c.id, targetVal)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    commitEditCell(row.teacher.code, c.id, targetVal);
                                  } else if (e.key === 'Escape') {
                                    setEditingCell(null);
                                  }
                                }}
                                autoFocus
                                className="w-9 rounded border border-emerald-600 bg-white px-0.5 py-0.5 text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-white"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditCell(row.teacher.code, c.id, targetVal)}
                                title={cellTooltip}
                                className={`flex h-7 w-full flex-col items-center justify-center rounded leading-none transition-colors hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 ${
                                  isCellMismatch
                                    ? 'font-bold text-amber-950 dark:text-amber-200'
                                    : cellBlockViol
                                      ? 'font-bold text-amber-900 dark:text-amber-300'
                                      : targetVal > 0
                                        ? 'font-semibold text-slate-900 dark:text-white'
                                        : 'text-slate-300 hover:text-slate-600 dark:text-slate-700 dark:hover:text-slate-300'
                                }`}
                              >
                                <span>{targetVal > 0 ? targetVal : isCellMismatch ? '0' : ''}</span>
                                {isCellMismatch ? (
                                  <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                                    I:{actualVal}
                                  </span>
                                ) : cellBlockViol ? (
                                  <span className="text-[8px] font-semibold text-amber-700 dark:text-amber-300">
                                    {cellBlockViol.actualBlocks.join('+')}
                                  </span>
                                ) : null}
                              </button>
                            )}
                          </td>
                        );
                      })}
                      <td className="border border-slate-200 bg-emerald-50/70 px-2 py-1.5 text-center font-mono font-bold tabular-nums text-emerald-950 dark:border-slate-700 dark:bg-emerald-950/40 dark:text-emerald-200">
                        {row.targetHours}
                      </td>
                      <td className="border border-slate-200 px-2 py-1.5 text-center font-mono font-bold tabular-nums text-slate-900 dark:border-slate-700 dark:text-white">
                        {row.totalHours}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-1 text-center dark:border-slate-700">
                        {(() => {
                          const isLocked = lockedTeacherSet.has(row.teacher.code);
                          return (
                            <button
                              type="button"
                              onClick={() => onToggleTeachersLock([row.teacher.code], !isLocked)}
                              title={
                                isLocked
                                  ? `Buka kunci jadwal ${row.teacher.name}`
                                  : `Kunci jadwal ${row.teacher.name} agar tidak digeser otomatis`
                              }
                              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                isLocked
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                              }`}
                            >
                              {isLocked ? (
                                <>
                                  <Lock className="h-3 w-3" />
                                  Terkunci
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-3 w-3" />
                                  Kunci
                                </>
                              )}
                            </button>
                          );
                        })()}
                      </td>
                      <td
                        title={
                          hasAnyIssue
                            ? [
                                mismatchSummaryText,
                                blockIssues > 0 ? `${blockIssues} kelas blok terpisah` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : 'Seluruh kelas dan blok jam sesuai'
                        }
                        className="sticky right-0 z-10 border border-slate-200 bg-white px-2 py-1 text-center dark:border-slate-700 dark:bg-slate-900"
                      >
                        {row.isMismatch ? (
                          <div className="flex flex-col items-center justify-center leading-tight">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {row.diffHours !== 0
                                ? `${row.diffHours > 0 ? `+${row.diffHours}` : row.diffHours} jam`
                                : 'Selisih kelas'}
                            </span>
                            {row.mismatchedClasses.length > 0 && (
                              <span className="max-w-[130px] truncate text-[10px] text-amber-700/80 dark:text-amber-300/80">
                                {row.mismatchedClasses.slice(0, 3).join(', ')}
                                {row.mismatchedClasses.length > 3
                                  ? ` +${row.mismatchedClasses.length - 3}`
                                  : ''}
                              </span>
                            )}
                          </div>
                        ) : blockIssues > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {blockIssues} blok terpisah
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            Sesuai
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900 dark:bg-slate-800 dark:text-white">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border border-slate-200 bg-slate-100 px-3 py-2 text-left text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    Jumlah Target Beban Per Kelas
                  </td>
                  {sortedClasses.map((c) => (
                    <td
                      key={c.id}
                      className="border border-slate-200 px-1 py-2 text-center font-mono text-[11px] tabular-nums dark:border-slate-700"
                    >
                      {classTargetTotals[c.id] ?? 0}
                    </td>
                  ))}
                  <td className="border border-slate-200 bg-emerald-100 px-2 py-2 text-center font-mono text-xs tabular-nums text-emerald-950 dark:border-slate-700 dark:bg-emerald-950 dark:text-emerald-200">
                    {totalTargetHours}
                  </td>
                  <td className="border border-slate-200 px-2 py-2 text-center font-mono text-xs tabular-nums dark:border-slate-700">
                    {totalWeeklyHours}
                  </td>
                  <td className="border border-slate-200 bg-slate-100 px-2 py-2 text-center font-mono text-[11px] tabular-nums text-amber-800 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300">
                    {lockedTeacherSet.size} kunci
                  </td>
                  <td className="sticky right-0 z-10 border border-slate-200 bg-slate-100 px-2 py-2 text-center text-[11px] dark:border-slate-700 dark:bg-slate-800">
                    {issueTeacherCount > 0 ? `${issueTeacherCount} perlu cek` : 'Sesuai'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {subTab === 'classload' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Beban Pembelajaran Per Kelas ({sortedClasses.length} Kelas)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik nilai Target Beban Belajar untuk mengubah kebutuhan jam mingguan per kelas.
                Peringatan muncul otomatis bila jam terjadwal di Jadwal Induk kurang dari target.
              </p>
            </div>
            <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
              Kapasitas Slot Mingguan: <strong>{classLearningRows[0]?.maxAvailableHours ?? 0} jam/kelas</strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="px-4 py-2.5 font-semibold">Kelas</th>
                  <th className="px-4 py-2.5 font-semibold">Jenjang</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Target Beban Belajar</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Alokasi Guru (JML)</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Jadwal Induk</th>
                  <th className="px-4 py-2.5 font-semibold">Status Kelengkapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {classLearningRows.map((row) => {
                  const isEditing = editingClassLearningId === row.classInfo.id;
                  const teacherUnderTarget =
                    row.teacherTargetHours < row.targetLearningHours;

                  return (
                    <tr
                      key={row.classInfo.id}
                      className={
                        row.isUnderloaded
                          ? 'bg-rose-50/50 hover:bg-rose-50/80 dark:bg-rose-950/20'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-900 dark:text-white">
                        {row.classInfo.id}{' '}
                        <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                          ({row.classInfo.roman})
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        Kelas {row.classInfo.grade}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={48}
                              value={editingClassLearningValue}
                              onChange={(e) => setEditingClassLearningValue(e.target.value)}
                              onBlur={() =>
                                commitEditClassLearning(
                                  row.classInfo.id,
                                  row.targetLearningHours
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitEditClassLearning(
                                    row.classInfo.id,
                                    row.targetLearningHours
                                  );
                                } else if (e.key === 'Escape') {
                                  setEditingClassLearningId(null);
                                }
                              }}
                              autoFocus
                              className="w-14 rounded border border-emerald-600 bg-white px-1.5 py-0.5 text-center font-mono font-bold text-slate-900 dark:bg-slate-800 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                commitEditClassLearning(
                                  row.classInfo.id,
                                  row.targetLearningHours
                                )
                              }
                              className="rounded bg-emerald-700 p-1 text-white"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              startEditClassLearning(
                                row.classInfo.id,
                                row.targetLearningHours
                              )
                            }
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2.5 py-1 font-mono font-bold tabular-nums text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200"
                          >
                            <span>{row.targetLearningHours} jam</span>
                            <Pencil className="h-2.5 w-2.5 opacity-60" />
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums">
                        <span
                          className={
                            teacherUnderTarget
                              ? 'font-bold text-amber-700 dark:text-amber-400'
                              : 'font-semibold text-slate-800 dark:text-slate-200'
                          }
                        >
                          {row.teacherTargetHours} jam
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {row.actualHours} jam
                      </td>
                      <td className="px-4 py-2.5">
                        {row.isUnderloaded ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Kurang {row.deficitHours} jam pembelajaran
                          </span>
                        ) : row.diffFromTarget > 0 ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Lebih +{row.diffFromTarget} jam dari target
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            Sesuai ({row.actualHours}/{row.targetLearningHours} jam)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'piket' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Daftar Guru Piket Harian (7 Hari)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perubahan petugas piket disinkronkan secara real-time ke seluruh perangkat.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="w-48 px-4 py-2.5 font-semibold">Hari</th>
                  <th className="px-4 py-2.5 font-semibold">Petugas Piket Harian</th>
                  <th className="w-32 px-4 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {DAYS.map((day) => {
                  const entry = state.piket.find((p) => p.day === day);
                  const currentPetugas = getPiketDisplayText(entry);
                  const isHoliday = (state.holidays ?? []).includes(day);
                  const isEditing = editingPiketDay === day;
                  return (
                    <tr
                      key={day}
                      className={isHoliday ? 'bg-amber-50/40 dark:bg-amber-950/15' : undefined}
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {DAY_LABELS[day]}
                        {isHoliday && (
                          <span className="ml-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            (Libur)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={piketPetugas}
                            onChange={(e) => setPiketPetugas(e.target.value)}
                            placeholder="Nama guru piket harian (pisahkan dengan koma)"
                            className="w-full rounded-md border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        ) : (
                          currentPetugas || '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isEditing ? (
                          <button
                            type="button"
                            onClick={() => saveEditPiket(day)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Simpan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditPiket(day, currentPetugas)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                            Ubah
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'teachers' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="px-4 py-2.5 font-semibold">Kode</th>
                  <th className="px-4 py-2.5 font-semibold">Nama Lengkap Guru</th>
                  <th className="px-4 py-2.5 font-semibold">Nama Panggilan</th>
                  <th className="px-4 py-2.5 font-semibold">Kode Mapel</th>
                  <th className="px-4 py-2.5 font-semibold">Mata Pelajaran</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Kunci Jadwal</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.map(({ teacher }) => {
                  const isConfirmingDelete = confirmDeleteTeacherCode === teacher.code;
                  const isTeacherLocked = lockedTeacherSet.has(teacher.code);
                  return (
                    <tr
                      key={teacher.code}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-2 font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {teacher.code}
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {teacher.name}
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-400">
                        {teacher.shortName}
                      </td>
                      <td className="px-4 py-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {teacher.subjectCode}
                      </td>
                      <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                        {teacher.subjectName}
                      </td>
                      <td className="px-4 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onToggleTeachersLock([teacher.code], !isTeacherLocked)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            isTeacherLocked
                              ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                          }`}
                        >
                          {isTeacherLocked ? (
                            <>
                              <Lock className="h-3 w-3" />
                              Terkunci
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3 w-3" />
                              Kunci
                            </>
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-2 text-right">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteTeacher(teacher.code);
                                setConfirmDeleteTeacherCode(null);
                                setTeacherStatus({
                                  type: 'ok',
                                  text: `Guru [${teacher.code}] ${teacher.name} dan slot jadwal terkait telah dihapus.`,
                                });
                              }}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeacherCode(null)}
                              className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingTeacher(teacher)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeacherCode(teacher.code)}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              title={`Hapus data guru ${teacher.name}`}
                            >
                              <Trash2 className="h-3 w-3" />
                              Hapus
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Data Guru & Mata Pelajaran
            </h3>
            <form onSubmit={handleSaveTeacher} className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kode Guru
                  </label>
                  <input
                    type="text"
                    value={editingTeacher.code}
                    onChange={(e) =>
                      setEditingTeacher({ ...editingTeacher, code: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Mata Pelajaran
                  </label>
                  <select
                    value={editingTeacher.subjectCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const subj = state.subjects.find((s) => s.code === code);
                      setEditingTeacher({
                        ...editingTeacher,
                        subjectCode: code,
                        subjectName: subj?.name ?? editingTeacher.subjectName,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="-">-</option>
                    {state.subjects.map((s) => (
                      <option key={s.code} value={s.code}>
                        [{s.code}] {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Lengkap Guru
                </label>
                <input
                  type="text"
                  value={editingTeacher.name}
                  onChange={(e) =>
                    setEditingTeacher({ ...editingTeacher, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Panggilan (Matriks)
                </label>
                <input
                  type="text"
                  value={editingTeacher.shortName}
                  onChange={(e) =>
                    setEditingTeacher({ ...editingTeacher, shortName: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingTeacher(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Simpan Guru
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ManageClassesSubjectsModal
        isOpen={manageModalOpen}
        initialTab="subjects"
        onClose={() => setManageModalOpen(false)}
        classes={state.classes}
        subjects={state.subjects}
        onAddClass={onAddClass}
        onDeleteClass={onDeleteClass}
        onAddSubject={onAddSubject}
        onDeleteSubject={onDeleteSubject}
      />
    </div>
  );
};
