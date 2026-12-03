import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileDown,
  FileJson2,
  RefreshCw,
  Send,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  countFilledScheduleSlots,
  downloadBackupJson,
  loadLastBackupAt,
  parseBackupJsonFile,
  type ParsedBackupResult,
} from '../lib/backupJson';
import {
  exportAllClassCardsToPdf,
  exportAllTeacherCardsToPdf,
  exportMasterScheduleToPdf,
} from '../lib/pdfSchedule';
import type { NotificationSettings } from '../lib/offlineStorage';
import type { ConnectionStatus } from '../hooks/useScheduleSync';
import type { BroadcastAlert, ScheduleState } from '../shared/types';
import { PWAInstallButton } from './PWAInstallButton';
import { SchoolCrest } from './SchoolCrest';

interface RemindersOfflineViewProps {
  state: ScheduleState;
  userName: string;
  isOnline: boolean;
  wsStatus: ConnectionStatus;
  pendingCount: number;
  settings: NotificationSettings;
  permission: NotificationPermission;
  onUpdateSettings: (patch: Partial<NotificationSettings>) => void;
  onEnablePermission: () => Promise<NotificationPermission>;
  onTriggerTestReminder: () => void;
  onSendBroadcast: (alert: Omit<BroadcastAlert, 'id' | 'createdAt' | 'sender'>) => Promise<void>;
  onRestoreState: (restoredState: ScheduleState, summary?: string) => Promise<void>;
  onFlushQueue: () => Promise<void>;
  onOpenSchoolSettings: () => void;
}

export const RemindersOfflineView: React.FC<RemindersOfflineViewProps> = ({
  state,
  userName,
  isOnline,
  wsStatus,
  pendingCount,
  settings,
  permission,
  onUpdateSettings,
  onEnablePermission,
  onTriggerTestReminder,
  onSendBroadcast,
  onRestoreState,
  onFlushQueue,
  onOpenSchoolSettings,
}) => {
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertPriority, setAlertPriority] = useState<'normal' | 'urgent'>('normal');
  const [sending, setSending] = useState(false);
  const [pdfExporting, setPdfExporting] = useState<'master' | 'teachers' | 'classes' | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => loadLastBackupAt());
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingRestore, setPendingRestore] = useState<ParsedBackupResult | null>(null);
  const [restoring, setRestoring] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const filledSlotsCount = useMemo(() => countFilledScheduleSlots(state), [state]);

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertTitle.trim() || !alertMessage.trim()) return;
    setSending(true);
    try {
      await onSendBroadcast({
        title: alertTitle.trim(),
        message: alertMessage.trim(),
        priority: alertPriority,
      });
      setAlertTitle('');
      setAlertMessage('');
      setAlertPriority('normal');
    } finally {
      setSending(false);
    }
  };

  const handleExportJson = () => {
    const result = downloadBackupJson(state, userName, settings);
    setLastBackupAt(result.exportedAt);
    const sizeKb = Math.max(1, Math.round(result.byteSize / 1024));
    setBackupNotice({
      type: 'ok',
      text: `Cadangan lengkap tersimpan ke ${result.filename} (${sizeKb} KB).`,
    });
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupNotice(null);
    try {
      const parsed = await parseBackupJsonFile(file);
      setPendingRestore(parsed);
    } catch (err) {
      setPendingRestore(null);
      setBackupNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca berkas cadangan JSON.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await onRestoreState(
        pendingRestore.state,
        `Memulihkan cadangan JSON ${pendingRestore.state.schoolName} (${pendingRestore.meta.filledSlotsCount} slot terisi)`
      );
      if (pendingRestore.notificationSettings) {
        onUpdateSettings(pendingRestore.notificationSettings);
      }
      setBackupNotice({
        type: 'ok',
        text: `Pemulihan berhasil: ${pendingRestore.state.schoolName} (${pendingRestore.state.classes.length} kelas, ${pendingRestore.meta.filledSlotsCount} slot KBM) disinkronkan.`,
      });
      setPendingRestore(null);
    } catch (err) {
      setBackupNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menerapkan pemulihan data.',
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Automatic Notification Reminders & Broadcast */}
      <div className="space-y-6 lg:col-span-7">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Pengingat Notifikasi Otomatis
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Peringatan otomatis sebelum jam pelajaran dimulai sesuai peran aktif Anda.
              </p>
            </div>
            <button
              type="button"
              onClick={onTriggerTestReminder}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              Uji Notifikasi
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {/* Permission Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Izin Notifikasi Sistem Browser
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Status saat ini:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {permission === 'granted'
                      ? 'Diizinkan (Aktif)'
                      : permission === 'denied'
                        ? 'Diblokir oleh Browser'
                        : 'Belum Diaktifkan'}
                  </span>
                </p>
              </div>
              {permission !== 'granted' && (
                <button
                  type="button"
                  onClick={() => void onEnablePermission()}
                  className="rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-400"
                >
                  Aktifkan Notifikasi Browser
                </button>
              )}
            </div>

            {/* Settings controls */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Waktu Peringatan Sebelum Jam Masuk
                </label>
                <select
                  value={settings.leadMinutes}
                  onChange={(e) => onUpdateSettings({ leadMinutes: Number(e.target.value) })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value={5}>5 menit sebelum masuk</option>
                  <option value={10}>10 menit sebelum masuk</option>
                  <option value={15}>15 menit sebelum masuk</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-2">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-2">
                    <Volume2 className="h-4 w-4 text-slate-500" />
                    Suara Bel Pengingat
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                    className="h-4 w-4 accent-emerald-700"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <span>Aktifkan Pengingat Otomatis</span>
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => onUpdateSettings({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-700"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <span>Ingatkan Upacara / Istirahat / Sholat</span>
                <input
                  type="checkbox"
                  checked={settings.remindBreakAndApel}
                  onChange={(e) => onUpdateSettings({ remindBreakAndApel: e.target.checked })}
                  className="h-4 w-4 accent-emerald-700"
                />
              </label>
            </div>
          </div>
        </section>

        {/* Broadcast Real-Time Alert */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Siaran Pengingat & Pengumuman Langsung
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Kirim notifikasi instan ke seluruh guru, piket, dan wali kelas yang sedang terhubung.
          </p>

          <form onSubmit={handleBroadcastSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Judul Pengumuman
                </label>
                <input
                  type="text"
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Misal: Penyesuaian Jam Ke-5 Kelas VIII-D"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Prioritas
                </label>
                <select
                  value={alertPriority}
                  onChange={(e) => setAlertPriority(e.target.value as 'normal' | 'urgent')}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="normal">Normal</option>
                  <option value="urgent">Penting / Segera</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Isi Pesan
              </label>
              <textarea
                rows={2}
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
                placeholder="Tulis informasi penggantian guru, rapat mendadak, atau pengingat piket..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Kirim Siaran Real-Time
              </button>
            </div>
          </form>

          {/* Recent Alerts */}
          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Riwayat Siaran Terbaru
            </h3>
            <div className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-1">
              {state.alerts.map((al) => (
                <div
                  key={al.id}
                  className={`rounded-lg border p-3 text-xs ${
                    al.priority === 'urgent'
                      ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {al.title}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {new Date(al.createdAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{al.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">Pengirim: {al.sender}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Right: Offline Support & PWA Status */}
      <div className="space-y-6 lg:col-span-5">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Dukungan Mode Luring (Offline-First)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Data jadwal disimpan di IndexedDB & Service Worker PWA.
              </p>
            </div>
            <PWAInstallButton compact />
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                {isOnline && wsStatus === 'connected' ? (
                  <Wifi className="h-4 w-4 text-emerald-600" />
                ) : (
                  <WifiOff className="h-4 w-4 text-amber-600" />
                )}
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {isOnline && wsStatus === 'connected'
                      ? 'Terhubung & Sinkron Real-Time'
                      : 'Berjalan di Mode Luring'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isOnline
                      ? 'WebSocket aktif menerima pembaruan instan'
                      : 'Membaca data lengkap dari penyimpanan lokal'}
                  </p>
                </div>
              </div>
              <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                v{state.version}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Database className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Cadangan Lokal IndexedDB
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {state.classes.length} kelas · {state.teachers.length} guru · Tersedia tanpa internet
                  </p>
                </div>
              </div>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Antrean Sinkronisasi Luring
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Perubahan yang dibuat saat luring otomatis dikirim saat daring kembali.
                </p>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {pendingCount}
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onFlushQueue()}
              disabled={!isOnline}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sinkronkan Sekarang
            </button>
          </div>
        </section>

        {/* JSON Local Backup & Restore Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <FileJson2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Cadangan & Pemulihan Data (JSON Lokal)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Simpan arsip seluruh konfigurasi sekolah & jadwal ke perangkat Anda sebagai
                  pengaman tambahan.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Cakupan Data dalam Berkas JSON:
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                {state.classes.length} kelas · {state.teachers.length} guru ·{' '}
                {state.subjects.length} mapel · {filledSlotsCount} slot KBM · jam harian · beban
                mengajar · permintaan guru · profil & logo sekolah · pengaturan pengingat
              </p>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Cadangan lokal terakhir:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  {lastBackupAt
                    ? new Date(lastBackupAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Belum pernah diunduh'}
                </span>
              </p>
            </div>

            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleSelectBackupFile(e)}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Cadangan JSON
              </button>
              <button
                type="button"
                onClick={() => backupFileInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Upload className="h-3.5 w-3.5" />
                Pulihkan dari JSON
              </button>
            </div>

            {pendingRestore && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3.5 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-amber-950 dark:text-amber-200">
                      Konfirmasi Pemulihan Data Cadangan
                    </p>
                    <p className="mt-1 text-[11px] text-amber-900 dark:text-amber-300">
                      Sekolah: <strong>{pendingRestore.state.schoolName}</strong> ·{' '}
                      {pendingRestore.state.semester} TA {pendingRestore.state.academicYear}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-amber-800 dark:text-amber-300">
                      {pendingRestore.state.classes.length} kelas ·{' '}
                      {pendingRestore.state.teachers.length} guru ·{' '}
                      {pendingRestore.meta.filledSlotsCount} slot KBM · diekspor{' '}
                      {new Date(pendingRestore.meta.exportedAt).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </p>
                    <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-400">
                      Tindakan ini akan mengganti jadwal & konfigurasi saat ini dan menyinkronkan ke
                      seluruh pengguna.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleConfirmRestore()}
                        className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {restoring ? 'Memulihkan...' : 'Terapkan Pemulihan'}
                      </button>
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => setPendingRestore(null)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {backupNotice && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  backupNotice.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                {backupNotice.text}
              </div>
            )}
          </div>
        </section>

        {/* PDF Print Export Center */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Ekspor PDF Siap Cetak
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unduh dokumen PDF resmi lengkap dengan kop, alamat, dan logo sekolah.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5">
            <button
              type="button"
              disabled={pdfExporting !== null}
              onClick={() => {
                setPdfExporting('master');
                void exportMasterScheduleToPdf(state).finally(() => setPdfExporting(null));
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <span>
                {pdfExporting === 'master'
                  ? 'Menyusun PDF Jadwal Induk...'
                  : 'Jadwal Induk Lengkap (A3 Landscape + Piket & Kode Guru)'}
              </span>
              <FileDown className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </button>

            <button
              type="button"
              disabled={pdfExporting !== null}
              onClick={() => {
                setPdfExporting('teachers');
                void exportAllTeacherCardsToPdf(state).finally(() => setPdfExporting(null));
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <span>
                {pdfExporting === 'teachers'
                  ? 'Menyusun PDF Kartu Guru...'
                  : 'Semua Kartu Jadwal Guru (1 Guru per Halaman A4)'}
              </span>
              <FileDown className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </button>

            <button
              type="button"
              disabled={pdfExporting !== null}
              onClick={() => {
                setPdfExporting('classes');
                void exportAllClassCardsToPdf(state).finally(() => setPdfExporting(null));
              }}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <span>
                {pdfExporting === 'classes'
                  ? 'Menyusun PDF Kartu Kelas...'
                  : 'Semua Kartu Jadwal Kelas (1 Kelas per Halaman A4)'}
              </span>
              <FileDown className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </button>
          </div>
        </section>

        {/* School Identity & Logo Summary Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Identitas & Logo Sekolah
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tampil pada header aplikasi, dashboard, dan cetakan Kartu Jadwal.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSchoolSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Building2 className="h-3.5 w-3.5" />
              Ubah Identitas
            </button>
          </div>

          <div className="mt-4 flex items-start gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-800">
              <SchoolCrest
                className="h-11 w-11"
                logoUrl={state.schoolLogo}
                schoolName={state.schoolName}
              />
            </div>
            <div className="min-w-0 space-y-1 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{state.schoolName}</p>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {state.schoolAddress}
              </p>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {state.semester} · TA {state.academicYear}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
