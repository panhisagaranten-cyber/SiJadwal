import type { NotificationSettings } from './offlineStorage';
import { DAYS, ensureScheduleStateDefaults } from '../shared/seedData';
import type { ScheduleState } from '../shared/types';

const LAST_BACKUP_KEY = 'sijadwal_last_backup_at';

export interface ScheduleBackupSummary {
  schoolName: string;
  academicYear: string;
  semester: string;
  classCount: number;
  teacherCount: number;
  subjectCount: number;
  filledSlotsCount: number;
  teacherRequestCount: number;
  hasCustomLogo: boolean;
}

export interface ScheduleBackupEnvelope {
  format: 'sijadwal-backup-v1';
  app: 'SiJadwal ZAHA';
  exportedAt: string;
  exportedBy: string;
  summary: ScheduleBackupSummary;
  scheduleState: ScheduleState;
  notificationSettings?: NotificationSettings;
}

export interface ParsedBackupResult {
  state: ScheduleState;
  notificationSettings?: Partial<NotificationSettings>;
  meta: {
    format: string;
    exportedAt: string;
    exportedBy: string;
    filledSlotsCount: number;
  };
}

export function countFilledScheduleSlots(state: ScheduleState): number {
  let count = 0;
  for (const day of DAYS) {
    const dayGrid = state.grid?.[day];
    if (!dayGrid) continue;
    for (const periodKey of Object.keys(dayGrid)) {
      const periodRow = dayGrid[Number(periodKey)];
      if (!periodRow) continue;
      for (const classId of Object.keys(periodRow)) {
        if (periodRow[classId]?.teacherCode) count += 1;
      }
    }
  }
  return count;
}

export function buildBackupEnvelope(
  state: ScheduleState,
  exportedBy: string,
  notificationSettings?: NotificationSettings
): ScheduleBackupEnvelope {
  const filledSlotsCount = countFilledScheduleSlots(state);
  return {
    format: 'sijadwal-backup-v1',
    app: 'SiJadwal ZAHA',
    exportedAt: new Date().toISOString(),
    exportedBy,
    summary: {
      schoolName: state.schoolName,
      academicYear: state.academicYear,
      semester: state.semester,
      classCount: state.classes.length,
      teacherCount: state.teachers.length,
      subjectCount: state.subjects.length,
      filledSlotsCount,
      teacherRequestCount: state.teacherDayRequests.length,
      hasCustomLogo: Boolean(state.schoolLogo),
    },
    scheduleState: state,
    notificationSettings,
  };
}

export function loadLastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function downloadBackupJson(
  state: ScheduleState,
  exportedBy: string,
  notificationSettings?: NotificationSettings
): { filename: string; exportedAt: string; byteSize: number } {
  const envelope = buildBackupEnvelope(state, exportedBy, notificationSettings);
  const jsonText = JSON.stringify(envelope, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const schoolSlug = state.schoolName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const yearSlug = state.academicYear.replace(/[^a-zA-Z0-9]+/g, '-');
  const datePart = envelope.exportedAt.slice(0, 10);
  const filename = `cadangan-${schoolSlug || 'sekolah'}-${yearSlug}-${datePart}.json`;

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 1500);

  try {
    localStorage.setItem(LAST_BACKUP_KEY, envelope.exportedAt);
  } catch {
    // ignore storage quota issue
  }

  return {
    filename,
    exportedAt: envelope.exportedAt,
    byteSize: blob.size,
  };
}

export async function parseBackupJsonFile(file: File): Promise<ParsedBackupResult> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File bukan format JSON yang valid.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur file JSON cadangan tidak dikenali.');
  }

  const obj = parsed as Record<string, unknown>;
  let rawState: Partial<ScheduleState> | null = null;
  let notificationSettings: Partial<NotificationSettings> | undefined;
  let format = 'legacy-schedule-json';
  let exportedAt = new Date().toISOString();
  let exportedBy = 'Berkas Lokal';

  if (obj.format === 'sijadwal-backup-v1' && obj.scheduleState && typeof obj.scheduleState === 'object') {
    rawState = obj.scheduleState as Partial<ScheduleState>;
    format = 'sijadwal-backup-v1';
    if (typeof obj.exportedAt === 'string') exportedAt = obj.exportedAt;
    if (typeof obj.exportedBy === 'string') exportedBy = obj.exportedBy;
    if (obj.notificationSettings && typeof obj.notificationSettings === 'object') {
      notificationSettings = obj.notificationSettings as Partial<NotificationSettings>;
    }
  } else if (obj.grid && obj.teachers && obj.classes) {
    rawState = obj as Partial<ScheduleState>;
    if (typeof obj.lastSyncedAt === 'string') exportedAt = obj.lastSyncedAt;
  }

  if (!rawState || !rawState.grid || !Array.isArray(rawState.teachers) || !Array.isArray(rawState.classes)) {
    throw new Error(
      'File JSON tidak memiliki data jadwal lengkap (grid, daftar guru, dan daftar kelas).'
    );
  }

  const normalized = ensureScheduleStateDefaults(rawState);
  return {
    state: normalized,
    notificationSettings,
    meta: {
      format,
      exportedAt,
      exportedBy,
      filledSlotsCount: countFilledScheduleSlots(normalized),
    },
  };
}
