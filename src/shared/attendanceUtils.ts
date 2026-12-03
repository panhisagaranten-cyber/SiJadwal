import { getActiveDays } from './seedData';
import { getValidPeriodsForDay } from './scheduleUtils';
import type {
  AttendanceMark,
  DailyScheduleConfig,
  DayName,
  ScheduleGrid,
  ScheduleState,
} from './types';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const JS_DAY_TO_DAYNAME: DayName[] = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

const ATTENDANCE_SHEET_DAY_LABELS: Record<DayName, string> = {
  SENIN: 'SENIN',
  SELASA: 'SELASA',
  RABU: 'RABU',
  KAMIS: 'KAMIS',
  JUMAT: "JUM'AT",
  SABTU: 'SABTU',
  MINGGU: 'AHAD',
};

const ATTENDANCE_MINI_DAY_LABELS: Record<DayName, string> = {
  SENIN: 'Senin',
  SELASA: 'Selasa',
  RABU: 'Rabu',
  KAMIS: 'Kamis',
  JUMAT: "Jum'at",
  SABTU: 'Sabtu',
  MINGGU: 'Ahad',
};

export interface CalendarAttendanceRow {
  date: number;
  dayName: DayName;
  dayDisplay: string;
  weekIndex: number;
  isHoliday: boolean;
}

export interface WeekBlockSummary {
  weekIndex: number;
  startRowIdx: number;
  rowSpan: number;
  counts: Record<AttendanceMark, number>;
}

export interface TeacherScheduleBlockRow {
  day: DayName;
  dayLabel: string;
  showDayLabel: boolean;
  isDayStart: boolean;
  classId: string;
  startPeriod: number;
  endPeriod: number;
  jamText: string;
  hoursCount: number;
}

export function formatMonthKey(year: number, month1To12: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  if (!m) {
    return { year: 2026, month: 12 };
  }
  const year = Math.max(2020, Math.min(2099, Number(m[1])));
  const month = Math.max(1, Math.min(12, Number(m[2])));
  return { year, month };
}

export function getAttendanceMarkSymbol(mark?: AttendanceMark | null): string {
  switch (mark) {
    case 'H':
      return '✓';
    case 'I':
      return 'i';
    case 'S':
      return 'S';
    case 'A':
      return 'A';
    case 'T':
      return 'T';
    default:
      return '';
  }
}

export function getAttendanceMarkLabel(mark?: AttendanceMark | null): string {
  switch (mark) {
    case 'H':
      return 'Hadir (✓)';
    case 'I':
      return 'Izin (i)';
    case 'S':
      return 'Sakit (S)';
    case 'A':
      return 'Alfa (A)';
    case 'T':
      return 'Terlambat (T)';
    default:
      return 'Kosong';
  }
}

/**
 * Menghasilkan daftar tanggal 1..N dalam bulan terpilih lengkap dengan nama hari
 * dan pengelompokan blok pekan (berakhir setiap Jum'at seperti buku absen resmi).
 */
export function buildMonthAttendanceCalendar(
  monthKey: string,
  holidays?: DayName[]
): {
  year: number;
  month: number;
  monthName: string;
  daysInMonth: number;
  rows: CalendarAttendanceRow[];
  weekBlocks: Array<{ weekIndex: number; startIdx: number; rowSpan: number }>;
} {
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = new Date(year, month, 0).getDate();
  const holidaySet = new Set(holidays ?? ['JUMAT']);

  const rows: CalendarAttendanceRow[] = [];
  const weekBlocks: Array<{ weekIndex: number; startIdx: number; rowSpan: number }> = [];

  let currentWeek = 0;
  let blockStart = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const jsDay = new Date(year, month - 1, d).getDay();
    const dayName = JS_DAY_TO_DAYNAME[jsDay];
    rows.push({
      date: d,
      dayName,
      dayDisplay: ATTENDANCE_SHEET_DAY_LABELS[dayName],
      weekIndex: currentWeek,
      isHoliday: holidaySet.has(dayName),
    });

    const isWeekBoundary = dayName === 'JUMAT' || d === daysInMonth;
    if (isWeekBoundary) {
      weekBlocks.push({
        weekIndex: currentWeek,
        startIdx: blockStart,
        rowSpan: d - blockStart,
      });
      currentWeek += 1;
      blockStart = d;
    }
  }

  return {
    year,
    month,
    monthName: MONTH_NAMES_ID[month - 1] ?? 'Desember',
    daysInMonth,
    rows,
    weekBlocks,
  };
}

/**
 * Mengambil kelas yang diajar guru pada hari dan jam ke tertentu langsung dari state.grid.
 */
export function getTeacherSlotInGrid(
  grid: ScheduleGrid,
  day: DayName,
  period: number,
  teacherCode: string,
  holidays?: DayName[]
): { classId: string; subjectCode: string } | null {
  if (holidays?.includes(day)) return null;
  const row = grid[day]?.[period];
  if (!row) return null;
  for (const classId of Object.keys(row)) {
    const cell = row[classId];
    if (cell && cell.teacherCode === teacherCode) {
      return { classId, subjectCode: cell.subjectCode };
    }
  }
  return null;
}

/**
 * Menghitung jumlah kolom JAM KE minimal 10 (sesuai buku rekapitulasi) atau lebih jika jadwal memakai > 10 jam.
 */
export function getAttendancePeriodColumns(
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): number[] {
  let maxPeriod = 10;
  if (dailyTimeSlots) {
    for (const day of getActiveDays(holidays)) {
      for (const p of getValidPeriodsForDay(day, dailyTimeSlots)) {
        if (p > maxPeriod) maxPeriod = p;
      }
    }
  }
  const cols: number[] = [];
  for (let i = 1; i <= maxPeriod; i++) {
    cols.push(i);
  }
  return cols;
}

/**
 * Menyusun tabel ringkas jadwal mengajar guru (Hari | Kls | Jam) di panel kanan
 * dengan penggabungan jam berurutan di kelas yang sama (misal 1-2, 5-6, 7-8).
 */
export function computeTeacherScheduleBlocks(
  state: ScheduleState,
  teacherCode: string
): { rows: TeacherScheduleBlockRow[]; totalHours: number } {
  const activeDays = getActiveDays(state.holidays);
  const rows: TeacherScheduleBlockRow[] = [];
  let totalHours = 0;

  for (const day of activeDays) {
    const periods = getValidPeriodsForDay(day, state.dailyTimeSlots);
    const dayBlocks: Array<{ classId: string; startPeriod: number; endPeriod: number }> = [];

    for (const period of periods) {
      const match = getTeacherSlotInGrid(
        state.grid,
        day,
        period,
        teacherCode,
        state.holidays
      );
      if (!match) continue;
      totalHours += 1;

      const prev = dayBlocks[dayBlocks.length - 1];
      if (prev && prev.classId === match.classId && prev.endPeriod === period - 1) {
        prev.endPeriod = period;
      } else {
        dayBlocks.push({
          classId: match.classId,
          startPeriod: period,
          endPeriod: period,
        });
      }
    }

    dayBlocks.forEach((blk, idx) => {
      rows.push({
        day,
        dayLabel: ATTENDANCE_MINI_DAY_LABELS[day],
        showDayLabel: idx === 0,
        isDayStart: idx === 0,
        classId: blk.classId,
        startPeriod: blk.startPeriod,
        endPeriod: blk.endPeriod,
        jamText:
          blk.startPeriod === blk.endPeriod
            ? String(blk.startPeriod)
            : `${blk.startPeriod}-${blk.endPeriod}`,
        hoursCount: blk.endPeriod - blk.startPeriod + 1,
      });
    });
  }

  return { rows, totalHours };
}

export function computeAttendanceCountsForRows(
  rows: CalendarAttendanceRow[],
  marks: Record<string, AttendanceMark>,
  periodCols: number[]
): Record<AttendanceMark, number> {
  const counts: Record<AttendanceMark, number> = { H: 0, T: 0, A: 0, S: 0, I: 0 };
  for (const row of rows) {
    for (const p of periodCols) {
      const m = marks[`${row.date}-${p}`];
      if (m && m in counts) {
        counts[m] += 1;
      }
    }
  }
  return counts;
}
