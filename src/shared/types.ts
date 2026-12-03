export type DayName = 'SENIN' | 'SELASA' | 'RABU' | 'KAMIS' | 'JUMAT' | 'SABTU' | 'MINGGU';

export type ClassId = string;

export interface ClassInfo {
  id: ClassId;
  roman: string;
  grade: 7 | 8 | 9;
  track?: 'PUTRA' | 'PUTRI';
  section: string;
}

export interface SubjectItem {
  code: string;
  name: string;
}

export type PeriodSlotType = 'pbm' | 'break' | 'prayer' | 'ceremony';

export interface PeriodSlot {
  id?: string;
  period: number; // >=1 for PBM, 0 for Upacara/Literasi, < 0 for Istirahat/Sholat
  slotType?: PeriodSlotType;
  label: string;
  title?: string;
  time: string;
  startMinutes: number;
  endMinutes: number;
  isBreak?: boolean;
}

export type DailyScheduleConfig = Record<DayName, PeriodSlot[]>;

export interface Teacher {
  code: string; // '00'..'60'
  name: string;
  shortName: string;
  subjectCode: string;
  subjectName: string;
}

export interface ScheduleSlot {
  teacherCode: string;
  subjectCode: string;
  updatedAt?: string;
  updatedBy?: string;
  note?: string;
}

export type ScheduleGrid = Record<DayName, Record<number, Record<ClassId, ScheduleSlot | null>>>;

export interface PiketEntry {
  day: DayName;
  petugas?: string;
  putra?: string;
  putri?: string;
}

export interface BroadcastAlert {
  id: string;
  title: string;
  message: string;
  sender: string;
  targetTeacherCode?: string;
  targetClassId?: ClassId;
  createdAt: string;
  priority: 'normal' | 'urgent';
}

export interface ActivityLogEntry {
  id: string;
  action: string;
  detail: string;
  userName: string;
  timestamp: string;
}

export interface TeacherDayRequest {
  id: string;
  teacherCode: string;
  preferredDays: DayName[];
  avoidDays: DayName[];
  note?: string;
  status: 'pending' | 'applied' | 'rejected';
  requestedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceMark = 'H' | 'I' | 'S' | 'A' | 'T';

export interface TeacherMonthlyAttendance {
  marks: Record<string, AttendanceMark>;
  note?: string;
  officerName?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ScheduleState {
  schoolName: string;
  schoolAddress: string;
  schoolLogo?: string;
  semester: string;
  academicYear: string;
  version: number;
  lastSyncedAt: string;
  holidays: DayName[];
  classes: ClassInfo[];
  subjects: SubjectItem[];
  teachers: Teacher[];
  dailyTimeSlots: DailyScheduleConfig;
  targetWorkloads: Record<string, number>;
  targetClassWorkloads: Record<string, Record<ClassId, number>>;
  targetClassLearningHours: Record<ClassId, number>;
  teacherDayRequests: TeacherDayRequest[];
  lockedTeacherCodes: string[];
  teacherAttendance?: Record<string, Record<string, TeacherMonthlyAttendance>>;
  piket: PiketEntry[];
  grid: ScheduleGrid;
  alerts: BroadcastAlert[];
  activityLog: ActivityLogEntry[];
}

export type UserRole = 'admin' | 'teacher' | 'piket' | 'student';

export interface UserIdentity {
  clientId: string;
  name: string;
  role: UserRole;
  teacherCode?: string;
  classId?: ClassId;
}

export interface PresenceUser extends UserIdentity {
  activeView: string;
  focusedSlot?: string;
  connectedAt: string;
}

export interface SlotUpdatePayload {
  mutationId: string;
  day: DayName;
  period: number;
  classId: ClassId;
  slot: ScheduleSlot | null;
  userName: string;
}

export interface BulkSlotChange {
  day: DayName;
  period: number;
  classId: ClassId;
  slot: ScheduleSlot | null;
}

export interface BulkSlotUpdatePayload {
  mutationId: string;
  changes: BulkSlotChange[];
  summary: string;
  userName: string;
}

export interface PiketUpdatePayload {
  mutationId: string;
  day: DayName;
  petugas: string;
  putra?: string;
  putri?: string;
  userName: string;
}

export interface TeacherUpdatePayload {
  mutationId: string;
  teacher: Teacher;
  userName: string;
}

export interface TeacherDeletePayload {
  mutationId: string;
  teacherCode: string;
  userName: string;
}

export interface TeacherLockUpdatePayload {
  mutationId: string;
  teacherCodes: string[];
  locked: boolean;
  summary?: string;
  userName: string;
}

export interface TeachersImportPayload {
  mutationId: string;
  teachers: Teacher[];
  subjectsToAdd?: SubjectItem[];
  workloadTotals?: Record<string, number>;
  summary?: string;
  userName: string;
}

export interface ClassAddPayload {
  mutationId: string;
  classInfo: ClassInfo;
  userName: string;
}

export interface ClassDeletePayload {
  mutationId: string;
  classId: ClassId;
  userName: string;
}

export interface SubjectAddPayload {
  mutationId: string;
  subject: SubjectItem;
  userName: string;
}

export interface SubjectDeletePayload {
  mutationId: string;
  subjectCode: string;
  userName: string;
}

export interface WorkloadUpdatePayload {
  mutationId: string;
  teacherCode: string;
  classId: ClassId;
  targetHours: number;
  userName: string;
}

export interface WorkloadsImportPayload {
  mutationId: string;
  workloadsByTeacher: Record<string, Record<ClassId, number>>;
  summary?: string;
  userName: string;
}

export interface ClassLearningTargetUpdatePayload {
  mutationId: string;
  classId: ClassId;
  targetHours: number;
  userName: string;
}

export interface SchoolProfileUpdatePayload {
  mutationId: string;
  schoolName: string;
  schoolAddress: string;
  semester: string;
  academicYear: string;
  schoolLogo?: string | null;
  userName: string;
}

export interface TeacherDayRequestUpsertPayload {
  mutationId: string;
  request: TeacherDayRequest;
  userName: string;
}

export interface TeacherDayRequestDeletePayload {
  mutationId: string;
  requestId: string;
  userName: string;
}

export interface DailyTimeSlotsUpdatePayload {
  mutationId: string;
  slotsByDay: Partial<DailyScheduleConfig>;
  summary?: string;
  userName: string;
}

export interface HolidaysUpdatePayload {
  mutationId: string;
  holidays: DayName[];
  summary?: string;
  userName: string;
}

export interface AlertSendPayload {
  mutationId: string;
  alert: BroadcastAlert;
}

export interface StateRestorePayload {
  mutationId: string;
  state: ScheduleState;
  summary?: string;
  userName: string;
}

export interface TeacherAttendanceUpdatePayload {
  mutationId: string;
  monthKey: string;
  teacherCode: string;
  marksPatch: Record<string, AttendanceMark | null>;
  note?: string;
  officerName?: string;
  summary?: string;
  userName: string;
}

export interface PendingMutation {
  id: string;
  type:
    | 'slot:update'
    | 'slots:bulk_update'
    | 'piket:update'
    | 'teacher:update'
    | 'teacher:delete'
    | 'teacherLock:update'
    | 'teachers:import'
    | 'class:add'
    | 'class:delete'
    | 'subject:add'
    | 'subject:delete'
    | 'workload:update'
    | 'workloads:import'
    | 'classLearning:update'
    | 'schoolProfile:update'
    | 'dailyTimeSlots:update'
    | 'holidays:update'
    | 'teacherRequest:upsert'
    | 'teacherRequest:delete'
    | 'attendance:update'
    | 'alert:send'
    | 'state:restore';
  payload:
    | SlotUpdatePayload
    | BulkSlotUpdatePayload
    | PiketUpdatePayload
    | TeacherUpdatePayload
    | TeacherDeletePayload
    | TeacherLockUpdatePayload
    | TeachersImportPayload
    | ClassAddPayload
    | ClassDeletePayload
    | SubjectAddPayload
    | SubjectDeletePayload
    | WorkloadUpdatePayload
    | WorkloadsImportPayload
    | ClassLearningTargetUpdatePayload
    | SchoolProfileUpdatePayload
    | DailyTimeSlotsUpdatePayload
    | HolidaysUpdatePayload
    | TeacherDayRequestUpsertPayload
    | TeacherDayRequestDeletePayload
    | TeacherAttendanceUpdatePayload
    | AlertSendPayload
    | StateRestorePayload;
  createdAt: string;
}

export type WsClientMessage =
  | { type: 'presence:join'; user: UserIdentity; activeView: string }
  | { type: 'presence:update'; activeView: string; focusedSlot?: string; user: UserIdentity }
  | { type: 'state:request' }
  | { type: 'slot:update'; payload: SlotUpdatePayload }
  | { type: 'slots:bulk_update'; payload: BulkSlotUpdatePayload }
  | { type: 'piket:update'; payload: PiketUpdatePayload }
  | { type: 'teacher:update'; payload: TeacherUpdatePayload }
  | { type: 'teacher:delete'; payload: TeacherDeletePayload }
  | { type: 'teacherLock:update'; payload: TeacherLockUpdatePayload }
  | { type: 'teachers:import'; payload: TeachersImportPayload }
  | { type: 'class:add'; payload: ClassAddPayload }
  | { type: 'class:delete'; payload: ClassDeletePayload }
  | { type: 'subject:add'; payload: SubjectAddPayload }
  | { type: 'subject:delete'; payload: SubjectDeletePayload }
  | { type: 'workload:update'; payload: WorkloadUpdatePayload }
  | { type: 'workloads:import'; payload: WorkloadsImportPayload }
  | { type: 'classLearning:update'; payload: ClassLearningTargetUpdatePayload }
  | { type: 'schoolProfile:update'; payload: SchoolProfileUpdatePayload }
  | { type: 'dailyTimeSlots:update'; payload: DailyTimeSlotsUpdatePayload }
  | { type: 'holidays:update'; payload: HolidaysUpdatePayload }
  | { type: 'teacherRequest:upsert'; payload: TeacherDayRequestUpsertPayload }
  | { type: 'teacherRequest:delete'; payload: TeacherDayRequestDeletePayload }
  | { type: 'attendance:update'; payload: TeacherAttendanceUpdatePayload }
  | { type: 'alert:send'; payload: AlertSendPayload }
  | { type: 'state:restore'; payload: StateRestorePayload };

export type WsServerMessage =
  | { type: 'state:init'; state: ScheduleState; users: PresenceUser[] }
  | { type: 'presence:list'; users: PresenceUser[] }
  | { type: 'slot:updated'; payload: SlotUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'slots:bulk_updated'; payload: BulkSlotUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'piket:updated'; payload: PiketUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'teacher:updated'; payload: TeacherUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'teacher:deleted'; payload: TeacherDeletePayload; version: number; activity: ActivityLogEntry }
  | { type: 'teacherLock:updated'; payload: TeacherLockUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'teachers:imported'; payload: TeachersImportPayload; version: number; activity: ActivityLogEntry }
  | { type: 'class:added'; payload: ClassAddPayload; version: number; activity: ActivityLogEntry }
  | { type: 'class:deleted'; payload: ClassDeletePayload; version: number; activity: ActivityLogEntry }
  | { type: 'subject:added'; payload: SubjectAddPayload; version: number; activity: ActivityLogEntry }
  | { type: 'subject:deleted'; payload: SubjectDeletePayload; version: number; activity: ActivityLogEntry }
  | { type: 'workload:updated'; payload: WorkloadUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'workloads:imported'; payload: WorkloadsImportPayload; version: number; activity: ActivityLogEntry }
  | { type: 'classLearning:updated'; payload: ClassLearningTargetUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'schoolProfile:updated'; payload: SchoolProfileUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'dailyTimeSlots:updated'; payload: DailyTimeSlotsUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'holidays:updated'; payload: HolidaysUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'teacherRequest:upserted'; payload: TeacherDayRequestUpsertPayload; version: number; activity: ActivityLogEntry }
  | { type: 'teacherRequest:deleted'; payload: TeacherDayRequestDeletePayload; version: number; activity: ActivityLogEntry }
  | { type: 'attendance:updated'; payload: TeacherAttendanceUpdatePayload; version: number; activity: ActivityLogEntry }
  | { type: 'alert:received'; alert: BroadcastAlert; version: number; activity: ActivityLogEntry }
  | { type: 'state:restored'; state: ScheduleState; version: number; activity: ActivityLogEntry }
  | { type: 'ack'; mutationId: string; version: number }
  | { type: 'error'; message: string };
