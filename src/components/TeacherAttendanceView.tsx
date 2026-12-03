import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileDown,
  Files,
  Printer,
  Save,
} from 'lucide-react';
import {
  exportAllTeacherAttendanceToPdf,
  exportTeacherAttendanceToPdf,
} from '../lib/pdfSchedule';
import {
  buildMonthAttendanceCalendar,
  computeAttendanceCountsForRows,
  computeTeacherScheduleBlocks,
  formatMonthKey,
  getAttendanceMarkLabel,
  getAttendanceMarkSymbol,
  getAttendancePeriodColumns,
  getTeacherSlotInGrid,
} from '../shared/attendanceUtils';
import type { AttendanceMark, ScheduleState } from '../shared/types';

interface TeacherAttendanceViewProps {
  state: ScheduleState;
  initialTeacherCode?: string;
  onUpdateAttendance: (input: {
    monthKey: string;
    teacherCode: string;
    marksPatch?: Record<string, AttendanceMark | null>;
    note?: string;
    officerName?: string;
    summary?: string;
  }) => Promise<void>;
  onJumpToTeacherCard?: (teacherCode: string) => void;
}

type BrushMode = 'cycle' | AttendanceMark | 'clear';

const CYCLE_ORDER: Array<AttendanceMark | null> = ['H', 'I', 'S', 'A', 'T', null];

function getNextCycleMark(current?: AttendanceMark | null): AttendanceMark | null {
  const idx = CYCLE_ORDER.indexOf(current ?? null);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % CYCLE_ORDER.length;
  return CYCLE_ORDER[nextIdx];
}

function getDefaultMonthKey(): string {
  const now = new Date();
  return formatMonthKey(now.getFullYear(), now.getMonth() + 1);
}

export const TeacherAttendanceView: React.FC<TeacherAttendanceViewProps> = ({
  state,
  initialTeacherCode,
  onUpdateAttendance,
  onJumpToTeacherCard,
}) => {
  const sortedTeachers = useMemo(
    () =>
      [...state.teachers]
        .filter((t) => t.code !== '00' || (state.targetWorkloads[t.code] ?? 0) > 0)
        .sort((a, b) => a.code.localeCompare(b.code)),
    [state.teachers, state.targetWorkloads]
  );

  const [selectedTeacherCode, setSelectedTeacherCode] = useState<string>(
    initialTeacherCode || sortedTeachers[0]?.code || '10'
  );
  const [monthKey, setMonthKey] = useState<string>(getDefaultMonthKey);
  const [brush, setBrush] = useState<BrushMode>('cycle');
  const [showScheduleHints, setShowScheduleHints] = useState(true);
  const [pdfBusy, setPdfBusy] = useState<'single' | 'all' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (
      sortedTeachers.length > 0 &&
      !sortedTeachers.some((t) => t.code === selectedTeacherCode)
    ) {
      setSelectedTeacherCode(sortedTeachers[0].code);
    }
  }, [sortedTeachers, selectedTeacherCode]);

  const selectedTeacher = useMemo(
    () => sortedTeachers.find((t) => t.code === selectedTeacherCode) ?? sortedTeachers[0],
    [sortedTeachers, selectedTeacherCode]
  );

  const selectedTeacherIdx = useMemo(
    () =>
      selectedTeacher
        ? sortedTeachers.findIndex((t) => t.code === selectedTeacher.code)
        : -1,
    [sortedTeachers, selectedTeacher]
  );

  const calendar = useMemo(
    () => buildMonthAttendanceCalendar(monthKey, state.holidays),
    [monthKey, state.holidays]
  );

  const periodCols = useMemo(
    () => getAttendancePeriodColumns(state.dailyTimeSlots, state.holidays),
    [state.dailyTimeSlots, state.holidays]
  );

  const scheduleSummary = useMemo(
    () =>
      selectedTeacher
        ? computeTeacherScheduleBlocks(state, selectedTeacher.code)
        : { rows: [], totalHours: 0 },
    [state, selectedTeacher]
  );

  const currentAttendance = useMemo(() => {
    if (!selectedTeacher) return { marks: {} as Record<string, AttendanceMark>, note: '', officerName: '' };
    const rec = state.teacherAttendance?.[monthKey]?.[selectedTeacher.code];
    return {
      marks: rec?.marks ?? {},
      note: rec?.note ?? '',
      officerName: rec?.officerName ?? '',
    };
  }, [state.teacherAttendance, monthKey, selectedTeacher]);

  const [noteDraft, setNoteDraft] = useState(currentAttendance.note);
  const [officerDraft, setOfficerDraft] = useState(currentAttendance.officerName);

  useEffect(() => {
    setNoteDraft(currentAttendance.note);
    setOfficerDraft(currentAttendance.officerName);
  }, [currentAttendance.note, currentAttendance.officerName, monthKey, selectedTeacher?.code]);

  const monthlyTotals = useMemo(
    () => computeAttendanceCountsForRows(calendar.rows, currentAttendance.marks, periodCols),
    [calendar.rows, currentAttendance.marks, periodCols]
  );

  const weekBlockLookup = useMemo(() => {
    const map = new Map<
      number,
      { rowSpan: number; counts: Record<AttendanceMark, number> }
    >();
    for (const blk of calendar.weekBlocks) {
      const slice = calendar.rows.slice(blk.startIdx, blk.startIdx + blk.rowSpan);
      map.set(blk.startIdx, {
        rowSpan: blk.rowSpan,
        counts: computeAttendanceCountsForRows(slice, currentAttendance.marks, periodCols),
      });
    }
    return map;
  }, [calendar.weekBlocks, calendar.rows, currentAttendance.marks, periodCols]);

  const handleCellClick = (dateNum: number, period: number) => {
    if (!selectedTeacher) return;
    const key = `${dateNum}-${period}`;
    const existing = currentAttendance.marks[key];
    let nextVal: AttendanceMark | null = null;
    if (brush === 'cycle') {
      nextVal = getNextCycleMark(existing);
    } else if (brush === 'clear') {
      nextVal = null;
    } else {
      nextVal = existing === brush ? null : brush;
    }

    void onUpdateAttendance({
      monthKey,
      teacherCode: selectedTeacher.code,
      marksPatch: { [key]: nextVal },
      summary: `[${selectedTeacher.code}] Tgl ${dateNum} Jam ${period} (${calendar.monthName} ${calendar.year}) -> ${getAttendanceMarkLabel(nextVal)}`,
    });
  };

  const handleMarkDatePresent = (dateNum: number) => {
    if (!selectedTeacher) return;
    const row = calendar.rows.find((r) => r.date === dateNum);
    if (!row || row.isHoliday) return;
    const patch: Record<string, AttendanceMark> = {};
    for (const p of periodCols) {
      const scheduled = getTeacherSlotInGrid(
        state.grid,
        row.dayName,
        p,
        selectedTeacher.code,
        state.holidays
      );
      if (scheduled) {
        patch[`${dateNum}-${p}`] = 'H';
      }
    }
    const count = Object.keys(patch).length;
    if (count === 0) {
      setStatusMessage(`Tidak ada jam mengajar terjadwal pada ${row.dayDisplay} tanggal ${dateNum}.`);
      return;
    }
    setStatusMessage(
      `${count} jam pelajaran tanggal ${dateNum} ${calendar.monthName} ditandai Hadir (✓).`
    );
    void onUpdateAttendance({
      monthKey,
      teacherCode: selectedTeacher.code,
      marksPatch: patch,
      summary: `[${selectedTeacher.code}] Tandai hadir ${count} JP tgl ${dateNum} ${calendar.monthName} ${calendar.year}`,
    });
  };

  const handleMarkTodayPresent = () => {
    const now = new Date();
    const todayKey = formatMonthKey(now.getFullYear(), now.getMonth() + 1);
    const targetDate = monthKey === todayKey ? now.getDate() : 1;
    handleMarkDatePresent(targetDate);
  };

  const handleSaveNotesAndOfficer = async () => {
    if (!selectedTeacher) return;
    await onUpdateAttendance({
      monthKey,
      teacherCode: selectedTeacher.code,
      note: noteDraft,
      officerName: officerDraft,
      summary: `[${selectedTeacher.code}] Pembaruan catatan & petugas absen ${calendar.monthName} ${calendar.year}`,
    });
    setStatusMessage('Catatan dan nama petugas berhasil disimpan & disinkronkan.');
  };

  const handleExportPdf = async () => {
    if (!selectedTeacher) return;
    setPdfBusy('single');
    setStatusMessage(null);
    try {
      const file = await exportTeacherAttendanceToPdf(state, selectedTeacher.code, monthKey);
      setStatusMessage(`PDF Rekap Absen tersimpan: ${file}`);
    } finally {
      setPdfBusy(null);
    }
  };

  const handleExportAllPdf = async () => {
    setPdfBusy('all');
    setStatusMessage(null);
    try {
      const file = await exportAllTeacherAttendanceToPdf(state, monthKey);
      setStatusMessage(`PDF Rekap Absen seluruh guru tersimpan: ${file}`);
    } finally {
      setPdfBusy(null);
    }
  };

  const miniScheduleRowsPadded = useMemo(() => {
    const minRows = Math.max(14, scheduleSummary.rows.length);
    const out: Array<(typeof scheduleSummary.rows)[number] | null> = [...scheduleSummary.rows];
    while (out.length < minRows) {
      out.push(null);
    }
    return out;
  }, [scheduleSummary.rows]);

  if (!selectedTeacher) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Belum ada data guru tersedia. Tambahkan data guru di menu Beban Mengajar terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Rekapitulasi Absen Guru
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Terhubung langsung dengan Jadwal Induk, daftar guru, hari libur sekolah, dan jam pelajaran harian.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMarkTodayPresent}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              Hadir (✓) Sesuai Jadwal
            </button>
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              {pdfBusy === 'single' ? 'Menyusun PDF...' : 'Unduh PDF Guru Ini'}
            </button>
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => void handleExportAllPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-slate-900 dark:text-emerald-400"
            >
              <Files className="h-3.5 w-3.5" />
              {pdfBusy === 'all' ? 'Menyusun PDF...' : 'PDF Semua Guru'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Teacher selector + Prev/Next */}
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Pilih Guru
            </label>
            <div className="mt-1 flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedTeacherIdx <= 0}
                onClick={() => {
                  if (selectedTeacherIdx > 0) {
                    setSelectedTeacherCode(sortedTeachers[selectedTeacherIdx - 1].code);
                  }
                }}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                aria-label="Guru Sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                value={selectedTeacher.code}
                onChange={(e) => setSelectedTeacherCode(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {sortedTeachers.map((t) => (
                  <option key={t.code} value={t.code}>
                    [{t.code}] {t.name} — {t.subjectName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedTeacherIdx < 0 || selectedTeacherIdx >= sortedTeachers.length - 1}
                onClick={() => {
                  if (selectedTeacherIdx >= 0 && selectedTeacherIdx < sortedTeachers.length - 1) {
                    setSelectedTeacherCode(sortedTeachers[selectedTeacherIdx + 1].code);
                  }
                }}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                aria-label="Guru Berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Month selector */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Bulan & Tahun
            </label>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => {
                if (e.target.value) setMonthKey(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Brush Selector */}
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Mode Penandaan Sel (Klik Sel Jam Ke)
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'cycle', label: 'Putar' },
                  { id: 'H', label: '✓ Hadir' },
                  { id: 'I', label: 'i Izin' },
                  { id: 'S', label: 'S Sakit' },
                  { id: 'A', label: 'A Alfa' },
                  { id: 'T', label: 'T Telat' },
                  { id: 'clear', label: 'Hapus' },
                ] as Array<{ id: BrushMode; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBrush(item.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    brush === item.id
                      ? 'bg-white text-emerald-800 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {item.id === 'clear' && <Eraser className="h-3 w-3" />}
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Unboxed Metadata Strip & Schedule Hint Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>
              Beban Terjadwal: <strong className="text-slate-900 dark:text-white">{scheduleSummary.totalHours} JP</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Hadir: <strong className="text-emerald-700 dark:text-emerald-400">{monthlyTotals.H}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Telat: <strong>{monthlyTotals.T}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Alfa: <strong>{monthlyTotals.A}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Sakit: <strong>{monthlyTotals.S}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Izin: <strong>{monthlyTotals.I}</strong>
            </span>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showScheduleHints}
                onChange={(e) => setShowScheduleHints(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-700"
              />
              Tampilkan kode kelas terjadwal di sel kosong
            </label>
            {onJumpToTeacherCard && (
              <button
                type="button"
                onClick={() => onJumpToTeacherCard(selectedTeacher.code)}
                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Lihat Kartu Guru →
              </button>
            )}
          </div>
        </div>

        {statusMessage && (
          <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {statusMessage}
          </p>
        )}
      </section>

      {/* Official Printed Attendance Sheet Layout */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5 text-slate-950 shadow-xs sm:p-8 print:overflow-visible print:rounded-none print:border-none print:p-0 print:shadow-none">
        <div className="mx-auto min-w-[780px] max-w-[980px]">
          {/* Centered Official Title */}
          <div className="text-center leading-tight">
            <h2 className="text-base font-extrabold tracking-wide text-slate-950 uppercase sm:text-lg">
              REKAPITULASI ABSEN GURU
            </h2>
            <p className="mt-0.5 text-sm font-extrabold text-slate-950 uppercase sm:text-base">
              {state.schoolName}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-800">
              Tahun Pelajaran {state.academicYear} · Bulan {calendar.monthName} {calendar.year}
            </p>
          </div>

          {/* Teacher Identity Metadata */}
          <div className="mt-4 grid max-w-md grid-cols-[120px_10px_1fr] gap-y-0.5 text-xs text-slate-950">
            <span className="font-medium">Kode Guru</span>
            <span>:</span>
            <span className="font-mono font-bold tabular-nums">{selectedTeacher.code}</span>

            <span className="font-medium">Nama</span>
            <span>:</span>
            <span className="font-semibold uppercase">{selectedTeacher.name}</span>

            <span className="font-medium">Mata Pelajaran</span>
            <span>:</span>
            <span>{selectedTeacher.subjectName}</span>
          </div>

          {/* Main 2-Column Sheet Body */}
          <div className="mt-3 grid grid-cols-[1fr_210px] items-stretch gap-5">
            {/* Left: 31-Day Attendance Grid + Weekly Keterangan */}
            <div>
              <table className="w-full border-collapse border border-slate-900 text-[11px] text-slate-950">
                <thead>
                  <tr>
                    <th
                      rowSpan={2}
                      className="w-8 border border-slate-900 bg-white px-1 py-1 text-center font-semibold"
                    >
                      Tgl
                    </th>
                    <th
                      rowSpan={2}
                      className="w-20 border border-slate-900 bg-white px-1.5 py-1 text-center font-semibold"
                    >
                      HARI
                    </th>
                    <th
                      colSpan={periodCols.length}
                      className="border border-slate-900 bg-white px-1 py-1 text-center font-semibold"
                    >
                      JAM KE
                    </th>
                    <th
                      rowSpan={2}
                      className="w-32 border border-slate-900 bg-white px-2 py-1 text-center font-semibold"
                    >
                      Keterangan
                    </th>
                  </tr>
                  <tr>
                    {periodCols.map((p) => {
                      const isOlive = p % 2 === 0;
                      return (
                        <th
                          key={p}
                          className={`w-7 border border-slate-900 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums ${
                            isOlive ? 'bg-[#8da747] text-slate-950' : 'bg-white text-slate-950'
                          }`}
                        >
                          {p}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {calendar.rows.map((row, rowIdx) => {
                    const weekMeta = weekBlockLookup.get(rowIdx);
                    return (
                      <tr key={row.date} className="h-6">
                        <td className="border border-slate-900 bg-white px-1 text-right font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => handleMarkDatePresent(row.date)}
                            disabled={row.isHoliday}
                            title={
                              row.isHoliday
                                ? `${row.dayDisplay} (Hari Libur Sekolah)`
                                : `Klik untuk menandai Hadir (✓) seluruh jam terjadwal tgl ${row.date}`
                            }
                            className="w-full text-right hover:font-bold hover:text-emerald-800 disabled:cursor-default disabled:hover:font-normal disabled:hover:text-slate-950"
                          >
                            {row.date}
                          </button>
                        </td>
                        <td
                          className={`border border-slate-900 bg-white px-1.5 text-left font-medium ${
                            row.isHoliday ? 'text-slate-500' : 'text-slate-950'
                          }`}
                        >
                          {row.dayDisplay}
                        </td>

                        {periodCols.map((p) => {
                          const isOlive = p % 2 === 0;
                          const cellKey = `${row.date}-${p}`;
                          const mark = currentAttendance.marks[cellKey];
                          const scheduledSlot = getTeacherSlotInGrid(
                            state.grid,
                            row.dayName,
                            p,
                            selectedTeacher.code,
                            state.holidays
                          );
                          const symbol = getAttendanceMarkSymbol(mark);

                          return (
                            <td
                              key={p}
                              className={`border border-slate-900 p-0 text-center align-middle ${
                                isOlive ? 'bg-[#8da747]' : 'bg-white'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleCellClick(row.date, p)}
                                title={
                                  scheduledSlot
                                    ? `Tgl ${row.date} ${row.dayDisplay} · Jam ${p} · Kelas ${scheduledSlot.classId} (${getAttendanceMarkLabel(mark)})`
                                    : `Tgl ${row.date} ${row.dayDisplay} · Jam ${p}${row.isHoliday ? ' (Libur)' : ' (Tidak ada jadwal)'}`
                                }
                                className={`flex h-6 w-full items-center justify-center font-semibold transition-opacity hover:opacity-80 focus:outline-none focus:ring-1 focus:ring-emerald-800 ${
                                  mark
                                    ? 'text-[13px] font-bold text-slate-950'
                                    : scheduledSlot && showScheduleHints
                                      ? isOlive
                                        ? 'text-[9px] font-semibold text-slate-900/70'
                                        : 'text-[9px] font-semibold text-slate-400'
                                      : 'text-[10px]'
                                }`}
                              >
                                {symbol ||
                                  (scheduledSlot && showScheduleHints ? (
                                    <span className="no-print font-mono tracking-tighter">
                                      {scheduledSlot.classId}
                                    </span>
                                  ) : (
                                    ''
                                  ))}
                              </button>
                            </td>
                          );
                        })}

                        {weekMeta && (
                          <td
                            rowSpan={weekMeta.rowSpan}
                            className="border border-slate-900 bg-white px-2 py-1 align-middle text-[10.5px] leading-snug text-slate-950"
                          >
                            <div className="grid grid-cols-[1fr_auto_18px] gap-x-1 font-medium">
                              <span>Terlambat</span>
                              <span>:</span>
                              <span className="text-right font-mono tabular-nums font-semibold">
                                {weekMeta.counts.T > 0 ? weekMeta.counts.T : ''}
                              </span>

                              <span>Alfa</span>
                              <span>:</span>
                              <span className="text-right font-mono tabular-nums font-semibold">
                                {weekMeta.counts.A > 0 ? weekMeta.counts.A : ''}
                              </span>

                              <span>Sakit</span>
                              <span>:</span>
                              <span className="text-right font-mono tabular-nums font-semibold">
                                {weekMeta.counts.S > 0 ? weekMeta.counts.S : ''}
                              </span>

                              <span>Izin</span>
                              <span>:</span>
                              <span className="text-right font-mono tabular-nums font-semibold">
                                {weekMeta.counts.I > 0 ? weekMeta.counts.I : ''}
                              </span>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}

                  {/* 3 trailing blank rows matching printed book */}
                  {[0, 1, 2].map((blankIdx) => (
                    <tr key={`blank-${blankIdx}`} className="h-5">
                      <td className="border border-slate-900 bg-white" />
                      <td className="border border-slate-900 bg-white" />
                      {periodCols.map((p) => (
                        <td
                          key={p}
                          className="border border-slate-900 bg-white"
                        />
                      ))}
                      <td className="border border-slate-900 bg-white" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Right: Schedule Mini-Table (Hari | Kls | Jam) + PETUGAS */}
            <div className="flex flex-col justify-between">
              <div>
                <table className="w-full border-collapse border border-slate-900 text-[11px] text-slate-950">
                  <thead>
                    <tr className="h-7 bg-white">
                      <th className="w-16 border border-slate-900 px-1.5 py-1 text-center font-semibold">
                        Hari
                      </th>
                      <th className="w-12 border border-slate-900 px-1.5 py-1 text-center font-semibold">
                        Kls
                      </th>
                      <th className="border border-slate-900 px-1.5 py-1 text-center font-semibold">
                        Jam
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {miniScheduleRowsPadded.map((blk, idx) => (
                      <tr key={idx} className="h-6 bg-white">
                        <td className="border border-slate-900 px-1.5 font-medium">
                          {blk && blk.showDayLabel ? blk.dayLabel : ''}
                        </td>
                        <td className="border border-slate-900 px-1.5 text-center font-mono font-semibold tabular-nums">
                          {blk ? blk.classId : ''}
                        </td>
                        <td className="border border-slate-900 px-1.5 text-center font-mono tabular-nums">
                          {blk ? blk.jamText : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="no-print mt-2 text-[11px] text-slate-500">
                  Diambil otomatis dari Jadwal Induk ({scheduleSummary.totalHours} JP/minggu).
                </p>
              </div>

              {/* PETUGAS signature area */}
              <div className="mt-10 pb-8">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-950">
                  PETUGAS
                </p>
                <div className="mt-8 border-b border-slate-900 pb-1">
                  <input
                    type="text"
                    value={officerDraft}
                    onChange={(e) => setOfficerDraft(e.target.value)}
                    placeholder="Nama petugas piket..."
                    className="w-full bg-transparent text-xs font-medium text-slate-950 placeholder:text-slate-300 focus:outline-none print:placeholder:text-transparent"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom CATATAN Section */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-950">
                CATATAN :
              </p>
              <button
                type="button"
                onClick={() => void handleSaveNotesAndOfficer()}
                className="no-print inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Save className="h-3 w-3" />
                Simpan Catatan & Petugas
              </button>
            </div>
            <div className="relative mt-1">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex flex-col justify-between pt-6 pb-1"
              >
                <div className="border-b border-dashed border-slate-500" />
                <div className="border-b border-dashed border-slate-500" />
                <div className="border-b border-dashed border-slate-500" />
              </div>
              <textarea
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Tulis catatan rekapitulasi kehadiran guru bulan ini..."
                className="relative z-10 w-full resize-none bg-transparent text-xs leading-7 text-slate-950 placeholder:text-slate-300 focus:outline-none print:placeholder:text-transparent"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
