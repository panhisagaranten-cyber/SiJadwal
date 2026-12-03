import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createInitialScheduleState,
  DAYS,
  ensureScheduleStateDefaults,
  getPiketDisplayText,
  normalizeDayTimeSlots,
  sumTeacherClassWorkloads,
} from './src/shared/seedData';
import type {
  ActivityLogEntry,
  AlertSendPayload,
  BulkSlotUpdatePayload,
  ClassAddPayload,
  ClassDeletePayload,
  ClassLearningTargetUpdatePayload,
  DailyScheduleConfig,
  DailyTimeSlotsUpdatePayload,
  DayName,
  HolidaysUpdatePayload,
  PiketUpdatePayload,
  PresenceUser,
  ScheduleState,
  SchoolProfileUpdatePayload,
  SlotUpdatePayload,
  StateRestorePayload,
  SubjectAddPayload,
  SubjectDeletePayload,
  TeacherAttendanceUpdatePayload,
  TeacherDayRequestDeletePayload,
  TeacherDayRequestUpsertPayload,
  TeacherDeletePayload,
  TeacherLockUpdatePayload,
  TeachersImportPayload,
  TeacherMonthlyAttendance,
  TeacherUpdatePayload,
  WorkloadUpdatePayload,
  WorkloadsImportPayload,
  WsClientMessage,
  WsServerMessage,
} from './src/shared/types';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'schedule-store.json');

function loadOrCreateState(): ScheduleState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ScheduleState>;
      if (parsed && parsed.grid && parsed.teachers) {
        const normalized = ensureScheduleStateDefaults(parsed);
        saveState(normalized);
        return normalized;
      }
    }
  } catch (err) {
    console.error('Failed to load schedule-store.json, falling back to seed:', err);
  }
  const initial = createInitialScheduleState();
  saveState(initial);
  return initial;
}

function saveState(state: ScheduleState) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist schedule-store.json:', err);
  }
}

let scheduleState: ScheduleState = loadOrCreateState();
const processedMutations = new Set<string>();
const clients = new Map<WebSocket, PresenceUser>();

function recordMutation(id: string): boolean {
  if (!id) return true;
  if (processedMutations.has(id)) return false;
  processedMutations.add(id);
  if (processedMutations.size > 1500) {
    const first = processedMutations.values().next().value;
    if (first) processedMutations.delete(first);
  }
  return true;
}

function getPresenceList(): PresenceUser[] {
  return Array.from(clients.values());
}

function broadcastAll(msg: WsServerMessage) {
  const raw = JSON.stringify(msg);
  for (const [ws] of clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function pushActivity(action: string, detail: string, userName: string): ActivityLogEntry {
  const now = new Date().toISOString();
  const activity: ActivityLogEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    action,
    detail,
    userName,
    timestamp: now,
  };
  scheduleState.version += 1;
  scheduleState.lastSyncedAt = now;
  scheduleState.activityLog = [activity, ...scheduleState.activityLog].slice(0, 60);
  saveState(scheduleState);
  return activity;
}

function applySlotUpdate(payload: SlotUpdatePayload): { activity: ActivityLogEntry; applied: boolean } {
  const now = new Date().toISOString();
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }

  if (!scheduleState.grid[payload.day]) {
    scheduleState.grid[payload.day] = {};
  }
  if (!scheduleState.grid[payload.day][payload.period]) {
    scheduleState.grid[payload.day][payload.period] = {};
  }

  scheduleState.grid[payload.day][payload.period][payload.classId] = payload.slot
    ? {
        ...payload.slot,
        updatedAt: now,
        updatedBy: payload.userName,
      }
    : null;

  const teacher = payload.slot
    ? scheduleState.teachers.find((t) => t.code === payload.slot?.teacherCode)
    : null;

  const activity = pushActivity(
    payload.slot ? 'Perubahan Jadwal' : 'Pengosongan Slot',
    payload.slot
      ? `${payload.day} Jam ${payload.period} · Kelas ${payload.classId} → [${payload.slot.teacherCode}] ${teacher?.shortName ?? ''} (${payload.slot.subjectCode})`
      : `${payload.day} Jam ${payload.period} · Kelas ${payload.classId} dikosongkan`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyBulkSlotUpdate(payload: BulkSlotUpdatePayload): { activity: ActivityLogEntry; applied: boolean } {
  const now = new Date().toISOString();
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }

  for (const ch of payload.changes) {
    if (!scheduleState.grid[ch.day]) scheduleState.grid[ch.day] = {};
    if (!scheduleState.grid[ch.day][ch.period]) scheduleState.grid[ch.day][ch.period] = {};
    scheduleState.grid[ch.day][ch.period][ch.classId] = ch.slot
      ? { ...ch.slot, updatedAt: now, updatedBy: payload.userName }
      : null;
  }

  const activity = pushActivity('Pembaruan Massal Jadwal', payload.summary, payload.userName);
  return { activity, applied: true };
}

function applyPiketUpdate(payload: PiketUpdatePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }

  const petugas = getPiketDisplayText({
    day: payload.day,
    petugas: payload.petugas,
    putra: payload.putra,
    putri: payload.putri,
  });

  const idx = scheduleState.piket.findIndex((p) => p.day === payload.day);
  if (idx >= 0) {
    scheduleState.piket[idx] = { day: payload.day, petugas };
  } else {
    scheduleState.piket.push({ day: payload.day, petugas });
  }

  const activity = pushActivity(
    'Update Guru Piket',
    `${payload.day}: ${petugas || '—'}`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeacherUpdate(payload: TeacherUpdatePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }

  const idx = scheduleState.teachers.findIndex((t) => t.code === payload.teacher.code);
  if (idx >= 0) {
    scheduleState.teachers[idx] = payload.teacher;
  } else {
    scheduleState.teachers.push(payload.teacher);
    scheduleState.teachers.sort((a, b) => a.code.localeCompare(b.code));
    if (scheduleState.targetWorkloads[payload.teacher.code] === undefined) {
      scheduleState.targetWorkloads[payload.teacher.code] = 0;
    }
    if (!scheduleState.targetClassWorkloads[payload.teacher.code]) {
      const row: Record<string, number> = {};
      for (const c of scheduleState.classes) row[c.id] = 0;
      scheduleState.targetClassWorkloads[payload.teacher.code] = row;
    }
  }

  const activity = pushActivity(
    'Data Guru Diperbarui',
    `Kode ${payload.teacher.code} · ${payload.teacher.name} (${payload.teacher.subjectCode})`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeacherDelete(payload: TeacherDeletePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const removedTeacher = scheduleState.teachers.find((t) => t.code === payload.teacherCode);
  scheduleState.teachers = scheduleState.teachers.filter((t) => t.code !== payload.teacherCode);

  for (const day of Object.keys(scheduleState.grid) as DayName[]) {
    const dayGrid = scheduleState.grid[day];
    if (!dayGrid) continue;
    for (const periodKey of Object.keys(dayGrid)) {
      const row = dayGrid[Number(periodKey)];
      if (!row) continue;
      for (const cid of Object.keys(row)) {
        if (row[cid]?.teacherCode === payload.teacherCode) {
          row[cid] = null;
        }
      }
    }
  }

  delete scheduleState.targetWorkloads[payload.teacherCode];
  delete scheduleState.targetClassWorkloads[payload.teacherCode];
  scheduleState.teacherDayRequests = scheduleState.teacherDayRequests.filter(
    (r) => r.teacherCode !== payload.teacherCode
  );
  scheduleState.lockedTeacherCodes = (scheduleState.lockedTeacherCodes ?? []).filter(
    (code) => code !== payload.teacherCode
  );

  const activity = pushActivity(
    'Hapus Data Guru',
    `[${payload.teacherCode}] ${removedTeacher?.name ?? ''} dihapus beserta slot jadwal terkait`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeacherLockUpdate(payload: TeacherLockUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const validTeacherCodes = new Set(scheduleState.teachers.map((t) => t.code));
  const currentSet = new Set(scheduleState.lockedTeacherCodes ?? []);
  const targetCodes = (payload.teacherCodes ?? []).filter((c) => validTeacherCodes.has(c));

  for (const code of targetCodes) {
    if (payload.locked) {
      currentSet.add(code);
    } else {
      currentSet.delete(code);
    }
  }
  scheduleState.lockedTeacherCodes = Array.from(currentSet).sort((a, b) => a.localeCompare(b));

  const firstTeacher =
    targetCodes.length === 1
      ? scheduleState.teachers.find((t) => t.code === targetCodes[0])
      : undefined;
  const detail =
    payload.summary?.trim() ||
    (targetCodes.length === 1
      ? `[${targetCodes[0]}] ${firstTeacher?.shortName ?? ''} ${payload.locked ? 'dikunci dari pergeseran otomatis' : 'dibuka kuncinya'}`
      : `${targetCodes.length} guru ${payload.locked ? 'dikunci' : 'dibuka kuncinya'}`);

  const activity = pushActivity(
    payload.locked ? 'Kunci Jadwal Guru' : 'Buka Kunci Jadwal Guru',
    detail,
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeachersImport(payload: TeachersImportPayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }

  if (Array.isArray(payload.subjectsToAdd) && payload.subjectsToAdd.length > 0) {
    for (const subj of payload.subjectsToAdd) {
      if (!scheduleState.subjects.some((s) => s.code === subj.code)) {
        scheduleState.subjects.push(subj);
      }
    }
  }

  const teacherMap = new Map(scheduleState.teachers.map((t) => [t.code, t]));
  for (const incoming of payload.teachers) {
    teacherMap.set(incoming.code, incoming);
    if (!scheduleState.targetClassWorkloads[incoming.code]) {
      const row: Record<string, number> = {};
      for (const c of scheduleState.classes) row[c.id] = 0;
      scheduleState.targetClassWorkloads[incoming.code] = row;
    }
    if (scheduleState.targetWorkloads[incoming.code] === undefined) {
      scheduleState.targetWorkloads[incoming.code] =
        payload.workloadTotals?.[incoming.code] ?? 0;
    } else if (payload.workloadTotals && payload.workloadTotals[incoming.code] !== undefined) {
      scheduleState.targetWorkloads[incoming.code] = payload.workloadTotals[incoming.code];
    }
  }

  scheduleState.teachers = Array.from(teacherMap.values()).sort((a, b) =>
    a.code.localeCompare(b.code)
  );

  const activity = pushActivity(
    'Impor Data Guru Excel',
    payload.summary?.trim() || `${payload.teachers.length} data guru diperbarui/ditambahkan dari Excel`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyClassAdd(payload: ClassAddPayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  if (!scheduleState.classes.some((c) => c.id === payload.classInfo.id)) {
    scheduleState.classes.push(payload.classInfo);
    scheduleState.classes.sort((a, b) => a.grade - b.grade || a.id.localeCompare(b.id));
    for (const t of scheduleState.teachers) {
      if (!scheduleState.targetClassWorkloads[t.code]) {
        scheduleState.targetClassWorkloads[t.code] = {};
      }
      if (scheduleState.targetClassWorkloads[t.code][payload.classInfo.id] === undefined) {
        scheduleState.targetClassWorkloads[t.code][payload.classInfo.id] = 0;
      }
    }
    if (scheduleState.targetClassLearningHours[payload.classInfo.id] === undefined) {
      scheduleState.targetClassLearningHours[payload.classInfo.id] = 42;
    }
  }
  const activity = pushActivity(
    'Tambah Kelas',
    `Kelas ${payload.classInfo.roman} ditambahkan`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyClassDelete(payload: ClassDeletePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.classes = scheduleState.classes.filter((c) => c.id !== payload.classId);
  for (const day of Object.keys(scheduleState.grid) as Array<keyof typeof scheduleState.grid>) {
    const dayGrid = scheduleState.grid[day];
    if (!dayGrid) continue;
    for (const period of Object.keys(dayGrid)) {
      delete dayGrid[Number(period)][payload.classId];
    }
  }
  for (const tCode of Object.keys(scheduleState.targetClassWorkloads)) {
    if (scheduleState.targetClassWorkloads[tCode]) {
      delete scheduleState.targetClassWorkloads[tCode][payload.classId];
      scheduleState.targetWorkloads[tCode] = sumTeacherClassWorkloads(
        scheduleState.targetClassWorkloads[tCode],
        scheduleState.classes
      );
    }
  }
  delete scheduleState.targetClassLearningHours[payload.classId];
  const activity = pushActivity(
    'Hapus Kelas',
    `Kelas ${payload.classId} dihapus dari jadwal`,
    payload.userName
  );
  return { activity, applied: true };
}

function applySubjectAdd(payload: SubjectAddPayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const idx = scheduleState.subjects.findIndex((s) => s.code === payload.subject.code);
  if (idx >= 0) {
    scheduleState.subjects[idx] = payload.subject;
  } else {
    scheduleState.subjects.push(payload.subject);
  }
  const activity = pushActivity(
    'Tambah Mata Pelajaran',
    `[${payload.subject.code}] ${payload.subject.name}`,
    payload.userName
  );
  return { activity, applied: true };
}

function applySubjectDelete(payload: SubjectDeletePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.subjects = scheduleState.subjects.filter((s) => s.code !== payload.subjectCode);
  const activity = pushActivity(
    'Hapus Mata Pelajaran',
    `Mata pelajaran ${payload.subjectCode} dihapus`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyWorkloadUpdate(payload: WorkloadUpdatePayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  if (!scheduleState.targetClassWorkloads[payload.teacherCode]) {
    const emptyRow: Record<string, number> = {};
    for (const c of scheduleState.classes) emptyRow[c.id] = 0;
    scheduleState.targetClassWorkloads[payload.teacherCode] = emptyRow;
  }
  if (payload.classId) {
    scheduleState.targetClassWorkloads[payload.teacherCode][payload.classId] = payload.targetHours;
    scheduleState.targetWorkloads[payload.teacherCode] = sumTeacherClassWorkloads(
      scheduleState.targetClassWorkloads[payload.teacherCode],
      scheduleState.classes
    );
  } else {
    scheduleState.targetWorkloads[payload.teacherCode] = payload.targetHours;
  }
  const totalTarget = scheduleState.targetWorkloads[payload.teacherCode] ?? payload.targetHours;
  const teacher = scheduleState.teachers.find((t) => t.code === payload.teacherCode);
  const activity = pushActivity(
    'Edit Beban Mengajar Per Kelas',
    `[${payload.teacherCode}] ${teacher?.shortName ?? ''} · Kelas ${payload.classId || '-'} → ${payload.targetHours} jam (Total ${totalTarget} jam)`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyWorkloadsImport(payload: WorkloadsImportPayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const entries = Object.entries(payload.workloadsByTeacher ?? {});
  let updatedTeachers = 0;
  for (const [teacherCode, classPatch] of entries) {
    if (!scheduleState.targetClassWorkloads[teacherCode]) {
      const row: Record<string, number> = {};
      for (const c of scheduleState.classes) row[c.id] = 0;
      scheduleState.targetClassWorkloads[teacherCode] = row;
    }
    const targetRow = scheduleState.targetClassWorkloads[teacherCode];
    for (const [classId, hours] of Object.entries(classPatch ?? {})) {
      const parsed = Math.max(0, Math.min(24, Math.floor(Number(hours) || 0)));
      targetRow[classId] = parsed;
    }
    scheduleState.targetWorkloads[teacherCode] = sumTeacherClassWorkloads(
      targetRow,
      scheduleState.classes
    );
    updatedTeachers += 1;
  }
  const activity = pushActivity(
    'Impor Beban Mengajar Excel',
    payload.summary?.trim() || `${updatedTeachers} guru diperbarui beban mengajarnya dari Excel`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyClassLearningUpdate(payload: ClassLearningTargetUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.targetClassLearningHours[payload.classId] = payload.targetHours;
  const activity = pushActivity(
    'Edit Beban Belajar Kelas',
    `Kelas ${payload.classId} → Target ${payload.targetHours} jam/minggu`,
    payload.userName
  );
  return { activity, applied: true };
}

function applySchoolProfileUpdate(payload: SchoolProfileUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.schoolName = payload.schoolName.trim() || scheduleState.schoolName;
  scheduleState.schoolAddress = payload.schoolAddress.trim() || scheduleState.schoolAddress;
  scheduleState.semester = payload.semester.trim() || scheduleState.semester;
  scheduleState.academicYear = payload.academicYear.trim() || scheduleState.academicYear;
  if (payload.schoolLogo === null) {
    delete scheduleState.schoolLogo;
  } else if (typeof payload.schoolLogo === 'string' && payload.schoolLogo.trim()) {
    scheduleState.schoolLogo = payload.schoolLogo;
  }
  const activity = pushActivity(
    'Identitas & Logo Sekolah Diperbarui',
    `${scheduleState.schoolName} · ${scheduleState.semester} TA ${scheduleState.academicYear}`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyDailyTimeSlotsUpdate(payload: DailyTimeSlotsUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const updatedDays: DayName[] = [];
  const nextDaily = { ...scheduleState.dailyTimeSlots } as DailyScheduleConfig;
  for (const day of DAYS) {
    const incoming = payload.slotsByDay?.[day];
    if (Array.isArray(incoming) && incoming.length > 0) {
      nextDaily[day] = normalizeDayTimeSlots(day, incoming);
      updatedDays.push(day);
    }
  }
  scheduleState.dailyTimeSlots = nextDaily;
  const activity = pushActivity(
    'Pengaturan Jam & Waktu Harian',
    payload.summary?.trim() || `Pengaturan waktu diperbarui (${updatedDays.join(', ') || 'harian'})`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyHolidaysUpdate(payload: HolidaysUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const validSet = new Set(
    (Array.isArray(payload.holidays) ? payload.holidays : []).filter((d): d is DayName =>
      DAYS.includes(d)
    )
  );
  scheduleState.holidays = DAYS.filter((d) => validSet.has(d));
  const activity = pushActivity(
    'Pengaturan Hari Libur Sekolah',
    payload.summary?.trim() ||
      (scheduleState.holidays.length > 0
        ? `Hari libur sekolah: ${scheduleState.holidays.join(', ')}`
        : 'Seluruh 7 hari aktif KBM (tidak ada hari libur)'),
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeacherRequestUpsert(payload: TeacherDayRequestUpsertPayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const existingIdx = scheduleState.teacherDayRequests.findIndex(
    (r) => r.id === payload.request.id || r.teacherCode === payload.request.teacherCode
  );
  if (existingIdx >= 0) {
    scheduleState.teacherDayRequests[existingIdx] = payload.request;
  } else {
    scheduleState.teacherDayRequests = [payload.request, ...scheduleState.teacherDayRequests];
  }
  const teacher = scheduleState.teachers.find((t) => t.code === payload.request.teacherCode);
  const daysText =
    payload.request.preferredDays.length > 0
      ? `Hari diinginkan: ${payload.request.preferredDays.join(', ')}`
      : `Hindari: ${payload.request.avoidDays.join(', ') || '-'}`;
  const activity = pushActivity(
    'Permintaan Hari Mengajar',
    `[${payload.request.teacherCode}] ${teacher?.shortName ?? ''} · ${daysText} (${payload.request.status})`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyTeacherRequestDelete(payload: TeacherDayRequestDeletePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.teacherDayRequests = scheduleState.teacherDayRequests.filter(
    (r) => r.id !== payload.requestId
  );
  const activity = pushActivity(
    'Hapus Permintaan Hari Guru',
    `Permintaan ${payload.requestId} dihapus`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyAlertSend(payload: AlertSendPayload): { activity: ActivityLogEntry; applied: boolean } {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  scheduleState.alerts = [payload.alert, ...scheduleState.alerts].slice(0, 30);
  const activity = pushActivity(
    'Siaran Pengingat',
    `${payload.alert.title}: ${payload.alert.message}`,
    payload.alert.sender
  );
  return { activity, applied: true };
}

function applyAttendanceUpdate(payload: TeacherAttendanceUpdatePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const now = new Date().toISOString();
  if (!scheduleState.teacherAttendance) {
    scheduleState.teacherAttendance = {};
  }
  const monthMap = { ...(scheduleState.teacherAttendance[payload.monthKey] ?? {}) };
  const prevEntry: TeacherMonthlyAttendance = monthMap[payload.teacherCode] ?? { marks: {} };
  const nextMarks = { ...prevEntry.marks };
  for (const [k, val] of Object.entries(payload.marksPatch ?? {})) {
    if (val === null) {
      delete nextMarks[k];
    } else if (val === 'H' || val === 'I' || val === 'S' || val === 'A' || val === 'T') {
      nextMarks[k] = val;
    }
  }
  monthMap[payload.teacherCode] = {
    marks: nextMarks,
    note: typeof payload.note === 'string' ? payload.note : prevEntry.note,
    officerName:
      typeof payload.officerName === 'string' ? payload.officerName : prevEntry.officerName,
    updatedAt: now,
    updatedBy: payload.userName,
  };
  scheduleState.teacherAttendance[payload.monthKey] = monthMap;
  const teacher = scheduleState.teachers.find((t) => t.code === payload.teacherCode);
  const activity = pushActivity(
    'Rekap Absen Guru',
    payload.summary?.trim() ||
      `[${payload.teacherCode}] ${teacher?.shortName ?? ''} · Periode ${payload.monthKey}`,
    payload.userName
  );
  return { activity, applied: true };
}

function applyStateRestore(payload: StateRestorePayload): {
  activity: ActivityLogEntry;
  applied: boolean;
} {
  if (!recordMutation(payload.mutationId)) {
    return { applied: false, activity: scheduleState.activityLog[0] };
  }
  const normalized = ensureScheduleStateDefaults(payload.state);
  const nextVersion = Math.max(scheduleState.version, normalized.version || 1);
  scheduleState = {
    ...normalized,
    version: nextVersion,
    activityLog: scheduleState.activityLog,
  };
  const activity = pushActivity(
    'Pemulihan Cadangan JSON',
    payload.summary?.trim() ||
      `Memulihkan data jadwal & konfigurasi ${scheduleState.schoolName} (${scheduleState.classes.length} kelas)`,
    payload.userName
  );
  return { activity, applied: true };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: scheduleState.version,
      connectedClients: clients.size,
      lastSyncedAt: scheduleState.lastSyncedAt,
    });
  });

  app.get('/api/schedule', (_req, res) => {
    res.json(scheduleState);
  });

  app.post('/api/schedule/slot', (req, res) => {
    const payload = req.body as SlotUpdatePayload;
    if (!payload || !payload.day || !payload.period || !payload.classId) {
      res.status(400).json({ error: 'Payload slot tidak lengkap' });
      return;
    }
    const { activity, applied } = applySlotUpdate(payload);
    if (applied) {
      broadcastAll({
        type: 'slot:updated',
        payload,
        version: scheduleState.version,
        activity,
      });
    }
    res.json({ ok: true, version: scheduleState.version, activity });
  });

  app.post('/api/schedule/reset', (_req, res) => {
    scheduleState = createInitialScheduleState();
    saveState(scheduleState);
    broadcastAll({
      type: 'state:init',
      state: scheduleState,
      users: getPresenceList(),
    });
    res.json({ ok: true, state: scheduleState });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    const defaultUser: PresenceUser = {
      clientId: `guest-${Math.random().toString(36).slice(2, 8)}`,
      name: 'Pengguna Sekolah',
      role: 'teacher',
      activeView: 'dashboard',
      connectedAt: new Date().toISOString(),
    };
    clients.set(ws, defaultUser);

    ws.send(
      JSON.stringify({
        type: 'state:init',
        state: scheduleState,
        users: getPresenceList(),
      } satisfies WsServerMessage)
    );

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as WsClientMessage;
        switch (msg.type) {
          case 'presence:join':
          case 'presence:update': {
            const current = clients.get(ws) ?? defaultUser;
            const updated: PresenceUser = {
              ...current,
              ...msg.user,
              activeView: msg.activeView,
              focusedSlot: 'focusedSlot' in msg ? msg.focusedSlot : current.focusedSlot,
            };
            clients.set(ws, updated);
            broadcastAll({ type: 'presence:list', users: getPresenceList() });
            break;
          }
          case 'state:request': {
            ws.send(
              JSON.stringify({
                type: 'state:init',
                state: scheduleState,
                users: getPresenceList(),
              } satisfies WsServerMessage)
            );
            break;
          }
          case 'slot:update': {
            const { activity, applied } = applySlotUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'slot:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'slots:bulk_update': {
            const { activity, applied } = applyBulkSlotUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'slots:bulk_updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'piket:update': {
            const { activity, applied } = applyPiketUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'piket:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teacher:update': {
            const { activity, applied } = applyTeacherUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teacher:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teacher:delete': {
            const { activity, applied } = applyTeacherDelete(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teacher:deleted', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teacherLock:update': {
            const { activity, applied } = applyTeacherLockUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teacherLock:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teachers:import': {
            const { activity, applied } = applyTeachersImport(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teachers:imported', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'class:add': {
            const { activity, applied } = applyClassAdd(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'class:added', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'class:delete': {
            const { activity, applied } = applyClassDelete(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'class:deleted', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'subject:add': {
            const { activity, applied } = applySubjectAdd(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'subject:added', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'subject:delete': {
            const { activity, applied } = applySubjectDelete(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'subject:deleted', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'workload:update': {
            const { activity, applied } = applyWorkloadUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'workload:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'workloads:import': {
            const { activity, applied } = applyWorkloadsImport(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'workloads:imported', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'classLearning:update': {
            const { activity, applied } = applyClassLearningUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'classLearning:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'schoolProfile:update': {
            const { activity, applied } = applySchoolProfileUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'schoolProfile:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'dailyTimeSlots:update': {
            const { activity, applied } = applyDailyTimeSlotsUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'dailyTimeSlots:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'holidays:update': {
            const { activity, applied } = applyHolidaysUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'holidays:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teacherRequest:upsert': {
            const { activity, applied } = applyTeacherRequestUpsert(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teacherRequest:upserted', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'teacherRequest:delete': {
            const { activity, applied } = applyTeacherRequestDelete(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'teacherRequest:deleted', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'attendance:update': {
            const { activity, applied } = applyAttendanceUpdate(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'attendance:updated', payload: msg.payload, version: scheduleState.version, activity });
            }
            break;
          }
          case 'alert:send': {
            const { activity, applied } = applyAlertSend(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({ type: 'alert:received', alert: msg.payload.alert, version: scheduleState.version, activity });
            }
            break;
          }
          case 'state:restore': {
            const { activity, applied } = applyStateRestore(msg.payload);
            ws.send(JSON.stringify({ type: 'ack', mutationId: msg.payload.mutationId, version: scheduleState.version } satisfies WsServerMessage));
            if (applied) {
              broadcastAll({
                type: 'state:restored',
                state: scheduleState,
                version: scheduleState.version,
                activity,
              });
            }
            break;
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
        ws.send(JSON.stringify({ type: 'error', message: 'Format pesan tidak valid' } satisfies WsServerMessage));
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastAll({ type: 'presence:list', users: getPresenceList() });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req, res) => {
      res.type('application/javascript').send('export function registerDevSW() {}\nexport default registerDevSW;\n');
    });
    app.get('/dev-sw.js', (_req, res) => {
      res.type('application/javascript').send(
        'self.addEventListener("install",function(){self.skipWaiting();});' +
        'self.addEventListener("activate",function(e){e.waitUntil(self.registration.unregister());});'
      );
    });
    app.use('/@vite/client', (_req, res, next) => {
      const origEnd = res.end.bind(res);
      res.end = ((chunk?: any, encoding?: any, cb?: any) => {
        if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
          const text = Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : chunk;
          const patched = text.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          );
          if (patched !== text) {
            res.setHeader('Content-Length', Buffer.byteLength(patched, 'utf-8'));
            return origEnd(patched, 'utf-8', typeof encoding === 'function' ? encoding : cb);
          }
        }
        return origEnd(chunk, encoding, cb);
      }) as typeof res.end;
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SiJadwal ZAHA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
