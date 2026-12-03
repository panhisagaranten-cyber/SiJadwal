import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialScheduleState,
  DAYS,
  ensureScheduleStateDefaults,
  normalizeDayTimeSlots,
  sumTeacherClassWorkloads,
} from '../shared/seedData';
import type {
  AlertSendPayload,
  AttendanceMark,
  BroadcastAlert,
  BulkSlotChange,
  BulkSlotUpdatePayload,
  ClassAddPayload,
  ClassDeletePayload,
  ClassId,
  ClassInfo,
  ClassLearningTargetUpdatePayload,
  DailyScheduleConfig,
  DailyTimeSlotsUpdatePayload,
  DayName,
  HolidaysUpdatePayload,
  PendingMutation,
  PiketUpdatePayload,
  PresenceUser,
  ScheduleSlot,
  ScheduleState,
  SchoolProfileUpdatePayload,
  SlotUpdatePayload,
  StateRestorePayload,
  SubjectAddPayload,
  SubjectDeletePayload,
  SubjectItem,
  Teacher,
  TeacherAttendanceUpdatePayload,
  TeacherDayRequest,
  TeacherDayRequestDeletePayload,
  TeacherDayRequestUpsertPayload,
  TeacherDeletePayload,
  TeacherLockUpdatePayload,
  TeacherMonthlyAttendance,
  TeachersImportPayload,
  TeacherUpdatePayload,
  UserIdentity,
  WorkloadUpdatePayload,
  WorkloadsImportPayload,
  WsClientMessage,
  WsServerMessage,
} from '../shared/types';
import {
  enqueueOfflineMutation,
  loadCachedScheduleState,
  loadOfflineMutations,
  loadUserIdentity,
  removeOfflineMutation,
  saveCachedScheduleState,
  saveUserIdentity,
} from '../lib/offlineStorage';

export type ConnectionStatus = 'connected' | 'connecting' | 'offline';

export function useScheduleSync(
  activeView: string,
  onIncomingAlert?: (alert: BroadcastAlert) => void
) {
  const [state, setState] = useState<ScheduleState>(() => createInitialScheduleState());
  const [isHydrated, setIsHydrated] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>('connecting');
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [user, setUser] = useState<UserIdentity>(() => loadUserIdentity());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const userRef = useRef<UserIdentity>(user);
  const activeViewRef = useRef<string>(activeView);
  const onIncomingAlertRef = useRef(onIncomingAlert);

  userRef.current = user;
  activeViewRef.current = activeView;
  onIncomingAlertRef.current = onIncomingAlert;

  useEffect(() => {
    let mounted = true;
    (async () => {
      const cached = await loadCachedScheduleState();
      if (mounted && cached) {
        setState(ensureScheduleStateDefaults(cached));
      }
      const pending = await loadOfflineMutations();
      if (mounted) {
        setPendingCount(pending.length);
        setIsHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setWsStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const sendWs = useCallback((msg: WsClientMessage): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const flushOfflineQueue = useCallback(async () => {
    const queue = await loadOfflineMutations();
    setPendingCount(queue.length);
    if (queue.length === 0) return;

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const item of queue) {
      ws.send(JSON.stringify({ type: item.type, payload: item.payload } as WsClientMessage));
    }
  }, []);

  useEffect(() => {
    if (!isOnline) {
      setWsStatus('offline');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setWsStatus('connecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsStatus('connected');
        ws.send(
          JSON.stringify({
            type: 'presence:join',
            user: userRef.current,
            activeView: activeViewRef.current,
          } satisfies WsClientMessage)
        );
        void flushOfflineQueue();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsServerMessage;
          switch (msg.type) {
            case 'state:init': {
              const normalized = ensureScheduleStateDefaults(msg.state);
              setState(normalized);
              setPresenceUsers(msg.users);
              void saveCachedScheduleState(normalized);
              break;
            }
            case 'presence:list': {
              setPresenceUsers(msg.users);
              break;
            }
            case 'slot:updated': {
              setState((prev) => {
                const nextGrid = { ...prev.grid };
                const dayGrid = { ...(nextGrid[msg.payload.day] ?? {}) };
                const periodRow = { ...(dayGrid[msg.payload.period] ?? {}) };
                periodRow[msg.payload.classId] = msg.payload.slot;
                dayGrid[msg.payload.period] = periodRow;
                nextGrid[msg.payload.day] = dayGrid;

                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  grid: nextGrid,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'slots:bulk_updated': {
              setState((prev) => {
                const nextGrid = { ...prev.grid };
                for (const ch of msg.payload.changes) {
                  const dayGrid = { ...(nextGrid[ch.day] ?? {}) };
                  const periodRow = { ...(dayGrid[ch.period] ?? {}) };
                  periodRow[ch.classId] = ch.slot;
                  dayGrid[ch.period] = periodRow;
                  nextGrid[ch.day] = dayGrid;
                }
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  grid: nextGrid,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'piket:updated': {
              setState((prev) => {
                const existsDay = prev.piket.some((p) => p.day === msg.payload.day);
                const nextPiket = existsDay
                  ? prev.piket.map((p) =>
                      p.day === msg.payload.day ? { day: msg.payload.day, petugas: msg.payload.petugas } : p
                    )
                  : [...prev.piket, { day: msg.payload.day, petugas: msg.payload.petugas }];
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  piket: nextPiket,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teacher:updated': {
              setState((prev) => {
                const existsT = prev.teachers.some((t) => t.code === msg.payload.teacher.code);
                const nextTeachers = existsT
                  ? prev.teachers.map((t) => (t.code === msg.payload.teacher.code ? msg.payload.teacher : t))
                  : [...prev.teachers, msg.payload.teacher].sort((a, b) => a.code.localeCompare(b.code));
                const nextClassWorkloads = { ...prev.targetClassWorkloads };
                if (!nextClassWorkloads[msg.payload.teacher.code]) {
                  const row: Record<string, number> = {};
                  for (const c of prev.classes) row[c.id] = 0;
                  nextClassWorkloads[msg.payload.teacher.code] = row;
                }
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teachers: nextTeachers,
                  targetClassWorkloads: nextClassWorkloads,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teacher:deleted': {
              setState((prev) => {
                const nextTeachers = prev.teachers.filter((t) => t.code !== msg.payload.teacherCode);
                const nextGrid = { ...prev.grid };
                for (const d of Object.keys(nextGrid) as DayName[]) {
                  const dayGrid = { ...(nextGrid[d] ?? {}) };
                  for (const pKey of Object.keys(dayGrid)) {
                    const row = { ...dayGrid[Number(pKey)] };
                    for (const cid of Object.keys(row)) {
                      if (row[cid]?.teacherCode === msg.payload.teacherCode) {
                        row[cid] = null;
                      }
                    }
                    dayGrid[Number(pKey)] = row;
                  }
                  nextGrid[d] = dayGrid;
                }
                const nextWorkloads = { ...prev.targetWorkloads };
                delete nextWorkloads[msg.payload.teacherCode];
                const nextClassWorkloads = { ...prev.targetClassWorkloads };
                delete nextClassWorkloads[msg.payload.teacherCode];
                const nextRequests = prev.teacherDayRequests.filter(
                  (r) => r.teacherCode !== msg.payload.teacherCode
                );
                const nextLocks = (prev.lockedTeacherCodes ?? []).filter(
                  (code) => code !== msg.payload.teacherCode
                );
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teachers: nextTeachers,
                  grid: nextGrid,
                  targetWorkloads: nextWorkloads,
                  targetClassWorkloads: nextClassWorkloads,
                  teacherDayRequests: nextRequests,
                  lockedTeacherCodes: nextLocks,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teacherLock:updated': {
              setState((prev) => {
                const validSet = new Set(prev.teachers.map((t) => t.code));
                const lockSet = new Set(
                  (prev.lockedTeacherCodes ?? []).filter((c) => validSet.has(c))
                );
                for (const code of msg.payload.teacherCodes ?? []) {
                  if (!validSet.has(code)) continue;
                  if (msg.payload.locked) lockSet.add(code);
                  else lockSet.delete(code);
                }
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  lockedTeacherCodes: Array.from(lockSet).sort((a, b) => a.localeCompare(b)),
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teachers:imported': {
              setState((prev) => {
                const nextSubjects = [...prev.subjects];
                for (const sub of msg.payload.subjectsToAdd ?? []) {
                  if (!nextSubjects.some((s) => s.code === sub.code)) {
                    nextSubjects.push(sub);
                  }
                }
                const teacherMap = new Map(prev.teachers.map((t) => [t.code, t]));
                const nextClassWorkloads = { ...prev.targetClassWorkloads };
                const nextWorkloads = { ...prev.targetWorkloads };
                for (const t of msg.payload.teachers) {
                  teacherMap.set(t.code, t);
                  if (!nextClassWorkloads[t.code]) {
                    const row: Record<string, number> = {};
                    for (const c of prev.classes) row[c.id] = 0;
                    nextClassWorkloads[t.code] = row;
                  }
                  if (
                    msg.payload.workloadTotals &&
                    msg.payload.workloadTotals[t.code] !== undefined
                  ) {
                    nextWorkloads[t.code] = msg.payload.workloadTotals[t.code];
                  } else if (nextWorkloads[t.code] === undefined) {
                    nextWorkloads[t.code] = 0;
                  }
                }
                const nextTeachers = Array.from(teacherMap.values()).sort((a, b) =>
                  a.code.localeCompare(b.code)
                );
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teachers: nextTeachers,
                  subjects: nextSubjects,
                  targetClassWorkloads: nextClassWorkloads,
                  targetWorkloads: nextWorkloads,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'class:added': {
              setState((prev) => {
                const existsC = prev.classes.some((c) => c.id === msg.payload.classInfo.id);
                const nextClasses = existsC
                  ? prev.classes
                  : [...prev.classes, msg.payload.classInfo].sort(
                      (a, b) => a.grade - b.grade || a.id.localeCompare(b.id)
                    );
                const nextClassWorkloads: Record<string, Record<string, number>> = {
                  ...prev.targetClassWorkloads,
                };
                for (const t of prev.teachers) {
                  const row = { ...(nextClassWorkloads[t.code] ?? {}) };
                  if (row[msg.payload.classInfo.id] === undefined) {
                    row[msg.payload.classInfo.id] = 0;
                  }
                  nextClassWorkloads[t.code] = row;
                }
                const nextLearningHours = {
                  ...prev.targetClassLearningHours,
                  [msg.payload.classInfo.id]:
                    prev.targetClassLearningHours[msg.payload.classInfo.id] ?? 42,
                };
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  classes: nextClasses,
                  targetClassWorkloads: nextClassWorkloads,
                  targetClassLearningHours: nextLearningHours,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'class:deleted': {
              setState((prev) => {
                const nextClasses = prev.classes.filter((c) => c.id !== msg.payload.classId);
                const nextGrid = { ...prev.grid };
                for (const d of Object.keys(nextGrid) as DayName[]) {
                  const dayGrid = { ...(nextGrid[d] ?? {}) };
                  for (const p of Object.keys(dayGrid)) {
                    const row = { ...dayGrid[Number(p)] };
                    delete row[msg.payload.classId];
                    dayGrid[Number(p)] = row;
                  }
                  nextGrid[d] = dayGrid;
                }
                const nextClassWorkloads: Record<string, Record<string, number>> = {};
                const nextWorkloads: Record<string, number> = { ...prev.targetWorkloads };
                for (const tCode of Object.keys(prev.targetClassWorkloads)) {
                  const row = { ...(prev.targetClassWorkloads[tCode] ?? {}) };
                  delete row[msg.payload.classId];
                  nextClassWorkloads[tCode] = row;
                  nextWorkloads[tCode] = sumTeacherClassWorkloads(row, nextClasses);
                }
                const nextLearningHours = { ...prev.targetClassLearningHours };
                delete nextLearningHours[msg.payload.classId];
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  classes: nextClasses,
                  grid: nextGrid,
                  targetClassWorkloads: nextClassWorkloads,
                  targetWorkloads: nextWorkloads,
                  targetClassLearningHours: nextLearningHours,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'subject:added': {
              setState((prev) => {
                const existsS = prev.subjects.some((s) => s.code === msg.payload.subject.code);
                const nextSubjects = existsS
                  ? prev.subjects.map((s) => (s.code === msg.payload.subject.code ? msg.payload.subject : s))
                  : [...prev.subjects, msg.payload.subject];
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  subjects: nextSubjects,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'subject:deleted': {
              setState((prev) => {
                const nextSubjects = prev.subjects.filter((s) => s.code !== msg.payload.subjectCode);
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  subjects: nextSubjects,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'workload:updated': {
              setState((prev) => {
                const prevRow = prev.targetClassWorkloads[msg.payload.teacherCode] ?? {};
                const nextRow = msg.payload.classId
                  ? { ...prevRow, [msg.payload.classId]: msg.payload.targetHours }
                  : prevRow;
                const nextClassWorkloads = {
                  ...prev.targetClassWorkloads,
                  [msg.payload.teacherCode]: nextRow,
                };
                const nextWorkloads = {
                  ...prev.targetWorkloads,
                  [msg.payload.teacherCode]: msg.payload.classId
                    ? sumTeacherClassWorkloads(nextRow, prev.classes)
                    : msg.payload.targetHours,
                };
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  targetClassWorkloads: nextClassWorkloads,
                  targetWorkloads: nextWorkloads,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'workloads:imported': {
              setState((prev) => {
                const nextClassWorkloads = { ...prev.targetClassWorkloads };
                const nextWorkloads = { ...prev.targetWorkloads };
                for (const [teacherCode, classPatch] of Object.entries(
                  msg.payload.workloadsByTeacher ?? {}
                )) {
                  const baseRow: Record<string, number> = {
                    ...(nextClassWorkloads[teacherCode] ?? {}),
                  };
                  for (const c of prev.classes) {
                    if (baseRow[c.id] === undefined) baseRow[c.id] = 0;
                  }
                  for (const [classId, hours] of Object.entries(classPatch ?? {})) {
                    baseRow[classId] = Math.max(0, Math.min(24, Math.floor(Number(hours) || 0)));
                  }
                  nextClassWorkloads[teacherCode] = baseRow;
                  nextWorkloads[teacherCode] = sumTeacherClassWorkloads(baseRow, prev.classes);
                }
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  targetClassWorkloads: nextClassWorkloads,
                  targetWorkloads: nextWorkloads,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'classLearning:updated': {
              setState((prev) => {
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  targetClassLearningHours: {
                    ...prev.targetClassLearningHours,
                    [msg.payload.classId]: msg.payload.targetHours,
                  },
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'schoolProfile:updated': {
              setState((prev) => {
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  schoolName: msg.payload.schoolName,
                  schoolAddress: msg.payload.schoolAddress,
                  semester: msg.payload.semester,
                  academicYear: msg.payload.academicYear,
                  schoolLogo:
                    msg.payload.schoolLogo === null
                      ? undefined
                      : typeof msg.payload.schoolLogo === 'string'
                        ? msg.payload.schoolLogo
                        : prev.schoolLogo,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'dailyTimeSlots:updated': {
              setState((prev) => {
                const nextDaily = { ...prev.dailyTimeSlots } as DailyScheduleConfig;
                for (const day of DAYS) {
                  const incoming = msg.payload.slotsByDay?.[day];
                  if (Array.isArray(incoming) && incoming.length > 0) {
                    nextDaily[day] = normalizeDayTimeSlots(day, incoming);
                  }
                }
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  dailyTimeSlots: nextDaily,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'holidays:updated': {
              setState((prev) => {
                const validSet = new Set(
                  (msg.payload.holidays ?? []).filter((d): d is DayName => DAYS.includes(d))
                );
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  holidays: DAYS.filter((d) => validSet.has(d)),
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teacherRequest:upserted': {
              setState((prev) => {
                const idx = prev.teacherDayRequests.findIndex(
                  (r) =>
                    r.id === msg.payload.request.id ||
                    r.teacherCode === msg.payload.request.teacherCode
                );
                const nextRequests =
                  idx >= 0
                    ? prev.teacherDayRequests.map((r, i) => (i === idx ? msg.payload.request : r))
                    : [msg.payload.request, ...prev.teacherDayRequests];
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teacherDayRequests: nextRequests,
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'teacherRequest:deleted': {
              setState((prev) => {
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teacherDayRequests: prev.teacherDayRequests.filter(
                    (r) => r.id !== msg.payload.requestId
                  ),
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'attendance:updated': {
              setState((prev) => {
                const prevAttendance = prev.teacherAttendance ?? {};
                const monthMap = { ...(prevAttendance[msg.payload.monthKey] ?? {}) };
                const prevEntry: TeacherMonthlyAttendance = monthMap[msg.payload.teacherCode] ?? {
                  marks: {},
                };
                const nextMarks = { ...prevEntry.marks };
                for (const [k, val] of Object.entries(msg.payload.marksPatch ?? {})) {
                  if (val === null) delete nextMarks[k];
                  else nextMarks[k] = val;
                }
                monthMap[msg.payload.teacherCode] = {
                  marks: nextMarks,
                  note:
                    typeof msg.payload.note === 'string' ? msg.payload.note : prevEntry.note,
                  officerName:
                    typeof msg.payload.officerName === 'string'
                      ? msg.payload.officerName
                      : prevEntry.officerName,
                  updatedAt: msg.activity.timestamp,
                  updatedBy: msg.payload.userName,
                };
                const exists = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  teacherAttendance: {
                    ...prevAttendance,
                    [msg.payload.monthKey]: monthMap,
                  },
                  activityLog: exists ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              break;
            }
            case 'alert:received': {
              setState((prev) => {
                const existsAlert = prev.alerts.some((a) => a.id === msg.alert.id);
                const existsAct = prev.activityLog.some((a) => a.id === msg.activity.id);
                const next: ScheduleState = {
                  ...prev,
                  version: msg.version,
                  lastSyncedAt: msg.activity.timestamp,
                  alerts: existsAlert ? prev.alerts : [msg.alert, ...prev.alerts].slice(0, 30),
                  activityLog: existsAct ? prev.activityLog : [msg.activity, ...prev.activityLog].slice(0, 60),
                };
                void saveCachedScheduleState(next);
                return next;
              });
              onIncomingAlertRef.current?.(msg.alert);
              break;
            }
            case 'state:restored': {
              const normalized = ensureScheduleStateDefaults(msg.state);
              setState(normalized);
              void saveCachedScheduleState(normalized);
              break;
            }
            case 'ack': {
              void (async () => {
                await removeOfflineMutation(msg.mutationId);
                const remaining = await loadOfflineMutations();
                setPendingCount(remaining.length);
              })();
              break;
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsStatus(navigator.onLine ? 'connecting' : 'offline');
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [isOnline, flushOfflineQueue]);

  useEffect(() => {
    sendWs({ type: 'presence:update', user, activeView });
  }, [activeView, user, sendWs]);

  const updateUserIdentity = useCallback(
    (nextUser: UserIdentity) => {
      setUser(nextUser);
      void saveUserIdentity(nextUser);
      sendWs({ type: 'presence:update', user: nextUser, activeView: activeViewRef.current });
    },
    [sendWs]
  );

  const reportFocusedSlot = useCallback(
    (focusedSlot?: string) => {
      sendWs({
        type: 'presence:update',
        user: userRef.current,
        activeView: activeViewRef.current,
        focusedSlot,
      });
    },
    [sendWs]
  );

  const queueOrSend = useCallback(
    async (mutation: PendingMutation) => {
      const sent = sendWs({ type: mutation.type, payload: mutation.payload } as WsClientMessage);
      if (!sent) {
        await enqueueOfflineMutation(mutation);
        const remaining = await loadOfflineMutations();
        setPendingCount(remaining.length);
      }
    },
    [sendWs]
  );

  const updateSlot = useCallback(
    async (day: DayName, period: number, classId: ClassId, slot: ScheduleSlot | null) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: SlotUpdatePayload = {
        mutationId,
        day,
        period,
        classId,
        slot: slot ? { ...slot, updatedAt: now, updatedBy: user.name } : null,
        userName: user.name,
      };

      setState((prev) => {
        const nextGrid = { ...prev.grid };
        const dayGrid = { ...(nextGrid[day] ?? {}) };
        const periodRow = { ...(dayGrid[period] ?? {}) };
        periodRow[classId] = payload.slot;
        dayGrid[period] = periodRow;
        nextGrid[day] = dayGrid;
        const next: ScheduleState = { ...prev, lastSyncedAt: now, grid: nextGrid };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'slot:update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const bulkUpdateSlots = useCallback(
    async (changes: BulkSlotChange[], summary: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: BulkSlotUpdatePayload = {
        mutationId,
        changes: changes.map((c) => ({
          ...c,
          slot: c.slot ? { ...c.slot, updatedAt: now, updatedBy: user.name } : null,
        })),
        summary,
        userName: user.name,
      };

      setState((prev) => {
        const nextGrid = { ...prev.grid };
        for (const ch of payload.changes) {
          const dayGrid = { ...(nextGrid[ch.day] ?? {}) };
          const periodRow = { ...(dayGrid[ch.period] ?? {}) };
          periodRow[ch.classId] = ch.slot;
          dayGrid[ch.period] = periodRow;
          nextGrid[ch.day] = dayGrid;
        }
        const next: ScheduleState = { ...prev, lastSyncedAt: now, grid: nextGrid };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'slots:bulk_update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const updatePiket = useCallback(
    async (day: DayName, petugas: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: PiketUpdatePayload = { mutationId, day, petugas, userName: user.name };

      setState((prev) => {
        const existsDay = prev.piket.some((p) => p.day === day);
        const nextPiket = existsDay
          ? prev.piket.map((p) => (p.day === day ? { day, petugas } : p))
          : [...prev.piket, { day, petugas }];
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          piket: nextPiket,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'piket:update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const updateTeacher = useCallback(
    async (teacher: Teacher) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeacherUpdatePayload = { mutationId, teacher, userName: user.name };

      setState((prev) => {
        const exists = prev.teachers.some((t) => t.code === teacher.code);
        const nextTeachers = exists
          ? prev.teachers.map((t) => (t.code === teacher.code ? teacher : t))
          : [...prev.teachers, teacher].sort((a, b) => a.code.localeCompare(b.code));
        const nextClassWorkloads = { ...prev.targetClassWorkloads };
        if (!nextClassWorkloads[teacher.code]) {
          const row: Record<string, number> = {};
          for (const c of prev.classes) row[c.id] = 0;
          nextClassWorkloads[teacher.code] = row;
        }
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teachers: nextTeachers,
          targetClassWorkloads: nextClassWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'teacher:update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const deleteTeacher = useCallback(
    async (teacherCode: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeacherDeletePayload = { mutationId, teacherCode, userName: user.name };

      setState((prev) => {
        const nextTeachers = prev.teachers.filter((t) => t.code !== teacherCode);
        const nextGrid = { ...prev.grid };
        for (const d of Object.keys(nextGrid) as DayName[]) {
          const dayGrid = { ...(nextGrid[d] ?? {}) };
          for (const pKey of Object.keys(dayGrid)) {
            const row = { ...dayGrid[Number(pKey)] };
            for (const cid of Object.keys(row)) {
              if (row[cid]?.teacherCode === teacherCode) {
                row[cid] = null;
              }
            }
            dayGrid[Number(pKey)] = row;
          }
          nextGrid[d] = dayGrid;
        }
        const nextWorkloads = { ...prev.targetWorkloads };
        delete nextWorkloads[teacherCode];
        const nextClassWorkloads = { ...prev.targetClassWorkloads };
        delete nextClassWorkloads[teacherCode];
        const nextRequests = prev.teacherDayRequests.filter((r) => r.teacherCode !== teacherCode);
        const nextLocks = (prev.lockedTeacherCodes ?? []).filter((c) => c !== teacherCode);
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teachers: nextTeachers,
          grid: nextGrid,
          targetWorkloads: nextWorkloads,
          targetClassWorkloads: nextClassWorkloads,
          teacherDayRequests: nextRequests,
          lockedTeacherCodes: nextLocks,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'teacher:delete', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const toggleTeachersLock = useCallback(
    async (teacherCodes: string[], locked: boolean, summary?: string) => {
      if (teacherCodes.length === 0) return;
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeacherLockUpdatePayload = {
        mutationId,
        teacherCodes,
        locked,
        summary,
        userName: user.name,
      };

      setState((prev) => {
        const validSet = new Set(prev.teachers.map((t) => t.code));
        const lockSet = new Set(
          (prev.lockedTeacherCodes ?? []).filter((c) => validSet.has(c))
        );
        for (const code of teacherCodes) {
          if (!validSet.has(code)) continue;
          if (locked) lockSet.add(code);
          else lockSet.delete(code);
        }
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          lockedTeacherCodes: Array.from(lockSet).sort((a, b) => a.localeCompare(b)),
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'teacherLock:update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const importTeachers = useCallback(
    async (input: {
      teachers: Teacher[];
      subjectsToAdd?: SubjectItem[];
      workloadTotals?: Record<string, number>;
      summary?: string;
    }) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeachersImportPayload = {
        mutationId,
        teachers: input.teachers,
        subjectsToAdd: input.subjectsToAdd,
        workloadTotals: input.workloadTotals,
        summary: input.summary,
        userName: user.name,
      };

      setState((prev) => {
        const nextSubjects = [...prev.subjects];
        for (const sub of input.subjectsToAdd ?? []) {
          if (!nextSubjects.some((s) => s.code === sub.code)) {
            nextSubjects.push(sub);
          }
        }
        const teacherMap = new Map(prev.teachers.map((t) => [t.code, t]));
        const nextClassWorkloads = { ...prev.targetClassWorkloads };
        const nextWorkloads = { ...prev.targetWorkloads };
        for (const t of input.teachers) {
          teacherMap.set(t.code, t);
          if (!nextClassWorkloads[t.code]) {
            const row: Record<string, number> = {};
            for (const c of prev.classes) row[c.id] = 0;
            nextClassWorkloads[t.code] = row;
          }
          if (input.workloadTotals && input.workloadTotals[t.code] !== undefined) {
            nextWorkloads[t.code] = input.workloadTotals[t.code];
          } else if (nextWorkloads[t.code] === undefined) {
            nextWorkloads[t.code] = 0;
          }
        }
        const nextTeachers = Array.from(teacherMap.values()).sort((a, b) =>
          a.code.localeCompare(b.code)
        );
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teachers: nextTeachers,
          subjects: nextSubjects,
          targetClassWorkloads: nextClassWorkloads,
          targetWorkloads: nextWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'teachers:import', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const addClass = useCallback(
    async (classInfo: ClassInfo) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: ClassAddPayload = { mutationId, classInfo, userName: user.name };

      setState((prev) => {
        if (prev.classes.some((c) => c.id === classInfo.id)) return prev;
        const nextClasses = [...prev.classes, classInfo].sort(
          (a, b) => a.grade - b.grade || a.id.localeCompare(b.id)
        );
        const nextClassWorkloads: Record<string, Record<string, number>> = {
          ...prev.targetClassWorkloads,
        };
        for (const t of prev.teachers) {
          const row = { ...(nextClassWorkloads[t.code] ?? {}) };
          if (row[classInfo.id] === undefined) row[classInfo.id] = 0;
          nextClassWorkloads[t.code] = row;
        }
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          classes: nextClasses,
          targetClassWorkloads: nextClassWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'class:add', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const deleteClass = useCallback(
    async (classId: ClassId) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: ClassDeletePayload = { mutationId, classId, userName: user.name };

      setState((prev) => {
        const nextClasses = prev.classes.filter((c) => c.id !== classId);
        const nextGrid = { ...prev.grid };
        for (const d of Object.keys(nextGrid) as DayName[]) {
          const dayGrid = { ...(nextGrid[d] ?? {}) };
          for (const p of Object.keys(dayGrid)) {
            const row = { ...dayGrid[Number(p)] };
            delete row[classId];
            dayGrid[Number(p)] = row;
          }
          nextGrid[d] = dayGrid;
        }
        const nextClassWorkloads: Record<string, Record<string, number>> = {};
        const nextWorkloads: Record<string, number> = { ...prev.targetWorkloads };
        for (const tCode of Object.keys(prev.targetClassWorkloads)) {
          const row = { ...(prev.targetClassWorkloads[tCode] ?? {}) };
          delete row[classId];
          nextClassWorkloads[tCode] = row;
          nextWorkloads[tCode] = sumTeacherClassWorkloads(row, nextClasses);
        }
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          classes: nextClasses,
          grid: nextGrid,
          targetClassWorkloads: nextClassWorkloads,
          targetWorkloads: nextWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'class:delete', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const addSubject = useCallback(
    async (subject: SubjectItem) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: SubjectAddPayload = { mutationId, subject, userName: user.name };

      setState((prev) => {
        const exists = prev.subjects.some((s) => s.code === subject.code);
        const nextSubjects = exists
          ? prev.subjects.map((s) => (s.code === subject.code ? subject : s))
          : [...prev.subjects, subject];
        const next: ScheduleState = { ...prev, lastSyncedAt: now, subjects: nextSubjects };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'subject:add', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const deleteSubject = useCallback(
    async (subjectCode: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: SubjectDeletePayload = { mutationId, subjectCode, userName: user.name };

      setState((prev) => {
        const nextSubjects = prev.subjects.filter((s) => s.code !== subjectCode);
        const next: ScheduleState = { ...prev, lastSyncedAt: now, subjects: nextSubjects };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'subject:delete', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const updateWorkloadTarget = useCallback(
    async (teacherCode: string, classId: ClassId, targetHours: number) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: WorkloadUpdatePayload = {
        mutationId,
        teacherCode,
        classId,
        targetHours,
        userName: user.name,
      };

      setState((prev) => {
        const nextRow = {
          ...(prev.targetClassWorkloads[teacherCode] ?? {}),
          [classId]: targetHours,
        };
        const nextClassWorkloads = {
          ...prev.targetClassWorkloads,
          [teacherCode]: nextRow,
        };
        const nextWorkloads = {
          ...prev.targetWorkloads,
          [teacherCode]: sumTeacherClassWorkloads(nextRow, prev.classes),
        };
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          targetClassWorkloads: nextClassWorkloads,
          targetWorkloads: nextWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'workload:update', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const importWorkloads = useCallback(
    async (input: {
      workloadsByTeacher: Record<string, Record<ClassId, number>>;
      summary?: string;
    }) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: WorkloadsImportPayload = {
        mutationId,
        workloadsByTeacher: input.workloadsByTeacher,
        summary: input.summary,
        userName: user.name,
      };

      setState((prev) => {
        const nextClassWorkloads = { ...prev.targetClassWorkloads };
        const nextWorkloads = { ...prev.targetWorkloads };
        for (const [teacherCode, classPatch] of Object.entries(input.workloadsByTeacher ?? {})) {
          const baseRow: Record<string, number> = {
            ...(nextClassWorkloads[teacherCode] ?? {}),
          };
          for (const c of prev.classes) {
            if (baseRow[c.id] === undefined) baseRow[c.id] = 0;
          }
          for (const [classId, hours] of Object.entries(classPatch ?? {})) {
            baseRow[classId] = Math.max(0, Math.min(24, Math.floor(Number(hours) || 0)));
          }
          nextClassWorkloads[teacherCode] = baseRow;
          nextWorkloads[teacherCode] = sumTeacherClassWorkloads(baseRow, prev.classes);
        }
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          targetClassWorkloads: nextClassWorkloads,
          targetWorkloads: nextWorkloads,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'workloads:import', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const updateClassLearningTarget = useCallback(
    async (classId: ClassId, targetHours: number) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: ClassLearningTargetUpdatePayload = {
        mutationId,
        classId,
        targetHours,
        userName: user.name,
      };

      setState((prev) => {
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          targetClassLearningHours: {
            ...prev.targetClassLearningHours,
            [classId]: targetHours,
          },
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'classLearning:update',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const sendBroadcastAlert = useCallback(
    async (input: Omit<BroadcastAlert, 'id' | 'createdAt' | 'sender'>) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const alert: BroadcastAlert = {
        ...input,
        id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: user.name,
        createdAt: now,
      };
      const payload: AlertSendPayload = { mutationId, alert };

      setState((prev) => {
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          alerts: [alert, ...prev.alerts].slice(0, 30),
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({ id: mutationId, type: 'alert:send', payload, createdAt: now });
    },
    [user.name, queueOrSend]
  );

  const updateSchoolProfile = useCallback(
    async (profile: {
      schoolName: string;
      schoolAddress: string;
      semester: string;
      academicYear: string;
      schoolLogo?: string | null;
    }) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: SchoolProfileUpdatePayload = {
        mutationId,
        schoolName: profile.schoolName.trim(),
        schoolAddress: profile.schoolAddress.trim(),
        semester: profile.semester.trim(),
        academicYear: profile.academicYear.trim(),
        schoolLogo: profile.schoolLogo,
        userName: user.name,
      };

      setState((prev) => {
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          schoolName: payload.schoolName || prev.schoolName,
          schoolAddress: payload.schoolAddress || prev.schoolAddress,
          semester: payload.semester || prev.semester,
          academicYear: payload.academicYear || prev.academicYear,
          schoolLogo:
            payload.schoolLogo === null
              ? undefined
              : typeof payload.schoolLogo === 'string'
                ? payload.schoolLogo
                : prev.schoolLogo,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'schoolProfile:update',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const upsertTeacherDayRequest = useCallback(
    async (input: {
      id?: string;
      teacherCode: string;
      preferredDays: DayName[];
      avoidDays: DayName[];
      note?: string;
      status?: TeacherDayRequest['status'];
    }) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const existing = state.teacherDayRequests.find(
        (r) => (input.id && r.id === input.id) || r.teacherCode === input.teacherCode
      );
      const request: TeacherDayRequest = {
        id: existing?.id ?? input.id ?? `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        teacherCode: input.teacherCode,
        preferredDays: input.preferredDays,
        avoidDays: input.avoidDays,
        note: input.note?.trim() || undefined,
        status: input.status ?? existing?.status ?? 'pending',
        requestedBy: existing?.requestedBy ?? user.name,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      const payload: TeacherDayRequestUpsertPayload = {
        mutationId,
        request,
        userName: user.name,
      };

      setState((prev) => {
        const idx = prev.teacherDayRequests.findIndex(
          (r) => r.id === request.id || r.teacherCode === request.teacherCode
        );
        const nextRequests =
          idx >= 0
            ? prev.teacherDayRequests.map((r, i) => (i === idx ? request : r))
            : [request, ...prev.teacherDayRequests];
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teacherDayRequests: nextRequests,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'teacherRequest:upsert',
        payload,
        createdAt: now,
      });
    },
    [state.teacherDayRequests, user.name, queueOrSend]
  );

  const deleteTeacherDayRequest = useCallback(
    async (requestId: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeacherDayRequestDeletePayload = {
        mutationId,
        requestId,
        userName: user.name,
      };

      setState((prev) => {
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teacherDayRequests: prev.teacherDayRequests.filter((r) => r.id !== requestId),
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'teacherRequest:delete',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const updateDailyTimeSlots = useCallback(
    async (slotsByDay: Partial<DailyScheduleConfig>, summary?: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const normalizedByDay: Partial<DailyScheduleConfig> = {};
      for (const day of DAYS) {
        const raw = slotsByDay[day];
        if (Array.isArray(raw) && raw.length > 0) {
          normalizedByDay[day] = normalizeDayTimeSlots(day, raw);
        }
      }
      const payload: DailyTimeSlotsUpdatePayload = {
        mutationId,
        slotsByDay: normalizedByDay,
        summary,
        userName: user.name,
      };

      setState((prev) => {
        const nextDaily: DailyScheduleConfig = {
          ...prev.dailyTimeSlots,
          ...normalizedByDay,
        };
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          dailyTimeSlots: nextDaily,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'dailyTimeSlots:update',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const restoreFromBackupState = useCallback(
    async (backupState: ScheduleState, summary?: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const normalized = ensureScheduleStateDefaults(backupState);
      const payload: StateRestorePayload = {
        mutationId,
        state: normalized,
        summary,
        userName: user.name,
      };

      setState((prev) => {
        const next: ScheduleState = {
          ...normalized,
          version: prev.version,
          lastSyncedAt: now,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'state:restore',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const updateHolidays = useCallback(
    async (holidays: DayName[], summary?: string) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const validSet = new Set(holidays.filter((d) => DAYS.includes(d)));
      const normalizedHolidays = DAYS.filter((d) => validSet.has(d));
      const payload: HolidaysUpdatePayload = {
        mutationId,
        holidays: normalizedHolidays,
        summary,
        userName: user.name,
      };

      setState((prev) => {
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          holidays: normalizedHolidays,
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'holidays:update',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  const updateTeacherAttendance = useCallback(
    async (input: {
      monthKey: string;
      teacherCode: string;
      marksPatch?: Record<string, AttendanceMark | null>;
      note?: string;
      officerName?: string;
      summary?: string;
    }) => {
      const now = new Date().toISOString();
      const mutationId = `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const payload: TeacherAttendanceUpdatePayload = {
        mutationId,
        monthKey: input.monthKey,
        teacherCode: input.teacherCode,
        marksPatch: input.marksPatch ?? {},
        note: input.note,
        officerName: input.officerName,
        summary: input.summary,
        userName: user.name,
      };

      setState((prev) => {
        const prevAttendance = prev.teacherAttendance ?? {};
        const monthMap = { ...(prevAttendance[input.monthKey] ?? {}) };
        const prevEntry: TeacherMonthlyAttendance = monthMap[input.teacherCode] ?? { marks: {} };
        const nextMarks = { ...prevEntry.marks };
        for (const [k, val] of Object.entries(payload.marksPatch)) {
          if (val === null) delete nextMarks[k];
          else nextMarks[k] = val;
        }
        monthMap[input.teacherCode] = {
          marks: nextMarks,
          note: typeof input.note === 'string' ? input.note : prevEntry.note,
          officerName:
            typeof input.officerName === 'string' ? input.officerName : prevEntry.officerName,
          updatedAt: now,
          updatedBy: user.name,
        };
        const next: ScheduleState = {
          ...prev,
          lastSyncedAt: now,
          teacherAttendance: {
            ...prevAttendance,
            [input.monthKey]: monthMap,
          },
        };
        void saveCachedScheduleState(next);
        return next;
      });

      await queueOrSend({
        id: mutationId,
        type: 'attendance:update',
        payload,
        createdAt: now,
      });
    },
    [user.name, queueOrSend]
  );

  return {
    state,
    isHydrated,
    isOnline,
    wsStatus,
    presenceUsers,
    pendingCount,
    user,
    updateUserIdentity,
    reportFocusedSlot,
    updateSlot,
    bulkUpdateSlots,
    updatePiket,
    updateTeacher,
    deleteTeacher,
    toggleTeachersLock,
    importTeachers,
    addClass,
    deleteClass,
    addSubject,
    deleteSubject,
    updateWorkloadTarget,
    importWorkloads,
    updateClassLearningTarget,
    updateSchoolProfile,
    updateDailyTimeSlots,
    updateHolidays,
    upsertTeacherDayRequest,
    deleteTeacherDayRequest,
    updateTeacherAttendance,
    sendBroadcastAlert,
    restoreFromBackupState,
    flushOfflineQueue,
  };
}
