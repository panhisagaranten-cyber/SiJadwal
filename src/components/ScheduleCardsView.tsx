import React, { useMemo, useState } from 'react';
import { FileDown, Files, Lock, Printer, Unlock } from 'lucide-react';
import {
  exportAllClassCardsToPdf,
  exportAllTeacherCardsToPdf,
  exportClassCardToPdf,
  exportTeacherCardToPdf,
} from '../lib/pdfSchedule';
import { DAY_LABELS, getActiveDays, inferSlotType } from '../shared/seedData';
import {
  getClassWeeklySchedule,
  getDaySlots,
  getSlotDisplayName,
  getTeacherWeeklySchedule,
} from '../shared/scheduleUtils';
import type { ClassId, DayName, ScheduleSlot, ScheduleState } from '../shared/types';
import { EditSlotModal } from './EditSlotModal';
import { SchoolCrest } from './SchoolCrest';

interface ScheduleCardsViewProps {
  state: ScheduleState;
  initialMode?: 'teacher' | 'class';
  initialTeacherCode?: string;
  initialClassId?: ClassId;
  onUpdateSlot: (day: DayName, period: number, classId: ClassId, slot: ScheduleSlot | null) => void;
  onToggleTeachersLock: (teacherCodes: string[], locked: boolean, summary?: string) => void;
}

export const ScheduleCardsView: React.FC<ScheduleCardsViewProps> = ({
  state,
  initialMode = 'teacher',
  initialTeacherCode = '24',
  initialClassId = '7D',
  onUpdateSlot,
  onToggleTeachersLock,
}) => {
  const [mode, setMode] = useState<'teacher' | 'class'>(initialMode);
  const [selectedTeacherCode, setSelectedTeacherCode] = useState<string>(initialTeacherCode);
  const [selectedClassId, setSelectedClassId] = useState<ClassId>(initialClassId);
  const [editingCell, setEditingCell] = useState<{
    day: DayName;
    period: number;
    classId: ClassId;
  } | null>(null);
  const [pdfBusy, setPdfBusy] = useState<'single' | 'all' | null>(null);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);

  const selectedTeacher = useMemo(
    () => state.teachers.find((t) => t.code === selectedTeacherCode) ?? state.teachers[0],
    [state.teachers, selectedTeacherCode]
  );

  const isSelectedTeacherLocked = useMemo(
    () => Boolean(selectedTeacher && (state.lockedTeacherCodes ?? []).includes(selectedTeacher.code)),
    [state.lockedTeacherCodes, selectedTeacher]
  );

  const selectedClass = useMemo(
    () => state.classes.find((c) => c.id === selectedClassId) ?? state.classes[0],
    [state.classes, selectedClassId]
  );

  const teacherSchedule = useMemo(
    () =>
      getTeacherWeeklySchedule(
        state.grid,
        selectedTeacher.code,
        state.teachers,
        state.classes,
        state.dailyTimeSlots
      ),
    [state.grid, selectedTeacher.code, state.teachers, state.classes, state.dailyTimeSlots]
  );

  const classSchedule = useMemo(
    () =>
      selectedClass
        ? getClassWeeklySchedule(
            state.grid,
            selectedClass.id,
            state.teachers,
            state.dailyTimeSlots
          )
        : ({} as ReturnType<typeof getClassWeeklySchedule>),
    [state.grid, selectedClass, state.teachers, state.dailyTimeSlots]
  );

  const activeDays = useMemo(() => getActiveDays(state.holidays), [state.holidays]);
  const splitIdx = Math.ceil(activeDays.length / 2);
  const leftDays = activeDays.slice(0, splitIdx);
  const rightDays = activeDays.slice(splitIdx);

  const teacherTotalHours = useMemo(() => {
    let total = 0;
    for (const day of activeDays) {
      for (const slot of teacherSchedule[day] ?? []) {
        total += slot.entries.length;
      }
    }
    return total;
  }, [teacherSchedule, activeDays]);

  const handleExportSinglePdf = async () => {
    setPdfBusy('single');
    setPdfMessage(null);
    try {
      const filename =
        mode === 'teacher'
          ? await exportTeacherCardToPdf(state, selectedTeacher.code)
          : selectedClass
            ? await exportClassCardToPdf(state, selectedClass.id)
            : '';
      if (filename) setPdfMessage(`File PDF tersimpan: ${filename}`);
    } finally {
      setPdfBusy(null);
    }
  };

  const handleExportAllPdf = async () => {
    setPdfBusy('all');
    setPdfMessage(null);
    try {
      const filename =
        mode === 'teacher'
          ? await exportAllTeacherCardsToPdf(state)
          : await exportAllClassCardsToPdf(state);
      setPdfMessage(`File PDF semua kartu tersimpan: ${filename}`);
    } finally {
      setPdfBusy(null);
    }
  };

  const renderDayBlock = (day: DayName) => {
    const dayPeriods = getDaySlots(day, state.dailyTimeSlots);

    const renderDayStickyCell = (idx: number) =>
      idx === 0 ? (
        <td
          rowSpan={dayPeriods.length}
          className="border-r border-slate-300 bg-white px-1 text-center font-bold tracking-widest text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <div className="mx-auto flex flex-col items-center leading-tight">
            {DAY_LABELS[day]
              .toUpperCase()
              .split('')
              .map((ch, i) => (
                <span key={i}>{ch}</span>
              ))}
          </div>
        </td>
      ) : null;

    return (
      <div key={day} className="overflow-hidden border border-slate-300 dark:border-slate-700">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100">
              <th className="w-12 border-b border-r border-slate-300 px-1.5 py-2 text-center font-semibold dark:border-slate-700">
                HARI
              </th>
              <th className="w-12 border-b border-r border-slate-300 px-1.5 py-2 text-center font-semibold dark:border-slate-700">
                JAM
              </th>
              <th className="w-28 border-b border-r border-slate-300 px-2 py-2 text-center font-semibold dark:border-slate-700">
                WAKTU
              </th>
              <th className="w-24 border-b border-r border-slate-300 px-2 py-2 text-center font-semibold dark:border-slate-700">
                {mode === 'teacher' ? 'KELAS' : 'KODE'}
              </th>
              <th className="border-b border-slate-300 px-2 py-2 text-left font-semibold dark:border-slate-700">
                {mode === 'teacher' ? 'MATA PELAJARAN' : 'MAPEL & GURU'}
              </th>
            </tr>
          </thead>
          <tbody>
            {dayPeriods.map((pSlot, idx) => {
              const sType = inferSlotType(pSlot);

              if (sType === 'ceremony') {
                return (
                  <tr
                    key={`${day}-${pSlot.id ?? idx}`}
                    className="bg-slate-50 dark:bg-slate-800/40"
                  >
                    {renderDayStickyCell(idx)}
                    <td className="border-b border-r border-slate-200 px-1 py-1.5 text-center font-mono tabular-nums dark:border-slate-700">
                      {pSlot.label || '0'}
                    </td>
                    <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] tabular-nums dark:border-slate-700">
                      {pSlot.time}
                    </td>
                    <td
                      colSpan={2}
                      className="border-b border-slate-200 px-2 py-1.5 text-center text-[11px] font-semibold italic tracking-wide text-slate-700 dark:border-slate-700 dark:text-slate-300"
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
                    key={`${day}-${pSlot.id ?? idx}`}
                    className={
                      isPrayer
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                        : 'bg-amber-50/50 dark:bg-amber-950/20'
                    }
                  >
                    {renderDayStickyCell(idx)}
                    <td className="border-b border-r border-slate-200 px-1 py-1.5 text-center font-mono text-[10px] dark:border-slate-700">
                      {pSlot.label || (isPrayer ? 'SHL' : 'IST')}
                    </td>
                    <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] tabular-nums dark:border-slate-700">
                      {pSlot.time}
                    </td>
                    <td
                      colSpan={2}
                      className={`border-b border-slate-200 px-2 py-1.5 text-center text-[11px] font-semibold tracking-[0.2em] dark:border-slate-700 ${
                        isPrayer
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {getSlotDisplayName(pSlot, day).toUpperCase()}
                    </td>
                  </tr>
                );
              }

              if (mode === 'teacher') {
                const tSlot = teacherSchedule[day]?.find((s) => s.period === pSlot.period);
                const entries = tSlot?.entries ?? [];
                const hasEntry = entries.length > 0;
                return (
                  <tr
                    key={`${day}-${pSlot.id ?? pSlot.period}`}
                    className={
                      hasEntry
                        ? 'bg-emerald-50/30 dark:bg-emerald-950/15'
                        : 'bg-white dark:bg-slate-900'
                    }
                  >
                    {renderDayStickyCell(idx)}
                    <td className="border-b border-r border-slate-200 px-1 py-1.5 text-center font-mono tabular-nums dark:border-slate-700">
                      {pSlot.period}
                    </td>
                    <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] tabular-nums text-slate-600 dark:border-slate-700 dark:text-slate-400">
                      {pSlot.time}
                    </td>
                    <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono font-semibold text-slate-900 dark:border-slate-700 dark:text-white">
                      {hasEntry ? entries.map((e) => e.classRoman).join(', ') : ''}
                    </td>
                    <td className="border-b border-slate-200 px-2 py-1.5 text-slate-800 dark:border-slate-700 dark:text-slate-200">
                      {hasEntry ? (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCell({
                              day,
                              period: pSlot.period,
                              classId: entries[0].classId,
                            })
                          }
                          className="w-full text-left font-medium hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                        >
                          {entries[0].subjectName}
                          {entries.length > 1 && ' (Bentrok!)'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              }

              const cSlot = classSchedule[day]?.find((s) => s.period === pSlot.period);
              return (
                <tr
                  key={`${day}-${pSlot.id ?? pSlot.period}`}
                  className="bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/40"
                >
                  {renderDayStickyCell(idx)}
                  <td className="border-b border-r border-slate-200 px-1 py-1.5 text-center font-mono tabular-nums dark:border-slate-700">
                    {pSlot.period}
                  </td>
                  <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] tabular-nums text-slate-600 dark:border-slate-700 dark:text-slate-400">
                    {pSlot.time}
                  </td>
                  <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-200">
                    {cSlot?.teacherCode ? `${cSlot.teacherCode}/${cSlot.subjectCode}` : '—'}
                  </td>
                  <td className="border-b border-slate-200 px-2 py-1.5 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() =>
                        selectedClass &&
                        setEditingCell({
                          day,
                          period: pSlot.period,
                          classId: selectedClass.id,
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 text-left hover:text-emerald-700 dark:hover:text-emerald-400"
                    >
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {cSlot?.subjectName ?? 'Kosong (Klik untuk isi)'}
                      </span>
                      {cSlot?.teacherShortName && (
                        <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {cSlot.teacherShortName}
                        </span>
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <section className="no-print rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('teacher')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'teacher'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Kartu Jadwal Guru
              </button>
              <button
                type="button"
                onClick={() => setMode('class')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'class'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Kartu Jadwal Kelas
              </button>
            </div>

            {mode === 'teacher' ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedTeacher.code}
                  onChange={(e) => setSelectedTeacherCode(e.target.value)}
                  aria-label="Pilih Guru"
                  className="max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {state.teachers.map((t) => (
                    <option key={t.code} value={t.code}>
                      [{t.code}] {t.name} — {t.subjectName}
                      {(state.lockedTeacherCodes ?? []).includes(t.code) ? ' (Terkunci)' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    onToggleTeachersLock(
                      [selectedTeacher.code],
                      !isSelectedTeacherLocked
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isSelectedTeacherLocked
                      ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                  title="Kunci jadwal guru agar tidak digeser saat perbaikan atau penyusunan otomatis"
                >
                  {isSelectedTeacherLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Jadwal Terkunci
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      Kunci Jadwal Guru
                    </>
                  )}
                </button>
              </div>
            ) : (
              <select
                value={selectedClass?.id ?? ''}
                onChange={(e) => setSelectedClassId(e.target.value)}
                aria-label="Pilih Kelas"
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.roman}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Langsung
            </button>
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => void handleExportSinglePdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              {pdfBusy === 'single'
                ? 'Menyiapkan...'
                : mode === 'teacher'
                  ? 'PDF Guru Ini'
                  : 'PDF Kelas Ini'}
            </button>
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => void handleExportAllPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Files className="h-3.5 w-3.5" />
              {pdfBusy === 'all'
                ? 'Menyusun PDF...'
                : mode === 'teacher'
                  ? 'PDF Semua Guru'
                  : 'PDF Semua Kelas'}
            </button>
          </div>
        </div>
        {pdfMessage && (
          <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {pdfMessage}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center gap-3 border-b-2 border-slate-800 pb-4 text-center sm:flex-row sm:text-left dark:border-slate-600">
          <SchoolCrest
            className="h-16 w-16 shrink-0"
            logoUrl={state.schoolLogo}
            schoolName={state.schoolName}
          />
          <div className="flex-1 text-center">
            <p className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300">
              JADWAL PELAJARAN {state.semester}
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {state.schoolName}
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {state.schoolAddress}
            </p>
            <p className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
              TAHUN PELAJARAN {state.academicYear}
            </p>
          </div>
        </div>

        <div className="my-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
          {mode === 'teacher' ? (
            <>
              <div className="space-y-1">
                <div className="flex gap-2">
                  <span className="w-24 font-semibold text-slate-600 dark:text-slate-400">
                    KODE GURU
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    : {selectedTeacher.code}
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="w-24 font-semibold text-slate-600 dark:text-slate-400">
                    NAMA GURU
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    : {selectedTeacher.name}
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="w-24 font-semibold text-slate-600 dark:text-slate-400">
                    MAPEL
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    : {selectedTeacher.subjectName} ({selectedTeacher.subjectCode})
                  </span>
                </div>
              </div>
              <div className="flex items-end justify-start sm:justify-end">
                <div className="text-left sm:text-right">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Total Beban Mengajar Mingguan
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {teacherTotalHours} Jam Pelajaran
                  </p>
                  {isSelectedTeacherLocked && (
                    <p className="no-print mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      <Lock className="h-3 w-3" />
                      Terkunci (tidak digeser otomatis)
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex gap-2">
                  <span className="w-24 font-semibold text-slate-600 dark:text-slate-400">
                    KELAS
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    : {selectedClass?.roman}
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="w-24 font-semibold text-slate-600 dark:text-slate-400">
                    JENJANG
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    : Kelas {selectedClass?.grade} SMP
                  </span>
                </div>
              </div>
              <div className="flex items-end justify-start sm:justify-end">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Klik nama mata pelajaran pada tabel untuk mengubah slot kelas ini.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4">{leftDays.map((d) => renderDayBlock(d))}</div>
          <div className="space-y-4">{rightDays.map((d) => renderDayBlock(d))}</div>
        </div>
      </section>

      {editingCell && (
        <EditSlotModal
          isOpen={true}
          onClose={() => setEditingCell(null)}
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
    </div>
  );
};
