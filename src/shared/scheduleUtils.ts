import {
  ACTIVE_PERIODS,
  createDefaultDailyTimeSlotsForDay,
  DAY_LABELS,
  DAYS,
  DEFAULT_HOLIDAYS,
  getActiveDays,
  inferSlotType,
} from './seedData';
import type {
  BulkSlotChange,
  ClassId,
  ClassInfo,
  DailyScheduleConfig,
  DayName,
  PeriodSlot,
  ScheduleGrid,
  ScheduleSlot,
  Teacher,
  TeacherDayRequest,
} from './types';

export function isPbmSlot(slot: PeriodSlot): boolean {
  return inferSlotType(slot) === 'pbm' && slot.period > 0;
}

export function getDaySlots(day: DayName, dailyTimeSlots?: DailyScheduleConfig): PeriodSlot[] {
  const configured = dailyTimeSlots?.[day];
  if (Array.isArray(configured) && configured.length > 0) {
    return configured;
  }
  return createDefaultDailyTimeSlotsForDay(day);
}

export function getValidPeriodsForDay(
  day: DayName,
  dailyTimeSlots?: DailyScheduleConfig
): number[] {
  const slots = getDaySlots(day, dailyTimeSlots);
  const periods = new Set<number>();
  for (const s of slots) {
    if (isPbmSlot(s)) {
      periods.add(s.period);
    }
  }
  return Array.from(periods).sort((a, b) => a - b);
}

export function getAllActivePbmPeriods(
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): number[] {
  if (!dailyTimeSlots) return ACTIVE_PERIODS;
  const set = new Set<number>();
  for (const day of getActiveDays(holidays)) {
    for (const p of getValidPeriodsForDay(day, dailyTimeSlots)) {
      set.add(p);
    }
  }
  const arr = Array.from(set).sort((a, b) => a - b);
  return arr.length > 0 ? arr : ACTIVE_PERIODS;
}

function hasPauseBetweenPeriods(
  day: DayName,
  startPeriod: number,
  endPeriod: number,
  dailyTimeSlots?: DailyScheduleConfig
): boolean {
  const slots = getDaySlots(day, dailyTimeSlots);
  const startIdx = slots.findIndex((s) => isPbmSlot(s) && s.period === startPeriod);
  const endIdx = slots.findIndex((s) => isPbmSlot(s) && s.period === endPeriod);
  if (startIdx < 0 || endIdx <= startIdx) return false;
  for (let i = startIdx + 1; i < endIdx; i++) {
    const type = inferSlotType(slots[i]);
    if (type === 'break' || type === 'prayer') return true;
  }
  return false;
}

export interface ConflictDetail {
  day: DayName;
  period: number;
  teacherCode: string;
  teacherName: string;
  classIds: ClassId[];
}

export function detectScheduleConflicts(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): {
  cellConflictMap: Map<string, ConflictDetail>;
  conflicts: ConflictDetail[];
} {
  const teacherMap = new Map(teachers.map((t) => [t.code, t]));
  const cellConflictMap = new Map<string, ConflictDetail>();
  const conflicts: ConflictDetail[] = [];

  for (const day of getActiveDays(holidays)) {
    for (const period of getValidPeriodsForDay(day, dailyTimeSlots)) {
      const byTeacher = new Map<string, ClassId[]>();
      const row = grid[day]?.[period];
      if (!row) continue;

      for (const cls of classes) {
        const slot = row[cls.id];
        if (!slot || !slot.teacherCode) continue;
        const list = byTeacher.get(slot.teacherCode) ?? [];
        list.push(cls.id);
        byTeacher.set(slot.teacherCode, list);
      }

      for (const [teacherCode, classIds] of byTeacher.entries()) {
        if (classIds.length > 1) {
          const teacher = teacherMap.get(teacherCode);
          const detail: ConflictDetail = {
            day,
            period,
            teacherCode,
            teacherName: teacher?.name ?? `Guru ${teacherCode}`,
            classIds,
          };
          conflicts.push(detail);
          for (const cid of classIds) {
            cellConflictMap.set(`${day}-${period}-${cid}`, detail);
          }
        }
      }
    }
  }

  return { cellConflictMap, conflicts };
}

function isTeacherFreeAt(
  grid: ScheduleGrid,
  classes: ClassInfo[],
  day: DayName,
  period: number,
  teacherCode: string,
  ignoreClassId?: ClassId
): boolean {
  const row = grid[day]?.[period];
  if (!row) return true;
  for (const cls of classes) {
    if (cls.id === ignoreClassId) continue;
    if (row[cls.id]?.teacherCode === teacherCode) {
      return false;
    }
  }
  return true;
}

export interface AutoResolveResult {
  changes: BulkSlotChange[];
  resolvedSummary: string[];
  unresolvedCount: number;
  lockedSkippedCount?: number;
}

export function autoResolveScheduleConflicts(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[],
  lockedTeacherCodes: string[] = []
): AutoResolveResult {
  const activeDays = getActiveDays(holidays);
  const lockedSet = new Set(lockedTeacherCodes);
  // Clone grid deeply for simulation
  const workingGrid = {} as ScheduleGrid;
  for (const day of DAYS) {
    workingGrid[day] = {};
    for (const p of getValidPeriodsForDay(day, dailyTimeSlots)) {
      workingGrid[day][p] = { ...(grid[day]?.[p] ?? {}) };
    }
  }

  const changesMap = new Map<string, BulkSlotChange>();
  const resolvedSummary: string[] = [];
  let unresolvedCount = 0;
  let lockedSkippedCount = 0;

  const recordChange = (day: DayName, period: number, classId: ClassId, slot: ScheduleSlot | null) => {
    workingGrid[day][period][classId] = slot;
    changesMap.set(`${day}-${period}-${classId}`, { day, period, classId, slot });
  };

  const { conflicts } = detectScheduleConflicts(
    workingGrid,
    teachers,
    classes,
    dailyTimeSlots,
    holidays
  );

  for (const conflict of conflicts) {
    if (lockedSet.has(conflict.teacherCode)) {
      unresolvedCount += Math.max(1, conflict.classIds.length - 1);
      lockedSkippedCount += Math.max(1, conflict.classIds.length - 1);
      continue;
    }

    // Keep first class, resolve every subsequent conflicting class
    for (let i = 1; i < conflict.classIds.length; i++) {
      const targetClassId = conflict.classIds[i];
      const currentSlot = workingGrid[conflict.day]?.[conflict.period]?.[targetClassId];
      if (!currentSlot) continue;

      let fixed = false;

      // Strategy 1: Swap with another period in the SAME class where both teachers are free
      outerSwap: for (const d2 of activeDays) {
        for (const p2 of getValidPeriodsForDay(d2, dailyTimeSlots)) {
          if (d2 === conflict.day && p2 === conflict.period) continue;
          const slot2 = workingGrid[d2]?.[p2]?.[targetClassId] ?? null;

          // Never move or swap a slot belonging to a locked teacher
          if (slot2 && lockedSet.has(slot2.teacherCode)) {
            continue;
          }

          // Check if our conflicted teacher is free at (d2, p2)
          if (!isTeacherFreeAt(workingGrid, classes, d2, p2, currentSlot.teacherCode, targetClassId)) {
            continue;
          }

          if (!slot2) {
            // Empty slot found — move here!
            recordChange(d2, p2, targetClassId, {
              ...currentSlot,
              note: 'Dipindah otomatis (bebas bentrok)',
            });
            recordChange(conflict.day, conflict.period, targetClassId, null);
            resolvedSummary.push(
              `[${currentSlot.teacherCode}] Kelas ${targetClassId}: dipindah dari ${conflict.day} Jam ${conflict.period} ke ${d2} Jam ${p2}`
            );
            fixed = true;
            break outerSwap;
          } else if (
            slot2.teacherCode !== currentSlot.teacherCode &&
            isTeacherFreeAt(
              workingGrid,
              classes,
              conflict.day,
              conflict.period,
              slot2.teacherCode,
              targetClassId
            )
          ) {
            // Safe 2-way period swap within the same class!
            recordChange(d2, p2, targetClassId, {
              ...currentSlot,
              note: 'Ditukar otomatis (bebas bentrok)',
            });
            recordChange(conflict.day, conflict.period, targetClassId, {
              ...slot2,
              note: 'Ditukar otomatis (bebas bentrok)',
            });
            resolvedSummary.push(
              `Kelas ${targetClassId}: menukar [${currentSlot.teacherCode}] (${conflict.day} J${conflict.period}) ↔ [${slot2.teacherCode}] (${d2} J${p2})`
            );
            fixed = true;
            break outerSwap;
          }
        }
      }

      // Strategy 2: Assign an available same-subject unlocked teacher at (conflict.day, conflict.period)
      if (!fixed) {
        const subTeacher = teachers.find(
          (t) =>
            !lockedSet.has(t.code) &&
            t.code !== currentSlot.teacherCode &&
            t.subjectCode === currentSlot.subjectCode &&
            isTeacherFreeAt(workingGrid, classes, conflict.day, conflict.period, t.code)
        );
        if (subTeacher) {
          recordChange(conflict.day, conflict.period, targetClassId, {
            teacherCode: subTeacher.code,
            subjectCode: subTeacher.subjectCode,
            note: `Pengganti otomatis dari [${currentSlot.teacherCode}]`,
          });
          resolvedSummary.push(
            `${conflict.day} J${conflict.period} Kelas ${targetClassId}: [${currentSlot.teacherCode}] dialihkan ke [${subTeacher.code}] ${subTeacher.shortName}`
          );
          fixed = true;
        }
      }

      if (!fixed) {
        unresolvedCount += 1;
      }
    }
  }

  return {
    changes: Array.from(changesMap.values()).filter((ch) => {
      const prev = grid[ch.day]?.[ch.period]?.[ch.classId];
      if (prev && lockedSet.has(prev.teacherCode)) return false;
      if (ch.slot && lockedSet.has(ch.slot.teacherCode)) return false;
      return true;
    }),
    resolvedSummary,
    unresolvedCount,
    lockedSkippedCount,
  };
}

export interface TeacherWorkloadRow {
  teacher: Teacher;
  byClass: Record<ClassId, number>;
  targetByClass: Record<ClassId, number>;
  mismatchedClasses: ClassId[];
  totalHours: number;
  targetHours: number;
  diffHours: number;
  isMismatch: boolean;
}

export function computeWorkloadMatrix(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  targetClassWorkloads: Record<string, Record<ClassId, number>>,
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): TeacherWorkloadRow[] {
  const counts = new Map<string, Record<ClassId, number>>();

  const makeEmpty = (): Record<ClassId, number> => {
    const r = {} as Record<ClassId, number>;
    for (const cls of classes) r[cls.id] = 0;
    return r;
  };

  for (const t of teachers) {
    counts.set(t.code, makeEmpty());
  }

  for (const day of getActiveDays(holidays)) {
    for (const period of getValidPeriodsForDay(day, dailyTimeSlots)) {
      const row = grid[day]?.[period];
      if (!row) continue;
      for (const cls of classes) {
        const slot = row[cls.id];
        if (!slot || !slot.teacherCode) continue;
        let rec = counts.get(slot.teacherCode);
        if (!rec) {
          rec = makeEmpty();
          counts.set(slot.teacherCode, rec);
        }
        rec[cls.id] = (rec[cls.id] ?? 0) + 1;
      }
    }
  }

  return teachers.map((teacher) => {
    const byClass = counts.get(teacher.code) ?? makeEmpty();
    const rawTargetRow = targetClassWorkloads?.[teacher.code];
    const targetByClass = makeEmpty();
    const mismatchedClasses: ClassId[] = [];

    for (const cls of classes) {
      const actual = byClass[cls.id] ?? 0;
      const target =
        rawTargetRow && typeof rawTargetRow[cls.id] === 'number' ? rawTargetRow[cls.id] : actual;
      targetByClass[cls.id] = target;
      if (actual !== target) {
        mismatchedClasses.push(cls.id);
      }
    }

    const totalHours = classes.reduce((acc, c) => acc + (byClass[c.id] || 0), 0);
    const targetHours = classes.reduce((acc, c) => acc + (targetByClass[c.id] || 0), 0);
    const diffHours = totalHours - targetHours;
    return {
      teacher,
      byClass,
      targetByClass,
      mismatchedClasses,
      totalHours,
      targetHours,
      diffHours,
      isMismatch: diffHours !== 0 || mismatchedClasses.length > 0,
    };
  });
}

export interface TeacherCardSlot {
  day: DayName;
  period: number;
  time: string;
  entries: Array<{
    classId: ClassId;
    classRoman: string;
    subjectCode: string;
    subjectName: string;
  }>;
}

export function getTeacherWeeklySchedule(
  grid: ScheduleGrid,
  teacherCode: string,
  teachers: Teacher[],
  classes: ClassInfo[],
  dailyTimeSlots?: DailyScheduleConfig
): Record<DayName, TeacherCardSlot[]> {
  const teacher = teachers.find((t) => t.code === teacherCode);
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const result = {} as Record<DayName, TeacherCardSlot[]>;

  for (const day of DAYS) {
    const daySlots: TeacherCardSlot[] = [];
    for (const pSlot of getDaySlots(day, dailyTimeSlots)) {
      if (!isPbmSlot(pSlot)) continue;

      const row = grid[day]?.[pSlot.period];
      const entries: TeacherCardSlot['entries'] = [];
      if (row) {
        for (const cls of classes) {
          const cell = row[cls.id];
          if (cell && cell.teacherCode === teacherCode) {
            const cInfo = classMap.get(cls.id);
            entries.push({
              classId: cls.id,
              classRoman: cInfo?.roman ?? cls.id,
              subjectCode: cell.subjectCode,
              subjectName: teacher?.subjectName ?? cell.subjectCode,
            });
          }
        }
      }
      daySlots.push({
        day,
        period: pSlot.period,
        time: pSlot.time,
        entries,
      });
    }
    result[day] = daySlots;
  }

  return result;
}

export interface ClassCardSlot {
  day: DayName;
  period: number;
  time: string;
  teacherCode: string | null;
  teacherName: string | null;
  teacherShortName: string | null;
  subjectCode: string | null;
  subjectName: string | null;
}

export function getClassWeeklySchedule(
  grid: ScheduleGrid,
  classId: ClassId,
  teachers: Teacher[],
  dailyTimeSlots?: DailyScheduleConfig
): Record<DayName, ClassCardSlot[]> {
  const teacherMap = new Map(teachers.map((t) => [t.code, t]));
  const result = {} as Record<DayName, ClassCardSlot[]>;

  for (const day of DAYS) {
    const daySlots: ClassCardSlot[] = [];
    for (const pSlot of getDaySlots(day, dailyTimeSlots)) {
      if (!isPbmSlot(pSlot)) continue;

      const cell = grid[day]?.[pSlot.period]?.[classId] ?? null;
      const teacher = cell ? teacherMap.get(cell.teacherCode) : undefined;
      daySlots.push({
        day,
        period: pSlot.period,
        time: pSlot.time,
        teacherCode: cell?.teacherCode ?? null,
        teacherName: teacher?.name ?? null,
        teacherShortName: teacher?.shortName ?? null,
        subjectCode: cell?.subjectCode ?? null,
        subjectName: teacher?.subjectName ?? cell?.subjectCode ?? null,
      });
    }
    result[day] = daySlots;
  }

  return result;
}

export function getJsDayToSchoolDay(date: Date): DayName {
  const jsDay = date.getDay();
  switch (jsDay) {
    case 1:
      return 'SENIN';
    case 2:
      return 'SELASA';
    case 3:
      return 'RABU';
    case 4:
      return 'KAMIS';
    case 5:
      return 'JUMAT';
    case 6:
      return 'SABTU';
    case 0:
    default:
      return 'MINGGU';
  }
}

export interface SessionStatus {
  isHoliday: boolean;
  day: DayName | null;
  currentSlot: PeriodSlot | null;
  nextSlot: PeriodSlot | null;
  minutesUntilNext: number | null;
  statusText: string;
}

export function getSlotDisplayName(slot: PeriodSlot, day: DayName): string {
  const sType = inferSlotType(slot);
  if (sType === 'prayer') {
    return slot.title?.trim() || 'Waktu Sholat';
  }
  if (sType === 'break') {
    return slot.title?.trim() || 'Waktu Istirahat';
  }
  if (sType === 'ceremony') {
    return (
      slot.title?.trim() ||
      (day === 'SENIN' ? 'Upacara Bendera' : day === 'JUMAT' ? 'Yasinan / Pembiasaan' : 'Literasi Pagi')
    );
  }
  return `Jam Pelajaran Ke-${slot.period}`;
}

export function getSchoolSessionStatus(
  day: DayName | null,
  minutesOfDay: number,
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): SessionStatus {
  const holidayList = Array.isArray(holidays) ? holidays : DEFAULT_HOLIDAYS;
  if (!day || holidayList.includes(day)) {
    return {
      isHoliday: true,
      day,
      currentSlot: null,
      nextSlot: null,
      minutesUntilNext: null,
      statusText: day ? `Hari ${DAY_LABELS[day]} — Libur Sekolah` : 'Hari Libur Sekolah',
    };
  }

  const validSlots = [...getDaySlots(day, dailyTimeSlots)].sort(
    (a, b) => a.startMinutes - b.startMinutes
  );

  const currentSlot =
    validSlots.find((s) => minutesOfDay >= s.startMinutes && minutesOfDay < s.endMinutes) ?? null;

  const nextSlot = validSlots.find((s) => s.startMinutes > minutesOfDay) ?? null;
  const minutesUntilNext = nextSlot ? nextSlot.startMinutes - minutesOfDay : null;

  let statusText = 'Di Luar Jam KBM';
  if (currentSlot) {
    statusText = getSlotDisplayName(currentSlot, day);
  } else if (nextSlot && minutesUntilNext !== null && minutesUntilNext <= 60) {
    statusText = `Persiapan Menuju ${getSlotDisplayName(nextSlot, day)}`;
  }

  return {
    isHoliday: false,
    day,
    currentSlot,
    nextSlot,
    minutesUntilNext,
    statusText,
  };
}

export function getRequiredBlockSizes(hours: number): number[] {
  if (hours <= 0) return [];
  if (hours === 1) return [1];
  if (hours === 2) return [2];
  if (hours === 3) return [3];
  if (hours === 4) return [2, 2];
  if (hours === 5) return [3, 2];
  if (hours === 6) return [2, 2, 2];

  const blocks: number[] = [];
  let rem = hours;
  while (rem > 0) {
    if (rem === 4) {
      blocks.push(2, 2);
      rem = 0;
    } else if (rem === 2) {
      blocks.push(2);
      rem = 0;
    } else if (rem >= 3) {
      blocks.push(3);
      rem -= 3;
    } else {
      blocks.push(rem);
      rem = 0;
    }
  }
  return blocks;
}

export interface DayRun {
  day: DayName;
  startPeriod: number;
  length: number;
  teacherCode: string;
  subjectCode: string;
}

function getTeacherRunsInClass(
  grid: ScheduleGrid,
  classId: ClassId,
  teacherCode: string,
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): DayRun[] {
  const runs: DayRun[] = [];
  for (const day of getActiveDays(holidays)) {
    const valid = getValidPeriodsForDay(day, dailyTimeSlots);
    let currentStart = -1;
    let currentLen = 0;
    let currentSubj = '-';

    for (const p of valid) {
      const slot = grid[day]?.[p]?.[classId];
      if (slot && slot.teacherCode === teacherCode) {
        if (currentLen === 0) {
          currentStart = p;
          currentLen = 1;
          currentSubj = slot.subjectCode;
        } else {
          currentLen += 1;
        }
      } else if (currentLen > 0) {
        runs.push({
          day,
          startPeriod: currentStart,
          length: currentLen,
          teacherCode,
          subjectCode: currentSubj,
        });
        currentLen = 0;
      }
    }
    if (currentLen > 0) {
      runs.push({
        day,
        startPeriod: currentStart,
        length: currentLen,
        teacherCode,
        subjectCode: currentSubj,
      });
    }
  }
  return runs;
}

function isRunsMatchingRequiredBlocks(runs: DayRun[], targetHours: number): boolean {
  const actualTotal = runs.reduce((s, r) => s + r.length, 0);
  if (actualTotal !== targetHours) return false;
  if (targetHours === 0) return runs.length === 0;

  const expected = [...getRequiredBlockSizes(targetHours)].sort((a, b) => a - b);
  const actual = runs.map((r) => r.length).sort((a, b) => a - b);
  if (expected.length !== actual.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (expected[i] !== actual[i]) return false;
  }

  // Must be on distinct days so blocks of same teacher in same class aren't split on same day
  const uniqueDays = new Set(runs.map((r) => r.day));
  return uniqueDays.size === runs.length;
}

export interface BlockViolation {
  classId: ClassId;
  teacherCode: string;
  teacherName: string;
  actualHours: number;
  targetHours: number;
  actualBlocks: number[];
  expectedBlocks: number[];
}

export function detectBlockViolations(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  targetClassWorkloads: Record<string, Record<ClassId, number>>,
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): BlockViolation[] {
  const teacherMap = new Map(teachers.map((t) => [t.code, t]));
  const violations: BlockViolation[] = [];
  const activeDays = getActiveDays(holidays);

  for (const cls of classes) {
    const relevantTeachers = new Set<string>();
    for (const t of teachers) {
      if ((targetClassWorkloads[t.code]?.[cls.id] ?? 0) > 0) {
        relevantTeachers.add(t.code);
      }
    }
    for (const day of activeDays) {
      for (const p of getValidPeriodsForDay(day, dailyTimeSlots)) {
        const tc = grid[day]?.[p]?.[cls.id]?.teacherCode;
        if (tc) relevantTeachers.add(tc);
      }
    }

    for (const tCode of relevantTeachers) {
      const runs = getTeacherRunsInClass(grid, cls.id, tCode, dailyTimeSlots, holidays);
      const actualHours = runs.reduce((s, r) => s + r.length, 0);
      const targetHours =
        typeof targetClassWorkloads[tCode]?.[cls.id] === 'number'
          ? targetClassWorkloads[tCode][cls.id]
          : actualHours;

      if (!isRunsMatchingRequiredBlocks(runs, targetHours)) {
        const teacher = teacherMap.get(tCode);
        violations.push({
          classId: cls.id,
          teacherCode: tCode,
          teacherName: teacher?.shortName ?? `Guru ${tCode}`,
          actualHours,
          targetHours,
          actualBlocks: runs.map((r) => r.length),
          expectedBlocks: getRequiredBlockSizes(targetHours),
        });
      }
    }
  }

  return violations;
}

export interface ClassLearningLoadRow {
  classInfo: ClassInfo;
  actualHours: number;
  teacherTargetHours: number;
  targetLearningHours: number;
  maxAvailableHours: number;
  deficitHours: number;
  diffFromTarget: number;
  isUnderloaded: boolean;
  isMismatch: boolean;
}

export function computeClassLearningLoad(
  grid: ScheduleGrid,
  classes: ClassInfo[],
  targetClassWorkloads: Record<string, Record<ClassId, number>>,
  targetClassLearningHours: Record<ClassId, number>,
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): ClassLearningLoadRow[] {
  const activeDays = getActiveDays(holidays);
  const maxAvailableHours = activeDays.reduce(
    (acc, d) => acc + getValidPeriodsForDay(d, dailyTimeSlots).length,
    0
  );

  return classes.map((classInfo) => {
    let actualHours = 0;
    for (const day of activeDays) {
      for (const period of getValidPeriodsForDay(day, dailyTimeSlots)) {
        if (grid[day]?.[period]?.[classInfo.id]) {
          actualHours += 1;
        }
      }
    }

    let teacherTargetHours = 0;
    for (const tCode of Object.keys(targetClassWorkloads ?? {})) {
      teacherTargetHours += targetClassWorkloads[tCode]?.[classInfo.id] ?? 0;
    }

    const targetLearningHours =
      typeof targetClassLearningHours?.[classInfo.id] === 'number'
        ? targetClassLearningHours[classInfo.id]
        : maxAvailableHours;

    const deficitHours = Math.max(0, targetLearningHours - actualHours);
    const diffFromTarget = actualHours - targetLearningHours;

    return {
      classInfo,
      actualHours,
      teacherTargetHours,
      targetLearningHours,
      maxAvailableHours,
      deficitHours,
      diffFromTarget,
      isUnderloaded: actualHours < targetLearningHours,
      isMismatch: actualHours !== targetLearningHours,
    };
  });
}

export function isDayAllowedByRequest(day: DayName, req?: TeacherDayRequest): boolean {
  if (!req || req.status === 'rejected') return true;
  if (req.avoidDays && req.avoidDays.includes(day)) return false;
  if (req.preferredDays && req.preferredDays.length > 0) {
    return req.preferredDays.includes(day);
  }
  return true;
}

export interface TeacherDayViolationSlot {
  day: DayName;
  period: number;
  classId: ClassId;
  reason: 'avoid' | 'not_preferred';
}

export interface TeacherDayRequestAudit {
  request: TeacherDayRequest;
  teacher?: Teacher;
  hoursByDay: Record<DayName, number>;
  totalScheduledHours: number;
  matchedHours: number;
  violatingSlots: TeacherDayViolationSlot[];
  isSatisfied: boolean;
}

export function auditTeacherDayRequests(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  requests: TeacherDayRequest[],
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[]
): TeacherDayRequestAudit[] {
  const teacherMap = new Map(teachers.map((t) => [t.code, t]));
  const activeDays = getActiveDays(holidays);

  return requests.map((request) => {
    const hoursByDay: Record<DayName, number> = {
      SENIN: 0,
      SELASA: 0,
      RABU: 0,
      KAMIS: 0,
      JUMAT: 0,
      SABTU: 0,
      MINGGU: 0,
    };
    let totalScheduledHours = 0;
    let matchedHours = 0;
    const violatingSlots: TeacherDayViolationSlot[] = [];

    for (const day of activeDays) {
      for (const period of getValidPeriodsForDay(day, dailyTimeSlots)) {
        const row = grid[day]?.[period];
        if (!row) continue;
        for (const cls of classes) {
          const slot = row[cls.id];
          if (slot && slot.teacherCode === request.teacherCode) {
            totalScheduledHours += 1;
            hoursByDay[day] += 1;
            if (isDayAllowedByRequest(day, request)) {
              matchedHours += 1;
            } else {
              violatingSlots.push({
                day,
                period,
                classId: cls.id,
                reason: request.avoidDays.includes(day) ? 'avoid' : 'not_preferred',
              });
            }
          }
        }
      }
    }

    return {
      request,
      teacher: teacherMap.get(request.teacherCode),
      hoursByDay,
      totalScheduledHours,
      matchedHours,
      violatingSlots,
      isSatisfied: request.status !== 'rejected' && violatingSlots.length === 0,
    };
  });
}

export interface AutoRepairWorkloadResult {
  changes: BulkSlotChange[];
  repairedCount: number;
  remainingIssues: number;
  satisfiedRequestTeacherCodes: string[];
  lockedTeacherCount?: number;
  summary: string[];
}

interface BlockPlacement {
  id: string;
  classId: ClassId;
  teacherCode: string;
  subjectCode: string;
  size: number;
  day: DayName;
  startPeriod: number;
  locked: boolean;
}

export function autoRepairScheduleFromWorkloads(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  targetClassWorkloads: Record<string, Record<ClassId, number>>,
  teacherDayRequests: TeacherDayRequest[] = [],
  dailyTimeSlots?: DailyScheduleConfig,
  holidays?: DayName[],
  lockedTeacherCodes: string[] = []
): AutoRepairWorkloadResult {
  const teacherMap = new Map(teachers.map((t) => [t.code, t]));
  const lockedSet = new Set(lockedTeacherCodes);
  const activeDays = getActiveDays(holidays);
  const activePeriodsAll = getAllActivePbmPeriods(dailyTimeSlots, holidays);
  const activeRequestByTeacher = new Map<string, TeacherDayRequest>();
  for (const req of teacherDayRequests) {
    if (req.status !== 'rejected') {
      activeRequestByTeacher.set(req.teacherCode, req);
    }
  }

  const teacherTotalTarget = new Map<string, number>();
  for (const t of teachers) {
    let sum = 0;
    for (const c of classes) sum += targetClassWorkloads[t.code]?.[c.id] ?? 0;
    teacherTotalTarget.set(t.code, sum);
  }

  const workingGrid = {} as ScheduleGrid;
  const teacherBusy = {} as Record<DayName, Record<number, Set<string>>>;
  const pinnedTeacherBusy = {} as Record<DayName, Record<number, Set<string>>>;
  for (const day of DAYS) {
    workingGrid[day] = {};
    teacherBusy[day] = {};
    pinnedTeacherBusy[day] = {};
    for (const p of activePeriodsAll) {
      workingGrid[day][p] = {};
      teacherBusy[day][p] = new Set<string>();
      pinnedTeacherBusy[day][p] = new Set<string>();
    }
  }

  // Pin every slot belonging to a locked teacher so automatic repair cannot shift or delete them
  const pinnedCells = new Set<string>();
  const pinnedEntries: Array<{
    day: DayName;
    period: number;
    classId: ClassId;
    slot: ScheduleSlot;
  }> = [];
  for (const day of activeDays) {
    for (const p of getValidPeriodsForDay(day, dailyTimeSlots)) {
      const row = grid[day]?.[p];
      if (!row) continue;
      for (const cls of classes) {
        const slot = row[cls.id];
        if (slot && lockedSet.has(slot.teacherCode)) {
          pinnedCells.add(`${day}-${p}-${cls.id}`);
          if (!pinnedTeacherBusy[day][p]) pinnedTeacherBusy[day][p] = new Set<string>();
          pinnedTeacherBusy[day][p].add(slot.teacherCode);
          pinnedEntries.push({ day, period: p, classId: cls.id, slot: { ...slot } });
        }
      }
    }
  }

  const reapplyPinned = () => {
    for (const entry of pinnedEntries) {
      if (!workingGrid[entry.day][entry.period]) workingGrid[entry.day][entry.period] = {};
      if (!teacherBusy[entry.day][entry.period]) {
        teacherBusy[entry.day][entry.period] = new Set<string>();
      }
      workingGrid[entry.day][entry.period][entry.classId] = { ...entry.slot };
      teacherBusy[entry.day][entry.period].add(entry.slot.teacherCode);
    }
  };
  reapplyPinned();

  const placedBlocks: BlockPlacement[] = [];
  const pendingBlocks: Array<{
    id: string;
    classId: ClassId;
    teacherCode: string;
    subjectCode: string;
    size: number;
  }> = [];

  const canPlaceInWorking = (
    day: DayName,
    startPeriod: number,
    size: number,
    classId: ClassId,
    teacherCode: string
  ): boolean => {
    const valid = getValidPeriodsForDay(day, dailyTimeSlots);
    const maxP = valid[valid.length - 1] ?? 0;
    if (startPeriod < 1 || startPeriod + size - 1 > maxP) return false;
    for (let offset = 0; offset < size; offset++) {
      const p = startPeriod + offset;
      if (!valid.includes(p)) return false;
      if (pinnedCells.has(`${day}-${p}-${classId}`)) return false;
      if (workingGrid[day][p]?.[classId]) return false;
      if (teacherBusy[day][p]?.has(teacherCode)) return false;
    }
    return true;
  };

  const placeBlock = (b: BlockPlacement) => {
    for (let offset = 0; offset < b.size; offset++) {
      const p = b.startPeriod + offset;
      if (!workingGrid[b.day][p]) workingGrid[b.day][p] = {};
      if (!teacherBusy[b.day][p]) teacherBusy[b.day][p] = new Set<string>();
      workingGrid[b.day][p][b.classId] = {
        teacherCode: b.teacherCode,
        subjectCode: b.subjectCode,
      };
      teacherBusy[b.day][p].add(b.teacherCode);
    }
    placedBlocks.push(b);
  };

  const removeBlock = (b: BlockPlacement) => {
    for (let offset = 0; offset < b.size; offset++) {
      const p = b.startPeriod + offset;
      if (workingGrid[b.day][p]) delete workingGrid[b.day][p][b.classId];
      teacherBusy[b.day][p]?.delete(b.teacherCode);
    }
    const idx = placedBlocks.indexOf(b);
    if (idx >= 0) placedBlocks.splice(idx, 1);
  };

  // Step 1: Collect all required teacher-class demands & preserve already-valid blocks
  let seq = 0;
  for (const cls of classes) {
    for (const teacher of teachers) {
      if (lockedSet.has(teacher.code)) continue;
      const targetHours = targetClassWorkloads[teacher.code]?.[cls.id] ?? 0;
      if (targetHours <= 0) continue;

      const existingRuns = getTeacherRunsInClass(grid, cls.id, teacher.code, dailyTimeSlots, holidays);
      const dayReq = activeRequestByTeacher.get(teacher.code);
      const canPreserve =
        isRunsMatchingRequiredBlocks(existingRuns, targetHours) &&
        existingRuns.every(
          (run) =>
            isDayAllowedByRequest(run.day, dayReq) &&
            canPlaceInWorking(run.day, run.startPeriod, run.length, cls.id, teacher.code)
        );

      if (canPreserve) {
        for (const run of existingRuns) {
          placeBlock({
            id: `blk-${++seq}`,
            classId: cls.id,
            teacherCode: teacher.code,
            subjectCode: run.subjectCode || teacher.subjectCode || '-',
            size: run.length,
            day: run.day,
            startPeriod: run.startPeriod,
            locked: true,
          });
        }
      } else {
        const blockSizes = getRequiredBlockSizes(targetHours);
        const subj = existingRuns[0]?.subjectCode || teacher.subjectCode || '-';
        for (const size of blockSizes) {
          pendingBlocks.push({
            id: `blk-${++seq}`,
            classId: cls.id,
            teacherCode: teacher.code,
            subjectCode: subj,
            size,
          });
        }
      }
    }
  }

  const countRemainingOnesInClass = (classId: ClassId) =>
    pendingBlocks.filter((b) => b.classId === classId && b.size === 1).length;

  const scoreCandidate = (
    day: DayName,
    startPeriod: number,
    size: number,
    classId: ClassId,
    teacherCode: string,
    remainingOnes: number
  ): number => {
    const valid = getValidPeriodsForDay(day, dailyTimeSlots);
    const maxP = valid[valid.length - 1] ?? 0;
    let score = 1000;

    const sameDayCount = placedBlocks.filter(
      (b) => b.classId === classId && b.teacherCode === teacherCode && b.day === day
    ).length;
    if (sameDayCount > 0) score -= 600 * sameDayCount;

    const crossesBreak = hasPauseBetweenPeriods(
      day,
      startPeriod,
      startPeriod + size - 1,
      dailyTimeSlots
    );
    if (crossesBreak) score -= 20;

    let emptyRun = 0;
    let oneGaps = 0;
    let totalEmptyAfter = 0;
    for (let p = 1; p <= maxP; p++) {
      const willBeOccupied =
        Boolean(workingGrid[day][p][classId]) ||
        (p >= startPeriod && p < startPeriod + size);
      if (!willBeOccupied) {
        emptyRun += 1;
        totalEmptyAfter += 1;
      } else if (emptyRun > 0) {
        if (emptyRun === 1) oneGaps += 1;
        emptyRun = 0;
      }
    }
    if (emptyRun === 1) oneGaps += 1;

    if (oneGaps > 0) {
      if (remainingOnes === 0) score -= 240 * oneGaps;
      else if (oneGaps > 1) score -= 140 * (oneGaps - 1);
      else score -= 15;
    }

    // Parity rule: odd-sized blocks (3 or 1) should pair with an already-odd day, or avoid creating odd leftovers when no 3/1 blocks remain
    const totalEmptyBefore = totalEmptyAfter + size;
    if (size % 2 === 1) {
      if (totalEmptyBefore % 2 === 1) {
        // Placing a 3-block or 1-block onto an already-odd day makes the remainder EVEN!
        score += 220;
      } else if (valid.length <= 4 && size === 3 && remainingOnes === 0) {
        score -= 220;
      } else if (totalEmptyAfter === 0) {
        score += 180;
      }
    } else if (totalEmptyAfter % 2 === 0 && oneGaps === 0) {
      // Placing a 2-block keeping day parity even
      score += 40;
    }

    if (startPeriod === 1 || startPeriod === 5 || startPeriod + size - 1 === maxP) {
      score += 10;
    }

    const req = activeRequestByTeacher.get(teacherCode);
    if (req) {
      if (isDayAllowedByRequest(day, req)) {
        score += 1200;
      } else {
        score -= req.avoidDays.includes(day) ? 1800 : 1200;
      }
    }

    return score;
  };

  const findBestPlacement = (
    item: { classId: ClassId; teacherCode: string; size: number },
    allowSameDayFallback: boolean,
    allowNonPreferredDay = false
  ): { day: DayName; startPeriod: number; score: number } | null => {
    const remOnes = countRemainingOnesInClass(item.classId);
    const req = activeRequestByTeacher.get(item.teacherCode);
    let best: { day: DayName; startPeriod: number; score: number } | null = null;

    for (const day of activeDays) {
      if (!allowNonPreferredDay && !isDayAllowedByRequest(day, req)) {
        continue;
      }
      if (!allowSameDayFallback) {
        const sameDay = placedBlocks.some(
          (b) => b.classId === item.classId && b.teacherCode === item.teacherCode && b.day === day
        );
        if (sameDay) continue;
      }
      const valid = getValidPeriodsForDay(day, dailyTimeSlots);
      const maxP = valid[valid.length - 1] ?? 0;
      for (let start = 1; start <= maxP - item.size + 1; start++) {
        if (!canPlaceInWorking(day, start, item.size, item.classId, item.teacherCode)) continue;
        const sc = scoreCandidate(day, start, item.size, item.classId, item.teacherCode, remOnes);
        if (!best || sc > best.score) {
          best = { day, startPeriod: start, score: sc };
        }
      }
    }
    return best;
  };

  const tryPlaceItem = (
    item: (typeof pendingBlocks)[number],
    allowNonPreferredDay = false
  ): boolean => {
    const cand = findBestPlacement(item, false, allowNonPreferredDay);
    if (!cand) return false;
    placeBlock({
      ...item,
      day: cand.day,
      startPeriod: cand.startPeriod,
      locked: false,
    });
    return true;
  };

  // Sort pending blocks: constrained teachers (day requests) and highest-hour teachers first, then largest blocks
  pendingBlocks.sort((a, b) => {
    const reqA = activeRequestByTeacher.has(a.teacherCode) ? 1 : 0;
    const reqB = activeRequestByTeacher.has(b.teacherCode) ? 1 : 0;
    if (reqB !== reqA) return reqB - reqA;
    return (
      (teacherTotalTarget.get(b.teacherCode) ?? 0) -
        (teacherTotalTarget.get(a.teacherCode) ?? 0) ||
      b.size - a.size ||
      a.classId.localeCompare(b.classId)
    );
  });

  const unplaced: typeof pendingBlocks = [];
  for (const item of pendingBlocks) {
    if (!tryPlaceItem(item)) {
      unplaced.push(item);
    }
  }

  // Step 2: Try intra-class + cross-class block displacement to fit every remaining block
  const tryDisplaceAndPlace = (
    item: {
      id: string;
      classId: ClassId;
      teacherCode: string;
      subjectCode: string;
      size: number;
    },
    maxDepth = 1
  ): boolean => {
    for (const day of activeDays) {
      if (!isDayAllowedByRequest(day, activeRequestByTeacher.get(item.teacherCode))) {
        continue;
      }
      const sameDay = placedBlocks.some(
        (b) =>
          b.classId === item.classId && b.teacherCode === item.teacherCode && b.day === day
      );
      if (sameDay) continue;

      const valid = getValidPeriodsForDay(day, dailyTimeSlots);
      const maxP = valid[valid.length - 1] ?? 0;

      for (let start = 1; start <= maxP - item.size + 1; start++) {
        let hitsPinned = false;
        for (let off = 0; off < item.size; off++) {
          const p = start + off;
          if (
            !valid.includes(p) ||
            pinnedCells.has(`${day}-${p}-${item.classId}`) ||
            pinnedTeacherBusy[day]?.[p]?.has(item.teacherCode)
          ) {
            hitsPinned = true;
            break;
          }
        }
        if (hitsPinned) continue;

        // Find all blocks conflicting with (day, start..start+size-1) in EITHER classId OR teacherCode
        const conflictingSet = new Set<BlockPlacement>();
        for (let off = 0; off < item.size; off++) {
          const p = start + off;
          for (const b of placedBlocks) {
            if (b.day !== day) continue;
            const hitsPeriod = p >= b.startPeriod && p < b.startPeriod + b.size;
            if (!hitsPeriod) continue;
            if (b.classId === item.classId || b.teacherCode === item.teacherCode) {
              conflictingSet.add(b);
            }
          }
        }

        const blockers = Array.from(conflictingSet);
        if (blockers.length === 0) continue;
        if (maxDepth >= 2 ? blockers.length > 2 : blockers.length > 3) continue;

        // Snapshot placedBlocks when maxDepth > 1 for clean atomic rollback
        const snapshotPlaced = maxDepth > 1 ? placedBlocks.map((b) => ({ ...b })) : null;

        // Remove blockers, place item, and try to relocate all blockers
        for (const bl of blockers) removeBlock(bl);
        const candidate: BlockPlacement = {
          ...item,
          day,
          startPeriod: start,
          locked: false,
        };
        placeBlock(candidate);

        const movedList: BlockPlacement[] = [];
        let allMoved = true;
        const sortedBlockers = [...blockers].sort((a, b) => b.size - a.size);
        for (const bl of sortedBlockers) {
          const dest = findBestPlacement(bl, false);
          if (dest) {
            const moved: BlockPlacement = {
              ...bl,
              day: dest.day,
              startPeriod: dest.startPeriod,
              locked: false,
            };
            placeBlock(moved);
            movedList.push(moved);
          } else if (maxDepth > 1) {
            const subOk = tryDisplaceAndPlace(bl, maxDepth - 1);
            if (!subOk) {
              allMoved = false;
              break;
            }
          } else {
            allMoved = false;
            break;
          }
        }

        if (allMoved) {
          return true;
        }

        if (snapshotPlaced) {
          for (const d of DAYS) {
            for (const p of activePeriodsAll) {
              workingGrid[d][p] = {};
              teacherBusy[d][p] = new Set<string>();
            }
          }
          reapplyPinned();
          placedBlocks.length = 0;
          for (const b of snapshotPlaced) placeBlock(b);
        } else {
          for (const m of movedList) removeBlock(m);
          removeBlock(candidate);
          for (const bl of blockers) placeBlock(bl);
        }
      }
    }
    return false;
  };

  // Multi-pass displacement
  for (let pass = 0; pass < 4 && unplaced.length > 0; pass++) {
    const stillUnplaced: typeof pendingBlocks = [];
    for (const item of unplaced) {
      if (tryPlaceItem(item)) continue;
      if (tryDisplaceAndPlace(item)) continue;
      stillUnplaced.push(item);
    }
    unplaced.length = 0;
    unplaced.push(...stillUnplaced);
  }

  // Step 3: Tabu-guided chain kick-out with best-state snapshot
  let bestPlacedSnapshot: BlockPlacement[] = placedBlocks.map((b) => ({ ...b }));
  let bestUnplacedSnapshot: typeof pendingBlocks = [...unplaced];

  const recordBestIfImproved = () => {
    if (unplaced.length < bestUnplacedSnapshot.length) {
      bestPlacedSnapshot = placedBlocks.map((b) => ({ ...b }));
      bestUnplacedSnapshot = [...unplaced];
    }
  };

  const recentTabu: string[] = [];
  let kickBudget = 800;
  while (unplaced.length > 0 && kickBudget > 0) {
    kickBudget -= 1;
    const item = unplaced.shift()!;
    if (tryPlaceItem(item) || tryDisplaceAndPlace(item)) {
      recordBestIfImproved();
      continue;
    }

    let bestKick: {
      day: DayName;
      startPeriod: number;
      blockers: BlockPlacement[];
      penalty: number;
    } | null = null;

    for (const day of activeDays) {
      if (!isDayAllowedByRequest(day, activeRequestByTeacher.get(item.teacherCode))) {
        continue;
      }
      const valid = getValidPeriodsForDay(day, dailyTimeSlots);
      const maxP = valid[valid.length - 1] ?? 0;
      const sameDayAlready = placedBlocks.some(
        (b) => b.classId === item.classId && b.teacherCode === item.teacherCode && b.day === day
      );
      if (sameDayAlready) continue;

      for (let start = 1; start <= maxP - item.size + 1; start++) {
        let hitsPinned = false;
        for (let off = 0; off < item.size; off++) {
          const p = start + off;
          if (
            !valid.includes(p) ||
            pinnedCells.has(`${day}-${p}-${item.classId}`) ||
            pinnedTeacherBusy[day]?.[p]?.has(item.teacherCode)
          ) {
            hitsPinned = true;
            break;
          }
        }
        if (hitsPinned) continue;

        const conflictingSet = new Set<BlockPlacement>();
        for (let off = 0; off < item.size; off++) {
          const p = start + off;
          for (const b of placedBlocks) {
            if (b.day !== day) continue;
            if (p >= b.startPeriod && p < b.startPeriod + b.size) {
              if (b.classId === item.classId || b.teacherCode === item.teacherCode) {
                conflictingSet.add(b);
              }
            }
          }
        }
        const blockers = Array.from(conflictingSet);
        if (blockers.length === 0) continue;
        if (blockers.some((b) => recentTabu.includes(b.id))) continue;

        const penalty =
          blockers.length * 100 +
          blockers.reduce((s, b) => s + (b.locked ? 15 : 0) + b.size * 10, 0);
        if (!bestKick || penalty < bestKick.penalty) {
          bestKick = { day, startPeriod: start, blockers, penalty };
        }
      }
    }

    if (bestKick) {
      for (const bl of bestKick.blockers) {
        removeBlock(bl);
        unplaced.push({
          id: bl.id,
          classId: bl.classId,
          teacherCode: bl.teacherCode,
          subjectCode: bl.subjectCode,
          size: bl.size,
        });
      }
      placeBlock({
        ...item,
        day: bestKick.day,
        startPeriod: bestKick.startPeriod,
        locked: false,
      });
      recentTabu.push(item.id);
      if (recentTabu.length > 10) recentTabu.shift();
      recordBestIfImproved();
    } else {
      unplaced.push(item);
      recentTabu.shift();
      if (recentTabu.length === 0) break;
    }
  }

  // Restore best snapshot if wandering ended with more unplaced blocks
  if (unplaced.length > bestUnplacedSnapshot.length) {
    for (const day of DAYS) {
      for (const p of activePeriodsAll) {
        workingGrid[day][p] = {};
        teacherBusy[day][p] = new Set<string>();
      }
    }
    reapplyPinned();
    placedBlocks.length = 0;
    for (const b of bestPlacedSnapshot) {
      placeBlock(b);
    }
    unplaced.length = 0;
    unplaced.push(...bestUnplacedSnapshot);
  }

  // Final pass to place anything kicked back into newly opened slots
  if (unplaced.length > 0) {
    unplaced.sort((a, b) => b.size - a.size);
    const remaining: typeof pendingBlocks = [];
    for (const item of unplaced) {
      if (!tryPlaceItem(item) && !tryDisplaceAndPlace(item)) {
        remaining.push(item);
      }
    }
    unplaced.length = 0;
    unplaced.push(...remaining);
  }

  // Step 4: Cleanly repack any class that still has unplaced blocks (removes leftover 1-slot gaps)
  if (unplaced.length > 0) {
    const affectedClasses = Array.from(new Set(unplaced.map((u) => u.classId)));
    for (const cid of affectedClasses) {
      const classUnplaced = unplaced.filter((u) => u.classId === cid);
      const classPlaced = placedBlocks.filter((b) => b.classId === cid);
      const backupPlaced = classPlaced.map((b) => ({ ...b }));

      for (const b of classPlaced) removeBlock(b);

      const allForClass = [
        ...classUnplaced,
        ...classPlaced.map((b) => ({
          id: b.id,
          classId: b.classId,
          teacherCode: b.teacherCode,
          subjectCode: b.subjectCode,
          size: b.size,
        })),
      ].sort(
        (a, b) =>
          b.size - a.size ||
          (teacherTotalTarget.get(b.teacherCode) ?? 0) -
            (teacherTotalTarget.get(a.teacherCode) ?? 0)
      );

      const stillFailed: typeof pendingBlocks = [];
      for (const item of allForClass) {
        if (!tryPlaceItem(item) && !tryDisplaceAndPlace(item)) {
          stillFailed.push(item);
        }
      }

      if (stillFailed.length < classUnplaced.length) {
        // Keep improved class packing
        for (let i = unplaced.length - 1; i >= 0; i--) {
          if (unplaced[i].classId === cid) unplaced.splice(i, 1);
        }
        unplaced.push(...stillFailed);
      } else {
        // Rollback this class
        const newlyPlaced = placedBlocks.filter((b) => b.classId === cid);
        for (const b of newlyPlaced) removeBlock(b);
        for (const b of backupPlaced) placeBlock(b);
      }
    }
  }

  // Step 5: Depth-2 displacement pass for any last stubborn blocks (still respecting requested days)
  if (unplaced.length > 0) {
    const finalUnplaced: typeof pendingBlocks = [];
    for (const item of unplaced) {
      if (!tryPlaceItem(item) && !tryDisplaceAndPlace(item, 2)) {
        finalUnplaced.push(item);
      }
    }
    unplaced.length = 0;
    unplaced.push(...finalUnplaced);
  }

  // Step 5b: Relax strict requested-day filter only if physical capacity on requested days is exhausted
  if (unplaced.length > 0) {
    const trulyUnplaced: typeof pendingBlocks = [];
    for (const item of unplaced) {
      if (!tryPlaceItem(item, true)) {
        trulyUnplaced.push(item);
      }
    }
    unplaced.length = 0;
    unplaced.push(...trulyUnplaced);
  }

  // Diff workingGrid against original grid to produce BulkSlotChange[]
  const changes: BulkSlotChange[] = [];
  for (const day of DAYS) {
    const periodsToDiff = Array.from(
      new Set([...getValidPeriodsForDay(day, dailyTimeSlots), ...activePeriodsAll])
    );
    for (const p of periodsToDiff) {
      for (const cls of classes) {
        if (pinnedCells.has(`${day}-${p}-${cls.id}`)) continue;
        const prevSlot = grid[day]?.[p]?.[cls.id] ?? null;
        if (prevSlot && lockedSet.has(prevSlot.teacherCode)) continue;
        const nextSlot = workingGrid[day]?.[p]?.[cls.id] ?? null;
        if (nextSlot && lockedSet.has(nextSlot.teacherCode)) continue;
        const same =
          (!prevSlot && !nextSlot) ||
          (prevSlot &&
            nextSlot &&
            prevSlot.teacherCode === nextSlot.teacherCode &&
            prevSlot.subjectCode === nextSlot.subjectCode);
        if (!same) {
          changes.push({
            day,
            period: p,
            classId: cls.id,
            slot: nextSlot
              ? { ...nextSlot, note: 'Disusun otomatis (blok jam & beban)' }
              : null,
          });
        }
      }
    }
  }

  const remainingViolations = detectBlockViolations(
    workingGrid,
    teachers,
    classes,
    targetClassWorkloads,
    dailyTimeSlots,
    holidays
  );

  const postAudits = auditTeacherDayRequests(
    workingGrid,
    teachers,
    classes,
    teacherDayRequests,
    dailyTimeSlots,
    holidays
  );
  const satisfiedRequestTeacherCodes = postAudits
    .filter((a) => a.isSatisfied)
    .map((a) => a.request.teacherCode);

  const summary: string[] = [];
  const affectedClasses = Array.from(new Set(changes.map((c) => c.classId)));
  if (changes.length > 0) {
    summary.push(
      `${changes.length} sel pada ${affectedClasses.length} kelas disesuaikan mengikuti target beban, blok jam & permintaan hari guru`
    );
  }
  if (lockedSet.size > 0) {
    summary.push(`${lockedSet.size} jadwal guru terkunci dipertahankan tetap.`);
  }
  if (unplaced.length > 0) {
    const names = unplaced
      .slice(0, 3)
      .map((u) => `${u.classId}: ${teacherMap.get(u.teacherCode)?.shortName ?? u.teacherCode}`)
      .join(', ');
    summary.push(`${unplaced.length} blok (${names}) memerlukan penyesuaian target manual.`);
  }

  return {
    changes,
    repairedCount: changes.length,
    remainingIssues: remainingViolations.length,
    satisfiedRequestTeacherCodes,
    lockedTeacherCount: lockedSet.size,
    summary,
  };
}
