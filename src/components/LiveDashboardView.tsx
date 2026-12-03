import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { DAY_LABELS, DAYS, getPiketDisplayText } from '../shared/seedData';
import {
  getDaySlots,
  getSlotDisplayName,
  type ConflictDetail,
  type SessionStatus,
} from '../shared/scheduleUtils';
import type { ClassId, DayName, PresenceUser, ScheduleState, UserIdentity } from '../shared/types';
import type { UpcomingReminderItem } from '../hooks/useAutoReminders';
import type { ConnectionStatus } from '../hooks/useScheduleSync';
import { SchoolCrest } from './SchoolCrest';

interface LiveDashboardViewProps {
  state: ScheduleState;
  user: UserIdentity;
  wsStatus: ConnectionStatus;
  presenceUsers: PresenceUser[];
  conflicts: ConflictDetail[];
  session: SessionStatus;
  activeDay: DayName | null;
  activeMinutes: number;
  upcomingReminders: UpcomingReminderItem[];
  isSimulated: boolean;
  onChangeSimDay: (day: DayName | null) => void;
  onChangeSimMinutes: (min: number | null) => void;
  onResetSimulation: () => void;
  onNavigateView: (view: 'matrix' | 'cards' | 'workload' | 'timeSlots' | 'reminders') => void;
  onJumpToTeacherCard: (teacherCode: string) => void;
  onJumpToClassCard: (classId: ClassId) => void;
  onJumpToConflictCell: (day: DayName, period: number, classId: ClassId) => void;
  onAutoResolveConflicts: () => void;
  onTriggerTestReminder: () => void;
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
    .toString()
    .padStart(2, '0');
  const m = (min % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

export const LiveDashboardView: React.FC<LiveDashboardViewProps> = ({
  state,
  user,
  wsStatus,
  presenceUsers,
  conflicts,
  session,
  activeDay,
  activeMinutes,
  upcomingReminders,
  isSimulated,
  onChangeSimDay,
  onChangeSimMinutes,
  onResetSimulation,
  onNavigateView,
  onJumpToTeacherCard,
  onJumpToClassCard,
  onJumpToConflictCell,
  onAutoResolveConflicts,
  onTriggerTestReminder,
}) => {
  const teacherMap = useMemo(
    () => new Map(state.teachers.map((t) => [t.code, t])),
    [state.teachers]
  );

  const todayPiket = useMemo(
    () => state.piket.find((p) => p.day === activeDay) ?? null,
    [state.piket, activeDay]
  );

  const isHolidayToday = Boolean(activeDay && (state.holidays ?? []).includes(activeDay));

  const currentPeriodRow = useMemo(() => {
    if (!activeDay || !session.currentSlot || session.currentSlot.period <= 0) return null;
    return state.grid[activeDay]?.[session.currentSlot.period] ?? null;
  }, [activeDay, session.currentSlot, state.grid]);

  const simulationTimeOptions = useMemo(() => {
    const targetDay = activeDay ?? 'SENIN';
    const slots = [...getDaySlots(targetDay, state.dailyTimeSlots)].sort(
      (a, b) => a.startMinutes - b.startMinutes
    );
    const opts: Array<{ value: number; label: string }> = [];
    if (slots.length > 0) {
      const preMin = Math.max(0, slots[0].startMinutes - 5);
      opts.push({ value: preMin, label: `${formatMinutes(preMin)} (Pra-Masuk)` });
    }
    for (const s of slots) {
      const val = Math.min(s.endMinutes - 1, s.startMinutes + 5);
      opts.push({
        value: val,
        label: `${formatMinutes(val)} (${getSlotDisplayName(s, targetDay)})`,
      });
    }
    return opts;
  }, [activeDay, state.dailyTimeSlots]);

  const renderClassCards = (list: typeof state.classes) => {
    if (!currentPeriodRow) return null;
    return (
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {list.map((cls) => {
          const slot = currentPeriodRow[cls.id];
          const teacher = slot ? teacherMap.get(slot.teacherCode) : undefined;
          const isMine =
            (user.role === 'teacher' && slot?.teacherCode === user.teacherCode) ||
            (user.role === 'student' && user.classId === cls.id);
          return (
            <button
              key={cls.id}
              type="button"
              onClick={() => onJumpToClassCard(cls.id)}
              className={`rounded-lg border p-2.5 text-left transition-colors ${
                isMine
                  ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/30'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">{cls.roman}</span>
                <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {slot?.subjectCode ?? '—'}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-slate-600 dark:text-slate-300">
                {teacher ? teacher.shortName : 'Kosong'}
              </p>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Primary Session Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <SchoolCrest
              className="hidden h-14 w-14 shrink-0 sm:block"
              logoUrl={state.schoolLogo}
              schoolName={state.schoolName}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {state.schoolName}
                </span>
                <span aria-hidden="true">·</span>
                <span>{state.semester}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">TA {state.academicYear}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                {state.schoolAddress}
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {session.statusText}
              </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {activeDay
                ? `${DAY_LABELS[activeDay]}${isHolidayToday ? ' (Libur Sekolah)' : ''}`
                : 'Libur Sekolah'}{' '}
              · Pukul{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatMinutes(activeMinutes)} WIB
              </span>
              {session.currentSlot && (
                <>
                  {' '}
                  · Rentang{' '}
                  <span className="font-mono tabular-nums">{session.currentSlot.time}</span>
                </>
              )}
              {session.nextSlot && session.minutesUntilNext !== null && (
                <>
                  {' '}
                  · Berikutnya:{' '}
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {getSlotDisplayName(session.nextSlot, activeDay ?? 'SENIN')} (
                    {session.minutesUntilNext} mnt lagi)
                  </span>
                </>
              )}
            </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <Clock className="ml-1 h-4 w-4 text-slate-400" />
            <select
              value={activeDay ?? 'SENIN'}
              onChange={(e) => onChangeSimDay(e.target.value as DayName)}
              aria-label="Pilih Hari Simulasi"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {DAY_LABELS[d]}
                  {(state.holidays ?? []).includes(d) ? ' (Libur)' : ''}
                </option>
              ))}
            </select>
            <select
              value={activeMinutes}
              onChange={(e) => onChangeSimMinutes(Number(e.target.value))}
              aria-label="Pilih Jam Simulasi"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {!simulationTimeOptions.some((o) => o.value === activeMinutes) && (
                <option value={activeMinutes}>{formatMinutes(activeMinutes)} (Saat Ini)</option>
              )}
              {simulationTimeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {isSimulated ? (
              <button
                type="button"
                onClick={onResetSimulation}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Waktu Nyata
              </button>
            ) : (
              <button
                type="button"
                onClick={onTriggerTestReminder}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Bell className="h-3.5 w-3.5" />
                Uji Pengingat
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Status Koneksi</p>
            <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              {wsStatus === 'connected' ? (
                <>
                  <Wifi className="h-4 w-4 text-emerald-600" />
                  <span>Sinkron Langsung</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-amber-600" />
                  <span>Mode Luring</span>
                </>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Pengguna Terhubung</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
              {presenceUsers.length || 1} Perangkat Aktif
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Bentrok Terdeteksi</p>
            <p
              className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                conflicts.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {conflicts.length} Slot Bentrok
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Guru Piket ({activeDay ? DAY_LABELS[activeDay] : '—'})
            </p>
            <p className="mt-1 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
              {activeDay && !isHolidayToday
                ? getPiketDisplayText(todayPiket) || 'Belum diatur'
                : 'Libur Sekolah'}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Pengingat Terjadwal Berikutnya · {user.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Notifikasi otomatis aktif sebelum pergantian jam pelajaran.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('reminders')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 whitespace-nowrap shrink-0"
              >
                Atur Pengingat
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {upcomingReminders.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada sesi pelajaran tersisa pada waktu simulasi/hari ini. Gunakan pengubah waktu di atas untuk melihat sesi lainnya.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingReminders.slice(0, 5).map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-4 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {item.detail}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {item.time}
                      </p>
                      <p className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                        {item.minutesAway <= 0
                          ? 'Sedang berjalan'
                          : `${item.minutesAway} menit lagi`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pantauan KBM Terpadu */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Pantauan KBM {state.classes.length} Kelas{' '}
                  {session.currentSlot && session.currentSlot.period > 0
                    ? `(Jam Ke-${session.currentSlot.period})`
                    : ''}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pemantauan langsung seluruh kelas aktif. Klik kelas untuk melihat Kartu Jadwal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('matrix')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 whitespace-nowrap shrink-0"
              >
                Buka Matriks Induk
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {!currentPeriodRow ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isHolidayToday
                  ? `Hari ${activeDay ? DAY_LABELS[activeDay] : ''} ditetapkan sebagai Hari Libur Sekolah.`
                  : `Saat ini bukan jam pelajaran tatap muka (${session.statusText}). Pilih jam KBM pada panel simulasi waktu di atas untuk memantau seluruh kelas.`}
              </div>
            ) : (
              <div className="mt-4">{renderClassCards(state.classes)}</div>
            )}
          </section>
        </div>

        {/* Right: Conflicts with Auto-Resolve + Collaborators + Live Sync Log */}
        <div className="space-y-6 xl:col-span-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {conflicts.length > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-red-600" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                )}
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Audit Bentrok Jadwal
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
                {conflicts.length} temuan
              </span>
            </div>

            {conflicts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                Seluruh jadwal guru bebas bentrok antar kelas.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <button
                  type="button"
                  onClick={onAutoResolveConflicts}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Perbaiki {conflicts.length} Bentrok Otomatis
                </button>

                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {conflicts.map((c) => (
                    <button
                      key={`${c.day}-${c.period}-${c.teacherCode}`}
                      type="button"
                      onClick={() => onJumpToConflictCell(c.day, c.period, c.classIds[0])}
                      className="w-full rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-left text-xs transition-colors hover:bg-red-50 dark:border-red-900/50 dark:bg-red-950/30"
                    >
                      <div className="flex items-center justify-between font-semibold text-red-800 dark:text-red-300">
                        <span>
                          [{c.teacherCode}] {c.teacherName}
                        </span>
                      </div>
                      <p className="mt-0.5 text-red-700 dark:text-red-400">
                        {DAY_LABELS[c.day]} Jam Ke-{c.period} · Kelas {c.classIds.join(' & ')}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Kolaborator Terhubung
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {presenceUsers.length || 1} aktif
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {(presenceUsers.length > 0
                ? presenceUsers
                : [
                    {
                      ...user,
                      activeView: 'dashboard',
                      connectedAt: new Date().toISOString(),
                    },
                  ]
              ).map((u) => (
                <div
                  key={u.clientId}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-white">{u.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Peran: {u.role} · Halaman: {u.activeView}
                    </p>
                  </div>
                  {u.teacherCode && (
                    <button
                      type="button"
                      onClick={() => onJumpToTeacherCard(u.teacherCode!)}
                      className="font-mono text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Kode {u.teacherCode}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Sinkronisasi
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                v{state.version}
              </span>
            </div>
            <div className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
              {state.activityLog.slice(0, 12).map((act) => (
                <div
                  key={act.id}
                  className="border-b border-slate-100 pb-2 text-xs last:border-b-0 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {act.action}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {new Date(act.timestamp).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">{act.detail}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Oleh {act.userName}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
