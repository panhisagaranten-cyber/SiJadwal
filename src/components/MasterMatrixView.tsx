import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileDown,
  FileSpreadsheet,
  Filter,
  FolderCog,
  Lock,
  Search,
  Unlock,
  Upload,
  Wrench,
} from 'lucide-react';
import { exportScheduleToExcel, parseScheduleFromExcel } from '../lib/excelSchedule';
import { exportMasterScheduleToPdf } from '../lib/pdfSchedule';
import { DAY_LABELS, getActiveDays, inferSlotType } from '../shared/seedData';
import { getDaySlots, getSlotDisplayName, type ConflictDetail } from '../shared/scheduleUtils';
import type {
  BulkSlotChange,
  ClassId,
  ClassInfo,
  DayName,
  PresenceUser,
  ScheduleSlot,
  ScheduleState,
  SubjectItem,
} from '../shared/types';
import { EditSlotModal } from './EditSlotModal';
import { ManageClassesSubjectsModal } from './ManageClassesSubjectsModal';

interface MasterMatrixViewProps {
  state: ScheduleState;
  cellConflictMap: Map<string, ConflictDetail>;
  conflictCount: number;
  presenceUsers: PresenceUser[];
  initialFocusCell?: { day: DayName; period: number; classId: ClassId } | null;
  onFocusCell?: (slotKey?: string) => void;
  onUpdateSlot: (day: DayName, period: number, classId: ClassId, slot: ScheduleSlot | null) => void;
  onBulkUpdateSlots: (changes: BulkSlotChange[], summary: string) => Promise<void>;
  onAutoResolveConflicts: () => void;
  onToggleTeachersLock: (teacherCodes: string[], locked: boolean, summary?: string) => void;
  onAddClass: (classInfo: ClassInfo) => void;
  onDeleteClass: (classId: ClassId) => void;
  onAddSubject: (subject: SubjectItem) => void;
  onDeleteSubject: (subjectCode: string) => void;
}

export const MasterMatrixView: React.FC<MasterMatrixViewProps> = ({
  state,
  cellConflictMap,
  conflictCount,
  presenceUsers,
  initialFocusCell,
  onFocusCell,
  onUpdateSlot,
  onBulkUpdateSlots,
  onAutoResolveConflicts,
  onToggleTeachersLock,
  onAddClass,
  onDeleteClass,
  onAddSubject,
  onDeleteSubject,
}) => {
  const [selectedDay, setSelectedDay] = useState<'ALL' | DayName>(
    initialFocusCell?.day ?? 'ALL'
  );
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 7 | 8 | 9>('ALL');
  const [highlightTeacher, setHighlightTeacher] = useState<string>('');
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [editingCell, setEditingCell] = useState<{
    day: DayName;
    period: number;
    classId: ClassId;
  } | null>(initialFocusCell ?? null);
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [excelStatus, setExcelStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const holidaySet = useMemo(() => new Set(state.holidays ?? []), [state.holidays]);
  const activeDays = useMemo(() => getActiveDays(state.holidays), [state.holidays]);
  const lockedTeacherSet = useMemo(
    () => new Set(state.lockedTeacherCodes ?? []),
    [state.lockedTeacherCodes]
  );

  const visibleClasses = useMemo(() => {
    return state.classes.filter((c) => {
      if (gradeFilter !== 'ALL' && c.grade !== gradeFilter) return false;
      return true;
    });
  }, [state.classes, gradeFilter]);

  const effectiveSelectedDay =
    selectedDay !== 'ALL' && holidaySet.has(selectedDay) ? 'ALL' : selectedDay;

  const visibleDays = useMemo(() => {
    return effectiveSelectedDay === 'ALL' ? activeDays : [effectiveSelectedDay];
  }, [effectiveSelectedDay, activeDays]);

  const focusedByOthers = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of presenceUsers) {
      if (u.focusedSlot) {
        map.set(u.focusedSlot, u.name);
      }
    }
    return map;
  }, [presenceUsers]);

  const openEditor = (day: DayName, period: number, classId: ClassId) => {
    setEditingCell({ day, period, classId });
    onFocusCell?.(`${day}-${period}-${classId}`);
  };

  const closeEditor = () => {
    setEditingCell(null);
    onFocusCell?.(undefined);
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { changes, matchedRows } = await parseScheduleFromExcel(file, state);
      if (changes.length === 0) {
        setExcelStatus({
          type: 'err',
          text: 'Tidak ada sel jadwal yang dapat diimpor dari file tersebut.',
        });
        return;
      }
      await onBulkUpdateSlots(
        changes,
        `Impor Excel (${file.name}): ${matchedRows} baris jam, ${changes.length} sel diperbarui`
      );
      setExcelStatus({
        type: 'ok',
        text: `Berhasil mengimpor ${changes.length} sel jadwal (${matchedRows} baris) dari ${file.name}.`,
      });
    } catch (err) {
      setExcelStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel.',
      });
    }
  };

  const handlePdfExport = async () => {
    setExportingPdf(true);
    try {
      const filename = await exportMasterScheduleToPdf(state, {
        days: visibleDays,
        classes: visibleClasses,
        conflictMap: cellConflictMap,
      });
      setExcelStatus({
        type: 'ok',
        text: `PDF Jadwal Induk (${visibleClasses.length} kelas, ${visibleDays.length} hari) berhasil diekspor: ${filename}.`,
      });
    } catch (err) {
      setExcelStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengekspor PDF Jadwal Induk.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const teacherMap = useMemo(
    () => new Map(state.teachers.map((t) => [t.code, t])),
    [state.teachers]
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Matriks Jadwal Induk · {state.classes.length} Kelas
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik sel mana saja untuk mengubah guru/mapel, atau gunakan Impor/Ekspor Excel.
              {lockedTeacherSet.size > 0 && (
                <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  · {lockedTeacherSet.size} guru terkunci (tidak digeser otomatis)
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Excel Import / Export + Manage Classes/Subjects */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleExcelImport(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Impor Excel Jadwal Induk (baris atas kode guru, baris bawah kode mapel)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Impor Excel
            </button>
            <button
              type="button"
              onClick={() => exportScheduleToExcel(state)}
              title="Ekspor Excel Jadwal Induk (baris atas kode guru, baris bawah kode mapel)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Ekspor Excel
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handlePdfExport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              {exportingPdf ? 'Membuat PDF...' : 'Ekspor PDF'}
            </button>
            <button
              type="button"
              onClick={() => setManageModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <FolderCog className="h-3.5 w-3.5" />
              Kelola Kelas & Mapel
            </button>

            {conflictCount > 0 && (
              <button
                type="button"
                onClick={onAutoResolveConflicts}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5" />
                Perbaiki {conflictCount} Bentrok Otomatis
              </button>
            )}
          </div>
        </div>

        {excelStatus && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              excelStatus.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {excelStatus.text}
          </div>
        )}

        {/* Filters Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setSelectedDay('ALL')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  effectiveSelectedDay === 'ALL'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Semua Hari ({activeDays.length})
              </button>
              {activeDays.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    effectiveSelectedDay === d
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {DAY_LABELS[d]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={gradeFilter}
              onChange={(e) =>
                setGradeFilter(
                  e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as 7 | 8 | 9)
                )
              }
              aria-label="Filter Jenjang Kelas"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Semua Kelas (7–9)</option>
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
            </select>

            <div className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={highlightTeacher}
                onChange={(e) => setHighlightTeacher(e.target.value)}
                aria-label="Sorot Jadwal Guru"
                className="max-w-xs rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="">Sorot Guru: Tidak Ada</option>
                {state.teachers.map((t) => (
                  <option key={t.code} value={t.code}>
                    [{t.code}] {t.shortName} ({t.subjectCode})
                    {lockedTeacherSet.has(t.code) ? ' 🔒' : ''}
                  </option>
                ))}
              </select>
              {highlightTeacher && (
                <button
                  type="button"
                  onClick={() =>
                    onToggleTeachersLock(
                      [highlightTeacher],
                      !lockedTeacherSet.has(highlightTeacher)
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    lockedTeacherSet.has(highlightTeacher)
                      ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                  title={
                    lockedTeacherSet.has(highlightTeacher)
                      ? 'Buka kunci jadwal guru ini'
                      : 'Kunci jadwal guru ini agar tidak digeser otomatis'
                  }
                >
                  {lockedTeacherSet.has(highlightTeacher) ? (
                    <>
                      <Lock className="h-3 w-3" />
                      Terkunci
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3 w-3" />
                      Kunci Guru
                    </>
                  )}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setOnlyConflicts((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                onlyConflicts
                  ? 'border-red-600 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Sorot Bentrok ({conflictCount})
            </button>
          </div>
        </div>
      </section>

      {/* Matrix Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 w-10 border border-slate-200 bg-slate-100 px-2 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  HARI
                </th>
                <th
                  rowSpan={2}
                  className="sticky left-10 z-20 w-10 border border-slate-200 bg-slate-100 px-1.5 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  JAM
                </th>
                <th
                  rowSpan={2}
                  className="sticky left-20 z-20 min-w-[92px] border border-slate-200 bg-slate-100 px-2 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  WAKTU
                </th>
                {visibleClasses.map((cls) => (
                  <th
                    key={cls.id}
                    className="min-w-[46px] border border-slate-200 px-1 py-1.5 font-semibold dark:border-slate-700"
                  >
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Kelas {cls.grade}
                    </div>
                    <div className="font-mono text-xs">{cls.section}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleDays.length === 0 ? (
                <tr>
                  <td
                    colSpan={3 + visibleClasses.length}
                    className="border border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400"
                  >
                    Seluruh hari saat ini ditetapkan sebagai hari libur sekolah. Buka menu{' '}
                    <strong>Jam &amp; Hari</strong> untuk mengaktifkan hari pembelajaran.
                  </td>
                </tr>
              ) : (
                visibleDays.map((day) => {
                  const daySlots = getDaySlots(day, state.dailyTimeSlots);

                  return daySlots.map((pSlot, rowIdx) => {
                    const sType = inferSlotType(pSlot);

                    if (sType === 'ceremony') {
                      return (
                        <tr
                          key={`${day}-${pSlot.id ?? rowIdx}`}
                          className="bg-slate-50 text-slate-700 dark:bg-slate-800/50 dark:text-slate-300"
                        >
                          {rowIdx === 0 && (
                            <td
                              rowSpan={daySlots.length}
                              className="sticky left-0 z-10 border border-slate-200 bg-slate-50 px-1.5 py-2 font-bold tracking-wider text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <div className="mx-auto text-[11px]">
                                {DAY_LABELS[day].toUpperCase()}
                              </div>
                            </td>
                          )}
                          <td className="sticky left-10 z-10 border border-slate-200 bg-slate-50 px-1 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900">
                            {pSlot.label || '0'}
                          </td>
                          <td className="sticky left-20 z-10 border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] tabular-nums dark:border-slate-700 dark:bg-slate-900">
                            {pSlot.time}
                          </td>
                          <td
                            colSpan={visibleClasses.length}
                            className="border border-slate-200 py-1.5 text-[11px] font-semibold tracking-widest text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            {getSlotDisplayName(pSlot, day).toUpperCase()}
                          </td>
                        </tr>
                      );
                    }

                    if (sType === 'break' || sType === 'prayer') {
                      const isPrayer = sType === 'prayer';
                      return (
                        <tr
                          key={`${day}-${pSlot.id ?? rowIdx}`}
                          className={
                            isPrayer
                              ? 'bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-300'
                              : 'bg-amber-50/60 text-amber-900 dark:bg-amber-950/20 dark:text-amber-300'
                          }
                        >
                          {rowIdx === 0 && (
                            <td
                              rowSpan={daySlots.length}
                              className="sticky left-0 z-10 border border-slate-200 bg-slate-50 px-1.5 py-2 font-bold tracking-wider text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <div className="mx-auto text-[11px]">
                                {DAY_LABELS[day].toUpperCase()}
                              </div>
                            </td>
                          )}
                          <td
                            className={`sticky left-10 z-10 border border-slate-200 px-1 py-1.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-900 ${
                              isPrayer ? 'bg-emerald-50/90' : 'bg-amber-50/90'
                            }`}
                          >
                            {pSlot.label || (isPrayer ? 'SHL' : 'IST')}
                          </td>
                          <td
                            className={`sticky left-20 z-10 border border-slate-200 px-2 py-1.5 font-mono text-[11px] tabular-nums dark:border-slate-700 dark:bg-slate-900 ${
                              isPrayer ? 'bg-emerald-50/90' : 'bg-amber-50/90'
                            }`}
                          >
                            {pSlot.time}
                          </td>
                          <td
                            colSpan={visibleClasses.length}
                            className="border border-slate-200 py-1 text-[11px] font-semibold tracking-[0.2em] dark:border-slate-700"
                          >
                            {getSlotDisplayName(pSlot, day).toUpperCase()}
                          </td>
                        </tr>
                      );
                    }

                    const periodRow = state.grid[day]?.[pSlot.period];
                    return (
                      <tr
                        key={`${day}-${pSlot.id ?? pSlot.period}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        {rowIdx === 0 && (
                          <td
                            rowSpan={daySlots.length}
                            className="sticky left-0 z-10 border border-slate-200 bg-slate-50 px-1.5 py-2 font-bold tracking-wider text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <div className="mx-auto text-[11px]">
                              {DAY_LABELS[day].toUpperCase()}
                            </div>
                          </td>
                        )}
                        <td className="sticky left-10 z-10 border border-slate-200 bg-white px-1 py-1.5 font-mono font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                          {pSlot.period}
                        </td>
                        <td className="sticky left-20 z-10 border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] tabular-nums text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                          {pSlot.time}
                        </td>
                        {visibleClasses.map((cls) => {
                          const cell = periodRow?.[cls.id] ?? null;
                          const cellKey = `${day}-${pSlot.period}-${cls.id}`;
                          const conflict = cellConflictMap.get(cellKey);
                          const isHighlighted =
                            highlightTeacher !== '' && cell?.teacherCode === highlightTeacher;
                          const collaborator = focusedByOthers.get(cellKey);
                          const teacher = cell ? teacherMap.get(cell.teacherCode) : undefined;

                          const dimmed =
                            (highlightTeacher !== '' && !isHighlighted) ||
                            (onlyConflicts && !conflict);

                          const isLockedCell = Boolean(cell && lockedTeacherSet.has(cell.teacherCode));

                          return (
                            <td
                              key={cls.id}
                              className="border border-slate-200 p-0 dark:border-slate-700"
                            >
                              <button
                                type="button"
                                onClick={() => openEditor(day, pSlot.period, cls.id)}
                                title={
                                  conflict
                                    ? `BENTROK: ${conflict.teacherName} di kelas ${conflict.classIds.join(', ')}${isLockedCell ? ' (Terkunci)' : ''}`
                                    : teacher
                                      ? `[${teacher.code}] ${teacher.name} — ${teacher.subjectName}${isLockedCell ? ' · Terkunci dari pergeseran otomatis' : ''}`
                                      : `Slot kosong (${cls.roman})`
                                }
                                className={`relative flex h-11 w-full flex-col items-center justify-center px-1 transition-colors ${
                                  conflict
                                    ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300'
                                    : isHighlighted
                                      ? 'bg-emerald-100 text-emerald-950 ring-1 ring-inset ring-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-100'
                                      : isLockedCell
                                        ? 'bg-amber-50/45 hover:bg-amber-50 dark:bg-amber-950/15 dark:hover:bg-amber-950/30'
                                        : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30'
                                } ${dimmed ? 'opacity-30' : 'opacity-100'} ${
                                  collaborator ? 'ring-2 ring-inset ring-amber-500' : ''
                                }`}
                              >
                                {isLockedCell && (
                                  <Lock
                                    className="pointer-events-none absolute right-0.5 top-0.5 h-2.5 w-2.5 text-amber-600 dark:text-amber-400"
                                    aria-hidden="true"
                                  />
                                )}
                                {cell ? (
                                  <>
                                    <span
                                      className={`font-mono text-xs font-bold leading-tight tabular-nums ${
                                        conflict
                                          ? 'text-red-700 dark:text-red-300'
                                          : 'text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {cell.teacherCode}
                                    </span>
                                    <span className="font-mono text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-400">
                                      {cell.subjectCode}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-[10px] text-slate-300 dark:text-slate-700">
                                    ·
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {editingCell && (
        <EditSlotModal
          isOpen={true}
          onClose={closeEditor}
          day={editingCell.day}
          period={editingCell.period}
          classId={editingCell.classId}
          currentSlot={
            state.grid[editingCell.day]?.[editingCell.period]?.[editingCell.classId] ?? null
          }
          teachers={state.teachers}
          classes={state.classes}
          subjects={state.subjects}
          grid={state.grid}
          dailyTimeSlots={state.dailyTimeSlots}
          lockedTeacherCodes={state.lockedTeacherCodes}
          onSave={onUpdateSlot}
        />
      )}

      <ManageClassesSubjectsModal
        isOpen={manageModalOpen}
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
