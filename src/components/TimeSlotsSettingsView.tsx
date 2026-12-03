import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarOff,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Flag,
  MoonStar,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  createDefaultDailyTimeSlotsForDay,
  DAY_LABELS,
  DAYS,
  formatMinutesToHHMM,
  inferSlotType,
  normalizeDayTimeSlots,
} from '../shared/seedData';
import { getDaySlots } from '../shared/scheduleUtils';
import type {
  DailyScheduleConfig,
  DayName,
  PeriodSlot,
  PeriodSlotType,
  ScheduleState,
} from '../shared/types';

interface TimeSlotsSettingsViewProps {
  state: ScheduleState;
  onSaveDailyTimeSlots: (slotsByDay: Partial<DailyScheduleConfig>, summary?: string) => Promise<void>;
  onUpdateHolidays: (holidays: DayName[], summary?: string) => Promise<void>;
}

const SLOT_TYPE_LABELS: Record<PeriodSlotType, string> = {
  pbm: 'Jam PBM',
  break: 'Istirahat',
  prayer: 'Waktu Sholat',
  ceremony: 'Upacara / Literasi',
};

function parseTimeInputToMinutes(val: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function cloneDailyConfig(state: ScheduleState): DailyScheduleConfig {
  const result = {} as DailyScheduleConfig;
  for (const day of DAYS) {
    result[day] = getDaySlots(day, state.dailyTimeSlots).map((s) => ({ ...s }));
  }
  return result;
}

function reindexPbmSlots(day: DayName, rawSlots: PeriodSlot[]): PeriodSlot[] {
  let pbmNum = 0;
  const adjusted = rawSlots.map((slot) => {
    const slotType = inferSlotType(slot);
    if (slotType === 'pbm') {
      pbmNum += 1;
      const oldLabel = (slot.label ?? '').trim();
      const wasDefaultNumeric = oldLabel === '' || /^\d+$/.test(oldLabel);
      const oldTitle = (slot.title ?? '').trim();
      const wasDefaultTitle = oldTitle === '' || /^Jam Pelajaran Ke-\d+$/i.test(oldTitle);
      return {
        ...slot,
        slotType,
        period: pbmNum,
        label: wasDefaultNumeric ? String(pbmNum) : oldLabel,
        title: wasDefaultTitle ? `Jam Pelajaran Ke-${pbmNum}` : oldTitle,
        isBreak: false,
      };
    }
    return {
      ...slot,
      slotType,
    };
  });
  return normalizeDayTimeSlots(day, adjusted);
}

function cascadeSlotTimes(slots: PeriodSlot[], startIdx: number): PeriodSlot[] {
  if (slots.length === 0) return slots;
  const next = slots.map((s) => ({ ...s }));
  for (let i = Math.max(1, startIdx + 1); i < next.length; i++) {
    const prevEnd = next[i - 1].endMinutes;
    const duration = Math.max(5, next[i].endMinutes - next[i].startMinutes);
    const newStart = Math.min(23 * 60 + 45, prevEnd);
    const newEnd = Math.min(23 * 60 + 59, newStart + duration);
    next[i] = {
      ...next[i],
      startMinutes: newStart,
      endMinutes: Math.max(newStart + 1, newEnd),
      time: `${formatMinutesToHHMM(newStart)} - ${formatMinutesToHHMM(Math.max(newStart + 1, newEnd))}`,
    };
  }
  return next;
}

export const TimeSlotsSettingsView: React.FC<TimeSlotsSettingsViewProps> = ({
  state,
  onSaveDailyTimeSlots,
  onUpdateHolidays,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayName>('SENIN');
  const [draftConfig, setDraftConfig] = useState<DailyScheduleConfig>(() => cloneDailyConfig(state));
  const [autoCascade, setAutoCascade] = useState(true);
  const [dirtyDays, setDirtyDays] = useState<Set<DayName>>(new Set());
  const [saving, setSaving] = useState(false);
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [copyPanelOpen, setCopyPanelOpen] = useState(false);
  const [copyTargets, setCopyTargets] = useState<DayName[]>(['SELASA', 'RABU', 'KAMIS']);
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | null>(null);

  const holidaySet = useMemo(() => new Set(state.holidays ?? []), [state.holidays]);
  const isSelectedHoliday = holidaySet.has(selectedDay);

  const handleToggleHoliday = async (day: DayName) => {
    setHolidaySaving(true);
    try {
      const nextSet = new Set(state.holidays ?? []);
      const becomingHoliday = !nextSet.has(day);
      if (becomingHoliday) {
        nextSet.add(day);
      } else {
        nextSet.delete(day);
      }
      const nextHolidays = DAYS.filter((d) => nextSet.has(d));
      await onUpdateHolidays(
        nextHolidays,
        becomingHoliday
          ? `Menetapkan hari ${DAY_LABELS[day]} sebagai hari libur sekolah`
          : `Mengaktifkan kembali hari ${DAY_LABELS[day]} untuk KBM`
      );
      setSaveNotice(
        becomingHoliday
          ? `Hari ${DAY_LABELS[day]} ditetapkan sebagai Hari Libur Sekolah.`
          : `Hari ${DAY_LABELS[day]} diaktifkan kembali sebagai Hari KBM.`
      );
    } finally {
      setHolidaySaving(false);
    }
  };

  // Keep clean (non-dirty) days synchronized with external real-time updates
  useEffect(() => {
    setDraftConfig((prev) => {
      const updated = { ...prev };
      for (const day of DAYS) {
        if (!dirtyDays.has(day)) {
          updated[day] = getDaySlots(day, state.dailyTimeSlots).map((s) => ({ ...s }));
        }
      }
      return updated;
    });
  }, [state.dailyTimeSlots, dirtyDays]);

  useEffect(() => {
    setPendingDeleteIndex(null);
  }, [selectedDay]);

  const activeSlots = draftConfig[selectedDay] ?? [];

  const updateDaySlots = (day: DayName, nextSlots: PeriodSlot[]) => {
    const normalized = reindexPbmSlots(day, nextSlots);
    setDraftConfig((prev) => ({
      ...prev,
      [day]: normalized,
    }));
    setDirtyDays((prev) => {
      const next = new Set(prev);
      next.add(day);
      return next;
    });
    setSaveNotice(null);
    setPendingDeleteIndex(null);
  };

  const dayStats = useMemo(() => {
    const stats = {} as Record<
      DayName,
      {
        pbmCount: number;
        breakCount: number;
        prayerCount: number;
        ceremonyCount: number;
        startTime: string;
        endTime: string;
        occupiedClasses: number;
      }
    >;
    for (const day of DAYS) {
      const slots = draftConfig[day] ?? [];
      let pbmCount = 0;
      let breakCount = 0;
      let prayerCount = 0;
      let ceremonyCount = 0;
      for (const s of slots) {
        const t = inferSlotType(s);
        if (t === 'pbm') pbmCount += 1;
        else if (t === 'break') breakCount += 1;
        else if (t === 'prayer') prayerCount += 1;
        else ceremonyCount += 1;
      }
      const sortedByTime = [...slots].sort((a, b) => a.startMinutes - b.startMinutes);
      const startTime =
        sortedByTime.length > 0 ? formatMinutesToHHMM(sortedByTime[0].startMinutes) : '--:--';
      const endTime =
        sortedByTime.length > 0
          ? formatMinutesToHHMM(sortedByTime[sortedByTime.length - 1].endMinutes)
          : '--:--';

      let occupiedClasses = 0;
      for (const s of slots) {
        if (inferSlotType(s) === 'pbm') {
          const row = state.grid[day]?.[s.period];
          if (row) {
            occupiedClasses += Object.values(row).filter(Boolean).length;
          }
        }
      }

      stats[day] = {
        pbmCount,
        breakCount,
        prayerCount,
        ceremonyCount,
        startTime,
        endTime,
        occupiedClasses,
      };
    }
    return stats;
  }, [draftConfig, state.grid]);

  // Warn if draftConfig reduces PBM periods below already-filled grid periods on selectedDay
  const orphanedGridPeriods = useMemo(() => {
    const validPbm = new Set(
      activeSlots.filter((s) => inferSlotType(s) === 'pbm').map((s) => s.period)
    );
    const dayGrid = state.grid[selectedDay] ?? {};
    const orphaned: number[] = [];
    for (const pStr of Object.keys(dayGrid)) {
      const p = Number(pStr);
      if (Number.isInteger(p) && p > 0 && !validPbm.has(p)) {
        const hasFilled = Object.values(dayGrid[p] ?? {}).some(Boolean);
        if (hasFilled) orphaned.push(p);
      }
    }
    return orphaned.sort((a, b) => a - b);
  }, [activeSlots, state.grid, selectedDay]);

  const handleFieldChange = (
    idx: number,
    patch: Partial<Pick<PeriodSlot, 'slotType' | 'label' | 'title' | 'startMinutes' | 'endMinutes'>>
  ) => {
    const next = activeSlots.map((s) => ({ ...s }));
    const target = { ...next[idx], ...patch };

    if (patch.slotType && patch.slotType !== inferSlotType(next[idx])) {
      const t = patch.slotType;
      if (t === 'prayer') {
        target.label = 'SHL';
        target.title = target.startMinutes < 600 ? 'Sholat Dhuha' : 'Sholat Dzuhur';
        target.endMinutes = Math.min(1439, target.startMinutes + 20);
      } else if (t === 'break') {
        target.label = 'IST';
        target.title = 'Istirahat';
        target.endMinutes = Math.min(1439, target.startMinutes + 20);
      } else if (t === 'ceremony') {
        target.label = '0';
        target.title = selectedDay === 'SENIN' ? 'Upacara Bendera' : 'Literasi / Pembiasaan';
        target.endMinutes = Math.min(1439, target.startMinutes + 30);
      } else {
        target.label = '';
        target.title = '';
        target.endMinutes = Math.min(1439, target.startMinutes + 40);
      }
    }

    if (target.endMinutes <= target.startMinutes) {
      target.endMinutes = Math.min(1439, target.startMinutes + 15);
    }

    target.time = `${formatMinutesToHHMM(target.startMinutes)} - ${formatMinutesToHHMM(target.endMinutes)}`;
    next[idx] = target;

    const finalSlots =
      autoCascade && (patch.startMinutes !== undefined || patch.endMinutes !== undefined || patch.slotType !== undefined)
        ? cascadeSlotTimes(next, idx)
        : next;

    updateDaySlots(selectedDay, finalSlots);
  };

  const handleMoveSlot = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= activeSlots.length) return;
    const next = activeSlots.map((s) => ({ ...s }));
    const [removed] = next.splice(idx, 1);
    next.splice(targetIdx, 0, removed);

    if (autoCascade) {
      // Preserve earliest start time from first slot and flow sequentially
      const firstStart = Math.min(...activeSlots.map((s) => s.startMinutes));
      const firstDuration = Math.max(5, next[0].endMinutes - next[0].startMinutes);
      next[0] = {
        ...next[0],
        startMinutes: firstStart,
        endMinutes: Math.min(1439, firstStart + firstDuration),
      };
      updateDaySlots(selectedDay, cascadeSlotTimes(next, 0));
    } else {
      updateDaySlots(selectedDay, next);
    }
  };

  const handleAddSlot = (type: PeriodSlotType) => {
    const last = activeSlots[activeSlots.length - 1];
    const startMinutes = last ? Math.min(23 * 60 + 30, last.endMinutes) : 420;
    const duration =
      type === 'pbm' ? 40 : type === 'ceremony' ? 30 : type === 'prayer' ? 20 : 20;
    const endMinutes = Math.min(1439, startMinutes + duration);
    const nextPbmNumber =
      activeSlots.filter((s) => inferSlotType(s) === 'pbm').length + 1;

    const defaultTitle =
      type === 'pbm'
        ? `Jam Pelajaran Ke-${nextPbmNumber}`
        : type === 'prayer'
          ? startMinutes < 600
            ? 'Sholat Dhuha'
            : 'Sholat Dzuhur Berjamaah'
          : type === 'break'
            ? 'Istirahat'
            : selectedDay === 'SENIN'
              ? 'Upacara Bendera'
              : 'Literasi Pagi';

    const defaultLabel =
      type === 'pbm'
        ? String(nextPbmNumber)
        : type === 'prayer'
          ? 'SHL'
          : type === 'break'
            ? 'IST'
            : '0';

    const newSlot: PeriodSlot = {
      id: `${selectedDay.toLowerCase()}-${type}-${Date.now()}`,
      period: type === 'pbm' ? nextPbmNumber : type === 'ceremony' ? 0 : -1,
      slotType: type,
      label: defaultLabel,
      title: defaultTitle,
      time: `${formatMinutesToHHMM(startMinutes)} - ${formatMinutesToHHMM(endMinutes)}`,
      startMinutes,
      endMinutes,
      isBreak: type === 'break' || type === 'prayer',
    };

    updateDaySlots(selectedDay, [...activeSlots, newSlot]);
  };

  const handleDeleteSlot = (idx: number) => {
    const remaining = activeSlots.filter((_, i) => i !== idx);
    const updated =
      autoCascade && remaining.length > 0 && idx < remaining.length
        ? (() => {
            if (idx === 0) {
              const firstStart = activeSlots[0].startMinutes;
              const dur = Math.max(5, remaining[0].endMinutes - remaining[0].startMinutes);
              remaining[0] = {
                ...remaining[0],
                startMinutes: firstStart,
                endMinutes: Math.min(1439, firstStart + dur),
              };
              return cascadeSlotTimes(remaining, 0);
            }
            return cascadeSlotTimes(remaining, idx - 1);
          })()
        : remaining;
    updateDaySlots(selectedDay, updated);
  };

  const handleResetSelectedDay = () => {
    updateDaySlots(selectedDay, createDefaultDailyTimeSlotsForDay(selectedDay));
  };

  const handleCopyToDays = (targets: DayName[]) => {
    const sourceSlots = draftConfig[selectedDay] ?? [];
    setDraftConfig((prev) => {
      const next = { ...prev };
      for (const targetDay of targets) {
        if (targetDay === selectedDay) continue;
        const cloned = sourceSlots.map((s, idx) => ({
          ...s,
          id: `${targetDay.toLowerCase()}-${inferSlotType(s)}-${idx}-${Date.now()}`,
        }));
        next[targetDay] = reindexPbmSlots(targetDay, cloned);
      }
      return next;
    });
    setDirtyDays((prev) => {
      const next = new Set(prev);
      for (const targetDay of targets) {
        if (targetDay !== selectedDay) next.add(targetDay);
      }
      return next;
    });
    setCopyPanelOpen(false);
    setSaveNotice(
      `Susunan jam ${DAY_LABELS[selectedDay]} disalin ke ${targets.filter((d) => d !== selectedDay).map((d) => DAY_LABELS[d]).join(', ')}. Klik Simpan Perubahan untuk menerapkan ke semua pengguna.`
    );
  };

  const handleSaveAll = async () => {
    if (dirtyDays.size === 0) return;
    setSaving(true);
    try {
      const payload: Partial<DailyScheduleConfig> = {};
      const dayNames: string[] = [];
      for (const day of DAYS) {
        if (dirtyDays.has(day)) {
          payload[day] = draftConfig[day];
          dayNames.push(DAY_LABELS[day]);
        }
      }
      await onSaveDailyTimeSlots(
        payload,
        `Memperbarui pengaturan jam & waktu hari ${dayNames.join(', ')}`
      );
      setDirtyDays(new Set());
      setSaveNotice(`Pengaturan waktu (${dayNames.join(', ')}) berhasil disimpan dan disinkronkan.`);
    } finally {
      setSaving(false);
    }
  };

  const hasUnsavedChanges = dirtyDays.size > 0;

  return (
    <div className="space-y-6">
      {/* Header & Primary Action Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Pengaturan Jam & Waktu Harian
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Atur jam PBM, istirahat, waktu sholat (Dhuha/Dzuhur), dan upacara/literasi secara
              mandiri untuk setiap hari sekolah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetSelectedDay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset {DAY_LABELS[selectedDay]}
            </button>

            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={!hasUnsavedChanges || saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving
                ? 'Menyimpan...'
                : hasUnsavedChanges
                  ? `Simpan Perubahan (${dirtyDays.size} Hari)`
                  : 'Tersimpan'}
            </button>
          </div>
        </div>

        {/* Day Selector Tabs (7 Hari) */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-4 lg:grid-cols-7 dark:border-slate-800">
          {DAYS.map((day) => {
            const st = dayStats[day];
            const isSelected = selectedDay === day;
            const isDirty = dirtyDays.has(day);
            const isHoliday = holidaySet.has(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`rounded-lg border px-2.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? isHoliday
                      ? 'border-amber-700 bg-amber-700 text-white'
                      : 'border-emerald-700 bg-emerald-700 text-white'
                    : isHoliday
                      ? 'border-amber-200 bg-amber-50/70 text-amber-950 hover:bg-amber-100/70 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200'
                      : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold">{DAY_LABELS[day]}</span>
                  {isDirty ? (
                    <span
                      className={`text-[10px] font-semibold ${
                        isSelected ? 'text-amber-200' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      Diubah
                    </span>
                  ) : isHoliday ? (
                    <span
                      className={`text-[10px] font-semibold ${
                        isSelected ? 'text-amber-100' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      Libur
                    </span>
                  ) : null}
                </div>
                <p
                  className={`mt-1 font-mono text-[10px] tabular-nums ${
                    isSelected
                      ? 'text-white/90'
                      : isHoliday
                        ? 'text-amber-700/90 dark:text-amber-300/80'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isHoliday ? 'Libur Sekolah' : `${st.pbmCount} PBM · ${st.startTime}–${st.endTime}`}
                </p>
              </button>
            );
          })}
        </div>

        {saveNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{saveNotice}</span>
          </div>
        )}

        {orphanedGridPeriods.length > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Perhatian: Pada hari <strong>{DAY_LABELS[selectedDay]}</strong>, masih ada jadwal
              kelas terisi pada Jam PBM ke-
              <span className="font-mono font-semibold">{orphanedGridPeriods.join(', ')}</span>.
              Jam tersebut tidak akan tampil di Jadwal Induk jika jumlah jam PBM dikurangi.
            </span>
          </div>
        )}
      </section>

      {/* Active Day Controls & Slot List */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Susunan Waktu Hari {DAY_LABELS[selectedDay]}{' '}
              {isSelectedHoliday && (
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  (Hari Libur Sekolah)
                </span>
              )}
            </h2>
            <p className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {dayStats[selectedDay].pbmCount} Jam PBM · {dayStats[selectedDay].breakCount} Istirahat ·{' '}
              {dayStats[selectedDay].prayerCount} Waktu Sholat ·{' '}
              {dayStats[selectedDay].startTime} – {dayStats[selectedDay].endTime} WIB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={holidaySaving}
              onClick={() => void handleToggleHoliday(selectedDay)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                isSelectedHoliday
                  ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              <CalendarOff className="h-3.5 w-3.5" />
              {isSelectedHoliday ? 'Aktifkan Jadi Hari KBM' : 'Jadikan Hari Libur Sekolah'}
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoCascade}
                onChange={(e) => setAutoCascade(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-700"
              />
              <span>Geser jam berikutnya otomatis</span>
            </label>

            <button
              type="button"
              onClick={() => setCopyPanelOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Copy className="h-3.5 w-3.5" />
              Salin ke Hari Lain
            </button>
          </div>
        </div>

        {isSelectedHoliday && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Hari <strong>{DAY_LABELS[selectedDay]}</strong> saat ini ditandai sebagai{' '}
              <strong>Hari Libur Sekolah</strong>. Jadwal pada hari ini otomatis dikecualikan dari
              perhitungan beban guru/kelas, pengingat otomatis, kartu jadwal, dan ekspor PDF/Excel
              jadwal aktif.
            </span>
          </div>
        )}

        {/* Copy Panel */}
        {copyPanelOpen && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Salin Susunan Waktu {DAY_LABELS[selectedDay]} ke Hari Tujuan
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih hari tujuan atau gunakan tombol cepat di bawah ini.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyToDays(['SENIN', 'SELASA', 'RABU', 'KAMIS'])}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Terapkan ke Senin–Kamis
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyToDays(DAYS)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Terapkan ke Semua Hari
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {DAYS.filter((d) => d !== selectedDay).map((d) => {
                const checked = copyTargets.includes(d);
                return (
                  <label
                    key={d}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                      checked
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCopyTargets((prev) =>
                          prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                        )
                      }
                      className="h-3.5 w-3.5 accent-emerald-700"
                    />
                    {DAY_LABELS[d]}
                  </label>
                );
              })}

              <button
                type="button"
                disabled={copyTargets.filter((d) => d !== selectedDay).length === 0}
                onClick={() => handleCopyToDays(copyTargets)}
                className="ml-auto rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Salin ke Hari Terpilih
              </button>
            </div>
          </div>
        )}

        {/* Quick-Add Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddSlot('pbm')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Jam PBM
          </button>
          <button
            type="button"
            onClick={() => handleAddSlot('break')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Coffee className="h-3.5 w-3.5 text-amber-600" />
            Tambah Istirahat
          </button>
          <button
            type="button"
            onClick={() => handleAddSlot('prayer')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <MoonStar className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Tambah Waktu Sholat
          </button>
          <button
            type="button"
            onClick={() => handleAddSlot('ceremony')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Flag className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Tambah Upacara / Literasi
          </button>
        </div>

        {/* Time Slots Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-2.5 py-2.5">Urut</th>
                <th className="px-2.5 py-2.5">Jenis Slot</th>
                <th className="px-2.5 py-2.5">Kode / Jam</th>
                <th className="px-2.5 py-2.5">Nama Kegiatan</th>
                <th className="px-2.5 py-2.5">Mulai</th>
                <th className="px-2.5 py-2.5">Selesai</th>
                <th className="px-2.5 py-2.5 text-right">Durasi</th>
                <th className="px-2.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeSlots.map((slot, idx) => {
                const slotType = inferSlotType(slot);
                const duration = Math.max(0, slot.endMinutes - slot.startMinutes);
                const rowBg =
                  slotType === 'prayer'
                    ? 'bg-sky-50/50 dark:bg-sky-950/20'
                    : slotType === 'break'
                      ? 'bg-amber-50/50 dark:bg-amber-950/20'
                      : slotType === 'ceremony'
                        ? 'bg-slate-50/70 dark:bg-slate-800/30'
                        : 'bg-white dark:bg-slate-900';

                return (
                  <tr key={slot.id ?? `${idx}-${slot.label}`} className={rowBg}>
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveSlot(idx, -1)}
                          disabled={idx === 0}
                          className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:hover:bg-slate-800"
                          title="Geser ke Atas"
                          aria-label="Geser ke Atas"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSlot(idx, 1)}
                          disabled={idx === activeSlots.length - 1}
                          className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:hover:bg-slate-800"
                          title="Geser ke Bawah"
                          aria-label="Geser ke Bawah"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </td>

                    <td className="px-2.5 py-2">
                      <select
                        value={slotType}
                        onChange={(e) =>
                          handleFieldChange(idx, { slotType: e.target.value as PeriodSlotType })
                        }
                        className="w-40 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {(['pbm', 'break', 'prayer', 'ceremony'] as PeriodSlotType[]).map((t) => (
                          <option key={t} value={t}>
                            {SLOT_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-2.5 py-2">
                      {slotType === 'pbm' ? (
                        <div className="flex items-center gap-1.5 font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                          <span>Ke-{slot.period}</span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={slot.label}
                          maxLength={6}
                          onChange={(e) => handleFieldChange(idx, { label: e.target.value })}
                          className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-semibold uppercase text-slate-800 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      )}
                    </td>

                    <td className="px-2.5 py-2">
                      <input
                        type="text"
                        value={slot.title ?? ''}
                        onChange={(e) => handleFieldChange(idx, { title: e.target.value })}
                        placeholder="Nama kegiatan..."
                        className="w-full min-w-[180px] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </td>

                    <td className="px-2.5 py-2">
                      <input
                        type="time"
                        value={formatMinutesToHHMM(slot.startMinutes)}
                        onChange={(e) => {
                          const mins = parseTimeInputToMinutes(e.target.value);
                          if (mins === null) return;
                          const prevDuration = Math.max(5, slot.endMinutes - slot.startMinutes);
                          handleFieldChange(idx, {
                            startMinutes: mins,
                            endMinutes: Math.min(1439, mins + prevDuration),
                          });
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </td>

                    <td className="px-2.5 py-2">
                      <input
                        type="time"
                        value={formatMinutesToHHMM(slot.endMinutes)}
                        onChange={(e) => {
                          const mins = parseTimeInputToMinutes(e.target.value);
                          if (mins === null) return;
                          handleFieldChange(idx, { endMinutes: mins });
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {duration} mnt
                    </td>

                    <td className="px-2.5 py-2 text-right">
                      {pendingDeleteIndex === idx ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(idx)}
                            className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteIndex(null)}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (activeSlots.length <= 1) return;
                            const isOccupied =
                              slotType === 'pbm' &&
                              Object.values(state.grid[selectedDay]?.[slot.period] ?? {}).some(
                                Boolean
                              );
                            if (isOccupied) {
                              setPendingDeleteIndex(idx);
                            } else {
                              handleDeleteSlot(idx);
                            }
                          }}
                          disabled={activeSlots.length <= 1}
                          className="rounded border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 disabled:opacity-30 dark:border-slate-700 dark:hover:border-rose-800"
                          title="Hapus Slot Waktu"
                          aria-label="Hapus Slot Waktu"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Weekly Comparison Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
          <Clock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Ringkasan Jam Sekolah Mingguan
          </h2>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-3 py-2">Hari</th>
                <th className="px-3 py-2">Status Sekolah</th>
                <th className="px-3 py-2">Jam Masuk</th>
                <th className="px-3 py-2">Jam Pulang</th>
                <th className="px-3 py-2 text-right">Jam PBM</th>
                <th className="px-3 py-2 text-right">Istirahat</th>
                <th className="px-3 py-2 text-right">Sholat</th>
                <th className="px-3 py-2 text-right">Slot Kelas Terisi</th>
                <th className="px-3 py-2 text-right">Kelola</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {DAYS.map((day) => {
                const st = dayStats[day];
                const isSelected = day === selectedDay;
                const isHoliday = holidaySet.has(day);
                return (
                  <tr
                    key={day}
                    className={
                      isSelected
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                        : isHoliday
                          ? 'bg-amber-50/40 dark:bg-amber-950/10'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                    }
                  >
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {DAY_LABELS[day]}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        disabled={holidaySaving}
                        onClick={() => void handleToggleHoliday(day)}
                        className={`text-xs font-semibold hover:underline ${
                          isHoliday
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isHoliday ? 'Libur Sekolah' : 'Aktif KBM'}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {st.startTime}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {st.endTime}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {st.pbmCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {st.breakCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                      {st.prayerCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {st.occupiedClasses}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {isSelected ? 'Sedang Diedit' : 'Edit Hari'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
