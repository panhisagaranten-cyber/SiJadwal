import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { inferSlotType } from '../shared/seedData';
import {
  getDaySlots,
  getJsDayToSchoolDay,
  getSchoolSessionStatus,
  getSlotDisplayName,
} from '../shared/scheduleUtils';
import type { DayName, ScheduleState, UserIdentity } from '../shared/types';
import {
  dispatchSystemNotification,
  playSchoolBellChime,
  requestBrowserNotificationPermission,
} from '../lib/notifications';
import {
  loadNotificationSettings,
  saveNotificationSettings,
  type NotificationSettings,
} from '../lib/offlineStorage';

export interface ReminderToast {
  id: string;
  title: string;
  body: string;
  timestamp: string;
  urgent?: boolean;
}

export interface UpcomingReminderItem {
  key: string;
  period: number;
  time: string;
  title: string;
  detail: string;
  minutesAway: number;
}

export function useAutoReminders(state: ScheduleState, user: UserIdentity) {
  const [settings, setSettings] = useState<NotificationSettings>(() => loadNotificationSettings());
  const [permission, setPermission] = useState<NotificationPermission>(() => {
    try {
      return typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'default';
    } catch {
      return 'default';
    }
  });
  const [toasts, setToasts] = useState<ReminderToast[]>([]);
  const [simulatedDay, setSimulatedDay] = useState<DayName | null>(null);
  const [simulatedMinutes, setSimulatedMinutes] = useState<number | null>(null);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  const firedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowDate(new Date());
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const activeDay: DayName | null =
    simulatedDay !== null ? simulatedDay : getJsDayToSchoolDay(nowDate);
  const activeMinutes: number =
    simulatedMinutes !== null ? simulatedMinutes : nowDate.getHours() * 60 + nowDate.getMinutes();

  const session = useMemo(
    () => getSchoolSessionStatus(activeDay, activeMinutes, state.dailyTimeSlots, state.holidays),
    [activeDay, activeMinutes, state.dailyTimeSlots, state.holidays]
  );

  const updateSettings = useCallback((patch: Partial<NotificationSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveNotificationSettings(next);
      return next;
    });
  }, []);

  const enableBrowserPermission = useCallback(async () => {
    const res = await requestBrowserNotificationPermission();
    setPermission(res);
    if (res === 'granted') {
      updateSettings({ enabled: true });
    }
    return res;
  }, [updateSettings]);

  const pushToast = useCallback(
    (title: string, body: string, urgent = false, playAudio = true) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [
        {
          id,
          title,
          body,
          timestamp: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          urgent,
        },
        ...prev.slice(0, 4),
      ]);
      if (playAudio && settings.soundEnabled) {
        playSchoolBellChime(urgent);
      }
      if (settings.enabled && permission === 'granted') {
        void dispatchSystemNotification(title, body, id);
      }
    },
    [settings.soundEnabled, settings.enabled, permission]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const upcomingReminders = useMemo<UpcomingReminderItem[]>(() => {
    if (!activeDay || (state.holidays ?? []).includes(activeDay)) return [];
    const items: UpcomingReminderItem[] = [];
    const teacherMap = new Map(state.teachers.map((t) => [t.code, t]));
    const classMap = new Map(state.classes.map((c) => [c.id, c]));
    const daySlots = [...getDaySlots(activeDay, state.dailyTimeSlots)].sort(
      (a, b) => a.startMinutes - b.startMinutes
    );

    for (const pSlot of daySlots) {
      const diff = pSlot.startMinutes - activeMinutes;
      if (diff < -5) continue;

      const sType = inferSlotType(pSlot);
      if (sType === 'ceremony') {
        if (settings.remindBreakAndApel) {
          items.push({
            key: `${activeDay}-ceremony-${pSlot.id ?? pSlot.period}`,
            period: 0,
            time: pSlot.time,
            title: getSlotDisplayName(pSlot, activeDay),
            detail: 'Seluruh guru & siswa di lapangan/kelas',
            minutesAway: diff,
          });
        }
        continue;
      }

      if (sType === 'prayer') {
        if (settings.remindBreakAndApel) {
          items.push({
            key: `${activeDay}-prayer-${pSlot.id ?? pSlot.period}`,
            period: pSlot.period,
            time: pSlot.time,
            title: getSlotDisplayName(pSlot, activeDay),
            detail: 'Pengingat waktu sholat sekolah',
            minutesAway: diff,
          });
        }
        continue;
      }

      if (sType === 'break') {
        if (settings.remindBreakAndApel) {
          items.push({
            key: `${activeDay}-break-${pSlot.id ?? pSlot.period}`,
            period: pSlot.period,
            time: pSlot.time,
            title: getSlotDisplayName(pSlot, activeDay),
            detail: 'Istirahat KBM',
            minutesAway: diff,
          });
        }
        continue;
      }

      const row = state.grid[activeDay]?.[pSlot.period];
      if (!row) continue;

      if (user.role === 'teacher' && user.teacherCode) {
        const matches = state.classes.filter((c) => row[c.id]?.teacherCode === user.teacherCode);
        if (matches.length > 0) {
          const t = teacherMap.get(user.teacherCode);
          items.push({
            key: `${activeDay}-${pSlot.period}-t-${user.teacherCode}`,
            period: pSlot.period,
            time: pSlot.time,
            title: `Jam Ke-${pSlot.period} · ${t?.subjectName ?? matches[0].id}`,
            detail: `Mengajar di Kelas ${matches.map((m) => m.roman).join(', ')}`,
            minutesAway: diff,
          });
        }
      } else if (user.role === 'student' && user.classId) {
        const slot = row[user.classId];
        if (slot) {
          const t = teacherMap.get(slot.teacherCode);
          const c = classMap.get(user.classId);
          items.push({
            key: `${activeDay}-${pSlot.period}-c-${user.classId}`,
            period: pSlot.period,
            time: pSlot.time,
            title: `Jam Ke-${pSlot.period} · ${t?.subjectName ?? slot.subjectCode}`,
            detail: `${c?.roman ?? user.classId} · ${t?.shortName ?? slot.teacherCode}`,
            minutesAway: diff,
          });
        }
      } else {
        const activeCount = state.classes.filter((c) => Boolean(row[c.id])).length;
        items.push({
          key: `${activeDay}-${pSlot.period}-all`,
          period: pSlot.period,
          time: pSlot.time,
          title: `Pergantian Jam Ke-${pSlot.period}`,
          detail: `${activeCount} kelas aktif terjadwal`,
          minutesAway: diff,
        });
      }
    }

    return items;
  }, [
    activeDay,
    activeMinutes,
    state.dailyTimeSlots,
    state.grid,
    state.teachers,
    state.classes,
    state.holidays,
    user,
    settings.remindBreakAndApel,
  ]);

  useEffect(() => {
    if (!settings.enabled || !activeDay) return;
    for (const item of upcomingReminders) {
      if (item.minutesAway >= 0 && item.minutesAway <= settings.leadMinutes) {
        if (!firedKeysRef.current.has(item.key)) {
          firedKeysRef.current.add(item.key);
          const whenLabel =
            item.minutesAway === 0 ? 'Dimulai sekarang' : `${item.minutesAway} menit lagi`;
          pushToast(
            `Pengingat Otomatis · ${whenLabel}`,
            `${item.title} (${item.time}) — ${item.detail}`,
            false,
            true
          );
        }
      }
    }
  }, [upcomingReminders, settings.enabled, settings.leadMinutes, activeDay, pushToast]);

  const triggerTestReminder = useCallback(() => {
    const nextItem = upcomingReminders[0];
    if (nextItem) {
      pushToast(
        `Simulasi Pengingat · ${nextItem.title}`,
        `${nextItem.time} — ${nextItem.detail}`,
        false,
        true
      );
    } else {
      pushToast(
        'Simulasi Pengingat Jadwal ZAHA',
        '10 menit lagi: Jam Ke-1 IPA (07:30 - 08:10) di Kelas VII-D · Zainul Arifin, S.Si.',
        false,
        true
      );
    }
  }, [upcomingReminders, pushToast]);

  const resetSimulation = useCallback(() => {
    setSimulatedDay(null);
    setSimulatedMinutes(null);
    firedKeysRef.current.clear();
  }, []);

  return {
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
  };
}
