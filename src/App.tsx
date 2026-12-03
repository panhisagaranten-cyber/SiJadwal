import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck2,
  CalendarDays,
  ClipboardCheck,
  Clock,
  CreditCard,
  LayoutDashboard,
  Menu,
  Moon,
  Sun,
  UserCog,
  WifiOff,
  X,
} from 'lucide-react';
import { IdentityModal } from './components/IdentityModal';
import { LiveDashboardView } from './components/LiveDashboardView';
import { MasterMatrixView } from './components/MasterMatrixView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RemindersOfflineView } from './components/RemindersOfflineView';
import { ScheduleCardsView } from './components/ScheduleCardsView';
import { SchoolCrest } from './components/SchoolCrest';
import { SchoolSettingsModal } from './components/SchoolSettingsModal';
import { TeacherAttendanceView } from './components/TeacherAttendanceView';
import { TeacherDayRequestsView } from './components/TeacherDayRequestsView';
import { TimeSlotsSettingsView } from './components/TimeSlotsSettingsView';
import { WorkloadMatrixView } from './components/WorkloadMatrixView';
import { useAutoReminders } from './hooks/useAutoReminders';
import { useScheduleSync } from './hooks/useScheduleSync';
import {
  autoRepairScheduleFromWorkloads,
  autoResolveScheduleConflicts,
  detectScheduleConflicts,
} from './shared/scheduleUtils';
import type {
  BroadcastAlert,
  ClassId,
  DayName,
} from './shared/types';

type ActiveView =
  | 'dashboard'
  | 'matrix'
  | 'cards'
  | 'attendance'
  | 'workload'
  | 'requests'
  | 'timeSlots'
  | 'reminders';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Beranda Langsung', icon: LayoutDashboard },
  { id: 'matrix', label: 'Jadwal Induk', icon: CalendarDays },
  { id: 'cards', label: 'Kartu Guru & Kelas', icon: CreditCard },
  { id: 'attendance', label: 'Rekap Absen Guru', icon: ClipboardCheck },
  { id: 'workload', label: 'Beban Mengajar', icon: BarChart3 },
  { id: 'requests', label: 'Permintaan Hari Guru', icon: CalendarCheck2 },
  { id: 'timeSlots', label: 'Jam & Waktu Harian', icon: Clock },
  { id: 'reminders', label: 'Pengingat & Luring', icon: Bell },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [schoolSettingsOpen, setSchoolSettingsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  const [cardMode, setCardMode] = useState<'teacher' | 'class'>('teacher');
  const [selectedTeacherCode, setSelectedTeacherCode] = useState<string>('24');
  const [selectedClassId, setSelectedClassId] = useState<ClassId>('7D');
  const [matrixFocusCell, setMatrixFocusCell] = useState<{
    day: DayName;
    period: number;
    classId: ClassId;
  } | null>(null);

  const pushToastRef = useRef<(title: string, body: string, urgent?: boolean) => void>(() => {});

  const handleIncomingAlert = useCallback((alert: BroadcastAlert) => {
    pushToastRef.current(
      alert.title,
      `${alert.message} (${alert.sender})`,
      alert.priority === 'urgent'
    );
  }, []);

  const {
    state,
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
    upsertTeacherDayRequest,
    deleteTeacherDayRequest,
    updateDailyTimeSlots,
    updateHolidays,
    updateTeacherAttendance,
    sendBroadcastAlert,
    restoreFromBackupState,
    flushOfflineQueue,
  } = useScheduleSync(activeView, handleIncomingAlert);

  const {
    settings,
    updateSettings,
    permission,
    enableBrowserPermission,
    toasts,
    pushToast,
    dismissToast,
    session,
    activeDay,
    activeMinutes,
    simulatedDay,
    setSimulatedDay,
    simulatedMinutes,
    setSimulatedMinutes,
    resetSimulation,
    upcomingReminders,
    triggerTestReminder,
  } = useAutoReminders(state, user);

  pushToastRef.current = pushToast;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.title = `SiJadwal ZAHA — ${state.schoolName}`;
  }, [state.schoolName]);

  const { cellConflictMap, conflicts } = useMemo(
    () =>
      detectScheduleConflicts(
        state.grid,
        state.teachers,
        state.classes,
        state.dailyTimeSlots,
        state.holidays
      ),
    [state.grid, state.teachers, state.classes, state.dailyTimeSlots, state.holidays]
  );

  const handleAutoResolveConflicts = useCallback(async () => {
    const result = autoResolveScheduleConflicts(
      state.grid,
      state.teachers,
      state.classes,
      state.dailyTimeSlots,
      state.holidays,
      state.lockedTeacherCodes
    );
    if (result.changes.length === 0) {
      pushToast(
        'Perbaikan Otomatis',
        (result.lockedSkippedCount ?? 0) > 0
          ? `Bentrok melibatkan ${result.lockedSkippedCount} slot guru yang terkunci sehingga tidak digeser otomatis.`
          : 'Tidak ada slot bentrok yang dapat dipindahkan otomatis.',
        false
      );
      return;
    }
    await bulkUpdateSlots(
      result.changes,
      `Perbaikan otomatis ${result.resolvedSummary.length} bentrok jadwal (${result.changes.length} sel)`
    );
    pushToast(
      `Berhasil Memperbaiki ${result.resolvedSummary.length} Bentrok`,
      result.resolvedSummary.slice(0, 2).join(' · ') +
        (result.unresolvedCount > 0 ? ` (${result.unresolvedCount} perlu tinjauan manual)` : ''),
      false
    );
  }, [
    state.grid,
    state.teachers,
    state.classes,
    state.dailyTimeSlots,
    state.holidays,
    state.lockedTeacherCodes,
    bulkUpdateSlots,
    pushToast,
  ]);

  const handleAutoRepairWorkload = useCallback(async () => {
    const result = autoRepairScheduleFromWorkloads(
      state.grid,
      state.teachers,
      state.classes,
      state.targetClassWorkloads,
      state.teacherDayRequests,
      state.dailyTimeSlots,
      state.holidays,
      state.lockedTeacherCodes
    );
    if (result.changes.length === 0) {
      pushToast(
        'Jadwal Sudah Sesuai',
        (state.lockedTeacherCodes?.length ?? 0) > 0
          ? `Tidak ada pergeseran jadwal. ${state.lockedTeacherCodes.length} jadwal guru terkunci dipertahankan tetap.`
          : 'Beban mengajar, aturan blok jam, dan permintaan hari guru sudah sinkron dengan Jadwal Induk.',
        false
      );
      return;
    }
    await bulkUpdateSlots(
      result.changes,
      `Perbaikan otomatis beban mengajar, blok jam & hari guru (${result.changes.length} sel)`
    );
    pushToast(
      `Jadwal Induk Diperbaiki (${result.repairedCount} Sel)`,
      result.summary.join(' ') +
        (result.remainingIssues > 0
          ? ` · ${result.remainingIssues} blok memerlukan penyesuaian manual.`
          : ' · Semua beban dan blok jam sudah sesuai!'),
      result.remainingIssues > 0
    );
  }, [
    state.grid,
    state.teachers,
    state.classes,
    state.targetClassWorkloads,
    state.teacherDayRequests,
    state.dailyTimeSlots,
    state.holidays,
    state.lockedTeacherCodes,
    bulkUpdateSlots,
    pushToast,
  ]);

  const handleApplyTeacherDayRequests = useCallback(async () => {
    const result = autoRepairScheduleFromWorkloads(
      state.grid,
      state.teachers,
      state.classes,
      state.targetClassWorkloads,
      state.teacherDayRequests,
      state.dailyTimeSlots,
      state.holidays,
      state.lockedTeacherCodes
    );
    if (result.changes.length > 0) {
      await bulkUpdateSlots(
        result.changes,
        `Penyesuaian jadwal mengikuti permintaan hari guru (${result.changes.length} sel)`
      );
    }
    for (const req of state.teacherDayRequests) {
      if (
        req.status !== 'rejected' &&
        req.status !== 'applied' &&
        result.satisfiedRequestTeacherCodes.includes(req.teacherCode)
      ) {
        await upsertTeacherDayRequest({
          id: req.id,
          teacherCode: req.teacherCode,
          preferredDays: req.preferredDays,
          avoidDays: req.avoidDays,
          note: req.note,
          status: 'applied',
        });
      }
    }
    const satisfiedCount = result.satisfiedRequestTeacherCodes.length;
    const lockedNote =
      (state.lockedTeacherCodes?.length ?? 0) > 0
        ? ` (${state.lockedTeacherCodes.length} guru terkunci tidak digeser)`
        : '';
    pushToast(
      'Permintaan Hari Guru Diterapkan',
      (result.changes.length > 0
        ? `${result.changes.length} sel jadwal disesuaikan. ${satisfiedCount} permintaan guru terpenuhi penuh.`
        : `${satisfiedCount} permintaan hari guru sudah terpenuhi di Jadwal Induk.`) + lockedNote,
      false
    );
  }, [
    state.grid,
    state.teachers,
    state.classes,
    state.targetClassWorkloads,
    state.teacherDayRequests,
    state.dailyTimeSlots,
    state.holidays,
    state.lockedTeacherCodes,
    bulkUpdateSlots,
    upsertTeacherDayRequest,
    pushToast,
  ]);

  const jumpToTeacherCard = useCallback((teacherCode: string) => {
    setCardMode('teacher');
    setSelectedTeacherCode(teacherCode);
    setActiveView('cards');
    setMobileMenuOpen(false);
  }, []);

  const jumpToClassCard = useCallback((classId: ClassId) => {
    setCardMode('class');
    setSelectedClassId(classId);
    setActiveView('cards');
    setMobileMenuOpen(false);
  }, []);

  const jumpToConflictCell = useCallback((day: DayName, period: number, classId: ClassId) => {
    setMatrixFocusCell({ day, period, classId });
    setActiveView('matrix');
    setMobileMenuOpen(false);
  }, []);

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Beranda';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <SchoolCrest
            className="h-9 w-9 shrink-0"
            logoUrl={state.schoolLogo}
            schoolName={state.schoolName}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              SiJadwal ZAHA
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {state.schoolName}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi Utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMatrixFocusCell(null);
                  setActiveView(item.id);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 dark:border-slate-800">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
              {user.name}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {user.role === 'teacher'
                ? `Guru Kode ${user.teacherCode}`
                : user.role === 'student'
                  ? `Kelas ${user.classId}`
                  : user.role === 'piket'
                    ? 'Guru Piket'
                    : 'Waka Kurikulum'}
            </p>
            <div className="mt-2.5 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setIdentityModalOpen(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <UserCog className="h-3.5 w-3.5" />
                Ganti Peran / Profil
              </button>
              <button
                type="button"
                onClick={() => setSchoolSettingsOpen(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Building2 className="h-3.5 w-3.5" />
                Sekolah & Logo
              </button>
            </div>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <SchoolCrest
                  className="h-8 w-8 shrink-0"
                  logoUrl={state.schoolLogo}
                  schoolName={state.schoolName}
                />
                <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {state.schoolName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMatrixFocusCell(null);
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium ${
                      isActive
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4 space-y-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIdentityModalOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <UserCog className="h-3.5 w-3.5" />
                {user.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSchoolSettingsOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Building2 className="h-3.5 w-3.5" />
                Atur Sekolah & Logo
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm lg:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
              aria-label="Buka Menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="hidden max-w-[260px] truncate font-semibold text-slate-800 sm:inline dark:text-slate-200">
                {state.schoolName}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900 dark:text-white">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden items-center gap-2 text-xs text-slate-500 md:flex dark:text-slate-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  wsStatus === 'connected'
                    ? 'bg-emerald-600'
                    : wsStatus === 'connecting'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {wsStatus === 'connected'
                  ? `Terhubung · ${presenceUsers.length || 1} aktif`
                  : wsStatus === 'connecting'
                    ? 'Menyambung...'
                    : 'Mode Luring'}
              </span>
              {pendingCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-amber-700 dark:text-amber-400">
                    {pendingCount} antrean
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSchoolSettingsOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Pengaturan Nama, Alamat & Logo Sekolah"
              title="Pengaturan Sekolah & Logo"
            >
              <Building2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Ubah Tema Gelap/Terang"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setActiveView('reminders')}
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              Kirim Pengingat
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-[1440px]">
            {activeView === 'dashboard' && (
              <LiveDashboardView
                state={state}
                user={user}
                wsStatus={wsStatus}
                presenceUsers={presenceUsers}
                conflicts={conflicts}
                session={session}
                activeDay={activeDay}
                activeMinutes={activeMinutes}
                upcomingReminders={upcomingReminders}
                isSimulated={simulatedDay !== null || simulatedMinutes !== null}
                onChangeSimDay={setSimulatedDay}
                onChangeSimMinutes={setSimulatedMinutes}
                onResetSimulation={resetSimulation}
                onNavigateView={(v) => setActiveView(v)}
                onJumpToTeacherCard={jumpToTeacherCard}
                onJumpToClassCard={jumpToClassCard}
                onJumpToConflictCell={jumpToConflictCell}
                onAutoResolveConflicts={() => void handleAutoResolveConflicts()}
                onTriggerTestReminder={triggerTestReminder}
              />
            )}

            {activeView === 'matrix' && (
              <MasterMatrixView
                state={state}
                cellConflictMap={cellConflictMap}
                conflictCount={conflicts.length}
                presenceUsers={presenceUsers}
                initialFocusCell={matrixFocusCell}
                onFocusCell={reportFocusedSlot}
                onUpdateSlot={(day, period, classId, slot) => {
                  void updateSlot(day, period, classId, slot);
                }}
                onBulkUpdateSlots={bulkUpdateSlots}
                onAutoResolveConflicts={() => void handleAutoResolveConflicts()}
                onToggleTeachersLock={(codes, locked, summary) => {
                  void toggleTeachersLock(codes, locked, summary);
                }}
                onAddClass={(c) => void addClass(c)}
                onDeleteClass={(cid) => void deleteClass(cid)}
                onAddSubject={(s) => void addSubject(s)}
                onDeleteSubject={(code) => void deleteSubject(code)}
              />
            )}

            {activeView === 'cards' && (
              <ScheduleCardsView
                state={state}
                initialMode={cardMode}
                initialTeacherCode={selectedTeacherCode}
                initialClassId={selectedClassId}
                onUpdateSlot={(day, period, classId, slot) => {
                  void updateSlot(day, period, classId, slot);
                }}
                onToggleTeachersLock={(codes, locked, summary) => {
                  void toggleTeachersLock(codes, locked, summary);
                }}
              />
            )}

            {activeView === 'attendance' && (
              <TeacherAttendanceView
                state={state}
                initialTeacherCode={selectedTeacherCode}
                onUpdateAttendance={updateTeacherAttendance}
                onJumpToTeacherCard={jumpToTeacherCard}
              />
            )}

            {activeView === 'workload' && (
              <WorkloadMatrixView
                state={state}
                onSelectTeacherCard={jumpToTeacherCard}
                onUpdatePiket={(day, petugas) => {
                  void updatePiket(day, petugas);
                }}
                onUpdateTeacher={(t) => {
                  void updateTeacher(t);
                }}
                onDeleteTeacher={(code) => {
                  void deleteTeacher(code);
                }}
                onToggleTeachersLock={(codes, locked, summary) => {
                  void toggleTeachersLock(codes, locked, summary);
                }}
                onImportTeachers={importTeachers}
                onUpdateWorkloadTarget={(code, classId, hrs) => {
                  void updateWorkloadTarget(code, classId, hrs);
                }}
                onImportWorkloads={importWorkloads}
                onUpdateClassLearningTarget={(classId, hrs) => {
                  void updateClassLearningTarget(classId, hrs);
                }}
                onAutoRepairWorkload={() => void handleAutoRepairWorkload()}
                onAddClass={(c) => void addClass(c)}
                onDeleteClass={(cid) => void deleteClass(cid)}
                onAddSubject={(s) => void addSubject(s)}
                onDeleteSubject={(code) => void deleteSubject(code)}
              />
            )}

            {activeView === 'requests' && (
              <TeacherDayRequestsView
                state={state}
                user={user}
                onUpsertRequest={upsertTeacherDayRequest}
                onDeleteRequest={deleteTeacherDayRequest}
                onApplyRequestsToSchedule={handleApplyTeacherDayRequests}
                onJumpToTeacherCard={jumpToTeacherCard}
              />
            )}

            {activeView === 'timeSlots' && (
              <TimeSlotsSettingsView
                state={state}
                onSaveDailyTimeSlots={updateDailyTimeSlots}
                onUpdateHolidays={updateHolidays}
              />
            )}

            {activeView === 'reminders' && (
              <RemindersOfflineView
                state={state}
                userName={user.name}
                isOnline={isOnline}
                wsStatus={wsStatus}
                pendingCount={pendingCount}
                settings={settings}
                permission={permission}
                onUpdateSettings={updateSettings}
                onEnablePermission={enableBrowserPermission}
                onTriggerTestReminder={triggerTestReminder}
                onSendBroadcast={sendBroadcastAlert}
                onRestoreState={restoreFromBackupState}
                onFlushQueue={flushOfflineQueue}
                onOpenSchoolSettings={() => setSchoolSettingsOpen(true)}
              />
            )}
          </div>
        </main>
      </div>

      {!isOnline && (
        <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Mode Luring — Menggunakan data jadwal tersimpan lokal</span>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="no-print fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border p-4 shadow-lg ${
                t.urgent
                  ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100'
                  : 'border-emerald-200 bg-white text-slate-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <p className="text-xs font-bold">{t.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                  aria-label="Tutup Notifikasi"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t.body}
              </p>
              <p className="mt-1 font-mono text-[10px] tabular-nums text-slate-400">
                {t.timestamp} WIB
              </p>
            </div>
          ))}
        </div>
      )}

      <IdentityModal
        isOpen={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        user={user}
        teachers={state.teachers}
        classes={state.classes}
        onSave={updateUserIdentity}
      />

      <SchoolSettingsModal
        isOpen={schoolSettingsOpen}
        onClose={() => setSchoolSettingsOpen(false)}
        state={state}
        onSave={updateSchoolProfile}
      />
    </div>
  );
}
