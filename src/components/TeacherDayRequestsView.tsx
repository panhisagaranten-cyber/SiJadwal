import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  CreditCard,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { DAY_LABELS, DAYS } from '../shared/seedData';
import { auditTeacherDayRequests, getValidPeriodsForDay } from '../shared/scheduleUtils';
import type {
  DayName,
  ScheduleState,
  TeacherDayRequest,
  UserIdentity,
} from '../shared/types';

interface TeacherDayRequestsViewProps {
  state: ScheduleState;
  user: UserIdentity;
  onUpsertRequest: (input: {
    id?: string;
    teacherCode: string;
    preferredDays: DayName[];
    avoidDays: DayName[];
    note?: string;
    status?: TeacherDayRequest['status'];
  }) => Promise<void>;
  onDeleteRequest: (requestId: string) => Promise<void>;
  onApplyRequestsToSchedule: () => Promise<void>;
  onJumpToTeacherCard: (teacherCode: string) => void;
}

export const TeacherDayRequestsView: React.FC<TeacherDayRequestsViewProps> = ({
  state,
  user,
  onUpsertRequest,
  onDeleteRequest,
  onApplyRequestsToSchedule,
  onJumpToTeacherCard,
}) => {
  const defaultTeacherCode = useMemo(() => {
    if (user.role === 'teacher' && user.teacherCode) {
      return user.teacherCode;
    }
    return state.teachers.find((t) => t.code !== '00')?.code ?? state.teachers[0]?.code ?? '01';
  }, [user.role, user.teacherCode, state.teachers]);

  const [teacherCode, setTeacherCode] = useState<string>(defaultTeacherCode);
  const [preferredDays, setPreferredDays] = useState<DayName[]>(['SENIN', 'SELASA', 'RABU']);
  const [avoidDays, setAvoidDays] = useState<DayName[]>([]);
  const [note, setNote] = useState<string>('');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'needs_action' | 'satisfied'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const holidaySet = useMemo(() => new Set(state.holidays ?? []), [state.holidays]);
  const lockedTeacherSet = useMemo(
    () => new Set(state.lockedTeacherCodes ?? []),
    [state.lockedTeacherCodes]
  );

  const audits = useMemo(
    () =>
      auditTeacherDayRequests(
        state.grid,
        state.teachers,
        state.classes,
        state.teacherDayRequests,
        state.dailyTimeSlots,
        state.holidays
      ),
    [
      state.grid,
      state.teachers,
      state.classes,
      state.teacherDayRequests,
      state.dailyTimeSlots,
      state.holidays,
    ]
  );

  const selectedTeacherTargetHours = useMemo(() => {
    return state.targetWorkloads[teacherCode] ?? 0;
  }, [state.targetWorkloads, teacherCode]);

  const allowedDaysCapacity = useMemo(() => {
    const allowed = DAYS.filter((d) => {
      if (holidaySet.has(d)) return false;
      if (avoidDays.includes(d)) return false;
      if (preferredDays.length > 0) return preferredDays.includes(d);
      return true;
    });
    return allowed.reduce(
      (sum, d) => sum + getValidPeriodsForDay(d, state.dailyTimeSlots).length,
      0
    );
  }, [preferredDays, avoidDays, state.dailyTimeSlots, holidaySet]);

  const needsAdjustmentCount = useMemo(
    () =>
      audits.filter(
        (a) => a.request.status !== 'rejected' && a.violatingSlots.length > 0
      ).length,
    [audits]
  );

  const activeRequestCount = useMemo(
    () => audits.filter((a) => a.request.status !== 'rejected').length,
    [audits]
  );

  const filteredAudits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audits.filter((a) => {
      if (filterMode === 'needs_action') {
        if (a.request.status === 'rejected' || a.violatingSlots.length === 0) return false;
      } else if (filterMode === 'satisfied') {
        if (!a.isSatisfied) return false;
      }
      if (!q) return true;
      return (
        a.request.teacherCode.toLowerCase().includes(q) ||
        (a.teacher?.name.toLowerCase().includes(q) ?? false) ||
        (a.teacher?.subjectName.toLowerCase().includes(q) ?? false) ||
        (a.request.note?.toLowerCase().includes(q) ?? false) ||
        a.request.preferredDays.some((d) => DAY_LABELS[d].toLowerCase().includes(q))
      );
    });
  }, [audits, filterMode, searchQuery]);

  const loadTeacherIntoForm = (code: string) => {
    setTeacherCode(code);
    const existing = state.teacherDayRequests.find((r) => r.teacherCode === code);
    if (existing) {
      setEditingId(existing.id);
      setPreferredDays(existing.preferredDays);
      setAvoidDays(existing.avoidDays);
      setNote(existing.note ?? '');
    } else {
      setEditingId(undefined);
      setPreferredDays([]);
      setAvoidDays([]);
      setNote('');
    }
  };

  const togglePreferredDay = (day: DayName) => {
    setPreferredDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
    setAvoidDays((prev) => prev.filter((d) => d !== day));
  };

  const toggleAvoidDay = (day: DayName) => {
    setAvoidDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
    setPreferredDays((prev) => prev.filter((d) => d !== day));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preferredDays.length === 0 && avoidDays.length === 0) return;
    setSubmitting(true);
    try {
      await onUpsertRequest({
        id: editingId,
        teacherCode,
        preferredDays: DAYS.filter((d) => preferredDays.includes(d)),
        avoidDays: DAYS.filter((d) => avoidDays.includes(d)),
        note,
        status: 'pending',
      });
      setEditingId(undefined);
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyAll = async () => {
    setApplying(true);
    try {
      await onApplyRequestsToSchedule();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Permintaan Jadwal Guru Sesuai Hari
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Total Permintaan Aktif:{' '}
              <span className="font-mono font-semibold tabular-nums">{activeRequestCount}</span>{' '}
              guru · Perlu Penyesuaian Jadwal:{' '}
              <span className="font-mono font-semibold tabular-nums">{needsAdjustmentCount}</span>{' '}
              guru
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={applying || activeRequestCount === 0}
              onClick={() => void handleApplyAll()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {applying
                ? 'Menyusun Jadwal...'
                : 'Terapkan Permintaan ke Jadwal Induk'}
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Request Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {editingId ? 'Ubah Permintaan Hari Mengajar' : 'Ajukan Permintaan Hari Mengajar'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pilih hari mengajar yang diinginkan atau hari berhalangan.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(undefined);
                  setPreferredDays(['SENIN', 'SELASA', 'RABU']);
                  setAvoidDays([]);
                  setNote('');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Form
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Guru
              </label>
              <select
                value={teacherCode}
                onChange={(e) => loadTeacherIntoForm(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {state.teachers.map((t) => (
                  <option key={t.code} value={t.code}>
                    [{t.code}] {t.name} ({t.subjectName})
                    {lockedTeacherSet.has(t.code) ? ' (Terkunci)' : ''}
                  </option>
                ))}
              </select>
              {lockedTeacherSet.has(teacherCode) && (
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <Lock className="h-3 w-3 shrink-0" />
                  Jadwal guru ini sedang terkunci. Penyesuaian otomatis tidak akan menggeser jadwalnya hingga kunci dibuka.
                </p>
              )}
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Target beban mingguan:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                  {selectedTeacherTargetHours} jam
                </span>{' '}
                · Kapasitas hari terpilih:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                  {allowedDaysCapacity} slot/minggu
                </span>
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Hari Mengajar yang Diinginkan
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kosongkan jika bebas di semua hari (kecuali hari berhalangan).
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DAYS.map((day) => {
                  const active = preferredDays.includes(day);
                  const isHoliday = holidaySet.has(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={isHoliday}
                      onClick={() => togglePreferredDay(day)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isHoliday
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-600'
                          : active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {DAY_LABELS[day]}
                      {isHoliday ? ' (Libur)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Hari Berhalangan / Dihindari (Opsional)
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DAYS.map((day) => {
                  const active = avoidDays.includes(day);
                  const isHoliday = holidaySet.has(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={isHoliday}
                      onClick={() => toggleAvoidDay(day)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isHoliday
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-600'
                          : active
                            ? 'border-rose-700 bg-rose-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {DAY_LABELS[day]}
                      {isHoliday ? ' (Libur)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedTeacherTargetHours > allowedDaysCapacity && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Target beban guru ({selectedTeacherTargetHours} jam) melebihi kapasitas jam pada
                  hari yang dipilih ({allowedDaysCapacity} jam). Tambahkan hari pilihan agar semua
                  jam dapat tertampung.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Alasan / Catatan Tambahan
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Misal: Mengikuti MGMP setiap hari Kamis atau pembagian tugas sekolah lain..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (preferredDays.length === 0 && avoidDays.length === 0)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {editingId ? 'Simpan Perubahan Permintaan' : 'Simpan Permintaan Hari Mengajar'}
            </button>
          </form>
        </section>

        {/* Right: Request List + Schedule Audit */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'all'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Semua ({audits.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('needs_action')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'needs_action'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Perlu Penyesuaian ({needsAdjustmentCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('satisfied')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'satisfied'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Sesuai Jadwal
              </button>
            </div>

            <div className="relative w-full sm:max-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari guru / hari..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          {filteredAudits.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CalendarCheck2 className="h-9 w-9 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                {audits.length === 0
                  ? 'Belum Ada Permintaan Hari Guru'
                  : 'Tidak Ada Data yang Cocok dengan Filter'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                {audits.length === 0
                  ? 'Gunakan formulir di samping untuk memilih hari mengajar yang diinginkan oleh guru, lalu terapkan otomatis ke Jadwal Induk.'
                  : 'Ubah kata kunci pencarian atau pilih tab filter lain untuk melihat daftar permintaan.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAudits.map((item) => {
                const { request, teacher, hoursByDay, totalScheduledHours, violatingSlots, isSatisfied } =
                  item;

                return (
                  <div key={request.id} className="py-4 first:pt-3 last:pb-1">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            [{request.teacherCode}]
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {teacher?.name ?? `Guru ${request.teacherCode}`}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {teacher?.subjectName ?? '-'}
                          </span>
                          {lockedTeacherSet.has(request.teacherCode) && (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              <Lock className="h-2.5 w-2.5" />
                              Jadwal Terkunci
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          {request.preferredDays.length > 0 && (
                            <span>
                              Diinginkan:{' '}
                              <strong className="text-slate-900 dark:text-white">
                                {request.preferredDays.map((d) => DAY_LABELS[d]).join(', ')}
                              </strong>
                            </span>
                          )}
                          {request.preferredDays.length > 0 && request.avoidDays.length > 0 && (
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                          )}
                          {request.avoidDays.length > 0 && (
                            <span className="text-rose-700 dark:text-rose-400">
                              Berhalangan:{' '}
                              <strong>
                                {request.avoidDays.map((d) => DAY_LABELS[d]).join(', ')}
                              </strong>
                            </span>
                          )}
                        </div>

                        {request.note && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Catatan: {request.note}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-xs">
                        {request.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                            <XCircle className="h-3.5 w-3.5" />
                            Dinonaktifkan
                          </span>
                        ) : isSatisfied ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sesuai ({totalScheduledHours} jam)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {violatingSlots.length} jam di luar hari pilihan
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Daily Schedule Distribution Strip (7 Hari) */}
                    <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
                      {DAYS.map((day) => {
                        const hrs = hoursByDay[day] ?? 0;
                        const isHoliday = holidaySet.has(day);
                        const isPreferred = request.preferredDays.includes(day);
                        const isAvoided = request.avoidDays.includes(day);
                        const isViolation =
                          request.status !== 'rejected' &&
                          hrs > 0 &&
                          (isAvoided || (request.preferredDays.length > 0 && !isPreferred));

                        return (
                          <div
                            key={day}
                            className={`rounded-md border px-1 py-1 text-[11px] ${
                              isHoliday
                                ? 'border-amber-200 bg-amber-50/60 text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-400'
                                : isViolation
                                  ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                                  : hrs > 0 && (isPreferred || !isAvoided)
                                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50/60 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400'
                            }`}
                          >
                            <div className="font-medium">{DAY_LABELS[day].slice(0, 3)}</div>
                            <div className="font-mono font-bold tabular-nums">
                              {isHoliday ? 'Libur' : `${hrs}j`}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {violatingSlots.length > 0 && request.status !== 'rejected' && (
                      <p className="mt-2 text-[11px] text-rose-700 dark:text-rose-400">
                        Jadwal di luar permintaan:{' '}
                        {violatingSlots
                          .slice(0, 5)
                          .map((v) => `${DAY_LABELS[v.day]} J${v.period} (${v.classId})`)
                          .join(', ')}
                        {violatingSlots.length > 5
                          ? `, +${violatingSlots.length - 5} jam lainnya`
                          : ''}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400">
                        Diajukan oleh {request.requestedBy} ·{' '}
                        {new Date(request.updatedAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onJumpToTeacherCard(request.teacherCode)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <CreditCard className="h-3 w-3" />
                          Kartu Guru
                        </button>
                        <button
                          type="button"
                          onClick={() => loadTeacherIntoForm(request.teacherCode)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" />
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onUpsertRequest({
                              id: request.id,
                              teacherCode: request.teacherCode,
                              preferredDays: request.preferredDays,
                              avoidDays: request.avoidDays,
                              note: request.note,
                              status: request.status === 'rejected' ? 'pending' : 'rejected',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {request.status === 'rejected' ? 'Aktifkan' : 'Nonaktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteRequest(request.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
