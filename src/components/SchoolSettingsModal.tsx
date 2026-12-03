import React, { useEffect, useRef, useState } from 'react';
import { Building2, ImagePlus, RotateCcw, Save, X } from 'lucide-react';
import type { ScheduleState } from '../shared/types';
import { SchoolCrest } from './SchoolCrest';

interface SchoolSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: ScheduleState;
  onSave: (profile: {
    schoolName: string;
    schoolAddress: string;
    semester: string;
    academicYear: string;
    schoolLogo?: string | null;
  }) => Promise<void>;
}

async function compressLogoFile(file: File): Promise<string> {
  if (file.type === 'image/svg+xml' && file.size <= 32 * 1024) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file SVG'));
      reader.readAsDataURL(file);
    });
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxSize = 180;
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia untuk memproses logo'));
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      let out = canvas.toDataURL('image/webp', 0.85);
      if (!out.startsWith('data:image/webp') || out.length > 42000) {
        out = canvas.toDataURL('image/png');
      }
      if (out.length > 55000) {
        out = canvas.toDataURL('image/jpeg', 0.78);
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('Format gambar logo tidak didukung browser'));
    img.src = rawDataUrl;
  });
}

export const SchoolSettingsModal: React.FC<SchoolSettingsModalProps> = ({
  isOpen,
  onClose,
  state,
  onSave,
}) => {
  const [schoolName, setSchoolName] = useState(state.schoolName);
  const [schoolAddress, setSchoolAddress] = useState(state.schoolAddress);
  const [semester, setSemester] = useState(state.semester);
  const [academicYear, setAcademicYear] = useState(state.academicYear);
  const [logoDraft, setLogoDraft] = useState<string | null | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSchoolName(state.schoolName);
      setSchoolAddress(state.schoolAddress);
      setSemester(state.semester);
      setAcademicYear(state.academicYear);
      setLogoDraft(undefined);
      setUploadError(null);
    }
  }, [isOpen, state.schoolName, state.schoolAddress, state.semester, state.academicYear]);

  if (!isOpen) return null;

  const displayedLogo = logoDraft === null ? undefined : logoDraft ?? state.schoolLogo;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressLogoFile(file);
      setLogoDraft(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memproses logo sekolah.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim() || !schoolAddress.trim()) return;
    setSaving(true);
    try {
      await onSave({
        schoolName: schoolName.trim(),
        schoolAddress: schoolAddress.trim(),
        semester: semester.trim() || state.semester,
        academicYear: academicYear.trim() || state.academicYear,
        schoolLogo: logoDraft,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Pengaturan Identitas & Logo Sekolah
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Tutup Pengaturan Sekolah"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {/* Logo Upload Section */}
          <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
              <SchoolCrest
                className="h-16 w-16"
                logoUrl={displayedLogo}
                schoolName={schoolName}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Logo Sekolah
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Otomatis dioptimalkan untuk kartu cetak dan sinkronisasi real-time WebSocket.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Logo
                </button>
                {displayedLogo && (
                  <button
                    type="button"
                    onClick={() => setLogoDraft(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Logo Bawaan
                  </button>
                )}
              </div>
              {uploadError && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                  {uploadError}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nama Sekolah
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="Contoh: SMP ZAINUL HASAN 1 GENGGONG"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Alamat Lengkap Sekolah
            </label>
            <textarea
              rows={2}
              value={schoolAddress}
              onChange={(e) => setSchoolAddress(e.target.value)}
              placeholder="Jl. Raya Condong KM 03 Pajarakan, Probolinggo..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Semester
              </label>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="SEMESTER GANJIL"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tahun Pelajaran
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026-2027"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan Pengaturan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
