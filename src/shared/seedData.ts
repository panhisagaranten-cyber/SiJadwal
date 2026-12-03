import type {
  ClassId,
  ClassInfo,
  DailyScheduleConfig,
  DayName,
  PeriodSlot,
  PeriodSlotType,
  PiketEntry,
  ScheduleGrid,
  ScheduleSlot,
  ScheduleState,
  SubjectItem,
  Teacher,
} from './types';

export const DAYS: DayName[] = [
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
  'MINGGU',
];

export const DAY_LABELS: Record<DayName, string> = {
  SENIN: 'Senin',
  SELASA: 'Selasa',
  RABU: 'Rabu',
  KAMIS: 'Kamis',
  JUMAT: 'Jumat',
  SABTU: 'Sabtu',
  MINGGU: 'Minggu',
};

export const DEFAULT_HOLIDAYS: DayName[] = ['JUMAT'];

export function getActiveDays(holidays?: DayName[]): DayName[] {
  const holidaySet = new Set(Array.isArray(holidays) ? holidays : DEFAULT_HOLIDAYS);
  return DAYS.filter((d) => !holidaySet.has(d));
}

export function getPiketDisplayText(entry?: PiketEntry | null): string {
  if (!entry) return '';
  if (typeof entry.petugas === 'string' && entry.petugas.trim()) {
    return entry.petugas.trim();
  }
  return [entry.putra?.trim(), entry.putri?.trim()].filter(Boolean).join(' / ');
}

export const CLASSES: ClassInfo[] = [
  { id: '7A', roman: 'VII-A', grade: 7, section: 'A' },
  { id: '7B', roman: 'VII-B', grade: 7, section: 'B' },
  { id: '7C', roman: 'VII-C', grade: 7, section: 'C' },
  { id: '7D', roman: 'VII-D', grade: 7, section: 'D' },
  { id: '7E', roman: 'VII-E', grade: 7, section: 'E' },
  { id: '7F', roman: 'VII-F', grade: 7, section: 'F' },
  { id: '7G', roman: 'VII-G', grade: 7, section: 'G' },
  { id: '7H', roman: 'VII-H', grade: 7, section: 'H' },
  { id: '8A', roman: 'VIII-A', grade: 8, section: 'A' },
  { id: '8B', roman: 'VIII-B', grade: 8, section: 'B' },
  { id: '8C', roman: 'VIII-C', grade: 8, section: 'C' },
  { id: '8D', roman: 'VIII-D', grade: 8, section: 'D' },
  { id: '8E', roman: 'VIII-E', grade: 8, section: 'E' },
  { id: '8F', roman: 'VIII-F', grade: 8, section: 'F' },
  { id: '8G', roman: 'VIII-G', grade: 8, section: 'G' },
  { id: '8H', roman: 'VIII-H', grade: 8, section: 'H' },
  { id: '8I', roman: 'VIII-I', grade: 8, section: 'I' },
  { id: '9A', roman: 'IX-A', grade: 9, section: 'A' },
  { id: '9B', roman: 'IX-B', grade: 9, section: 'B' },
  { id: '9C', roman: 'IX-C', grade: 9, section: 'C' },
  { id: '9D', roman: 'IX-D', grade: 9, section: 'D' },
  { id: '9E', roman: 'IX-E', grade: 9, section: 'E' },
  { id: '9F', roman: 'IX-F', grade: 9, section: 'F' },
  { id: '9G', roman: 'IX-G', grade: 9, section: 'G' },
  { id: '9H', roman: 'IX-H', grade: 9, section: 'H' },
];

export const INITIAL_SUBJECTS: SubjectItem[] = [
  { code: 'AI', name: 'PAI' },
  { code: 'PK', name: 'PKN' },
  { code: 'BI', name: 'Bahasa Indonesia' },
  { code: 'BG', name: 'Bhs Inggris' },
  { code: 'MA', name: 'Matematika' },
  { code: 'PA', name: 'IPA' },
  { code: 'PS', name: 'IPS' },
  { code: 'PJ', name: 'Penjaskes' },
  { code: 'IP', name: 'Informatika/Prakarya' },
  { code: 'SB', name: 'Seni Budaya' },
  { code: 'BA', name: 'Bahasa Arab / Daerah' },
  { code: 'IB', name: 'Ibadah Syariah' },
  { code: 'Q1', name: "Al-Qur'an (Q1)" },
  { code: 'Q2', name: "Al-Qur'an (Q2)" },
  { code: 'Q3', name: "Al-Qur'an (Q3)" },
  { code: 'Q4', name: "Al-Qur'an (Q4)" },
  { code: 'Q5', name: "Al-Qur'an (Q5)" },
  { code: 'Q6', name: "Al-Qur'an (Q6)" },
  { code: 'BK1', name: 'Bimbingan Konseling 1' },
  { code: 'BK2', name: 'Bimbingan Konseling 2' },
  { code: 'SF', name: 'Shorrof' },
  { code: 'IM', name: "Imla' Pegon" },
  { code: 'MF', name: "Mabadi' Fiqih" },
  { code: 'WRD', name: 'Word' },
  { code: 'GLT', name: 'Greeting and Leave Taking' },
  { code: 'CH', name: 'Chord' },
];

export const PERIOD_SLOTS: PeriodSlot[] = [
  { id: 'slot-0', period: 0, slotType: 'ceremony', label: '0', title: 'Upacara / Literasi', time: '07:00 - 07:30', startMinutes: 420, endMinutes: 450, isBreak: false },
  { id: 'slot-1', period: 1, slotType: 'pbm', label: '1', title: 'Jam Pelajaran Ke-1', time: '07:30 - 08:10', startMinutes: 450, endMinutes: 490, isBreak: false },
  { id: 'slot-2', period: 2, slotType: 'pbm', label: '2', title: 'Jam Pelajaran Ke-2', time: '08:10 - 08:50', startMinutes: 490, endMinutes: 530, isBreak: false },
  { id: 'slot-3', period: 3, slotType: 'pbm', label: '3', title: 'Jam Pelajaran Ke-3', time: '08:50 - 09:30', startMinutes: 530, endMinutes: 570, isBreak: false },
  { id: 'slot-4', period: 4, slotType: 'pbm', label: '4', title: 'Jam Pelajaran Ke-4', time: '09:30 - 10:10', startMinutes: 570, endMinutes: 610, isBreak: false },
  { id: 'slot-ist', period: -1, slotType: 'break', label: 'IST', title: 'Istirahat', time: '10:10 - 10:40', startMinutes: 610, endMinutes: 640, isBreak: true },
  { id: 'slot-5', period: 5, slotType: 'pbm', label: '5', title: 'Jam Pelajaran Ke-5', time: '10:40 - 11:20', startMinutes: 640, endMinutes: 680, isBreak: false },
  { id: 'slot-6', period: 6, slotType: 'pbm', label: '6', title: 'Jam Pelajaran Ke-6', time: '11:20 - 12:00', startMinutes: 680, endMinutes: 720, isBreak: false },
  { id: 'slot-7', period: 7, slotType: 'pbm', label: '7', title: 'Jam Pelajaran Ke-7', time: '12:00 - 12:40', startMinutes: 720, endMinutes: 760, isBreak: false },
  { id: 'slot-8', period: 8, slotType: 'pbm', label: '8', title: 'Jam Pelajaran Ke-8', time: '12:40 - 13:20', startMinutes: 760, endMinutes: 800, isBreak: false },
];

export const ACTIVE_PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60).toString().padStart(2, '0');
  const mm = (clamped % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function inferSlotType(slot: Partial<PeriodSlot>): PeriodSlotType {
  if (
    slot.slotType === 'pbm' ||
    slot.slotType === 'break' ||
    slot.slotType === 'prayer' ||
    slot.slotType === 'ceremony'
  ) {
    return slot.slotType;
  }
  if (slot.isBreak || (typeof slot.period === 'number' && slot.period < 0)) {
    const labelLower = String(slot.label ?? slot.title ?? '').toLowerCase();
    if (
      labelLower.includes('sholat') ||
      labelLower.includes('salat') ||
      labelLower.includes('dhuha') ||
      labelLower.includes('dzuhur')
    ) {
      return 'prayer';
    }
    return 'break';
  }
  if (slot.period === 0) return 'ceremony';
  return 'pbm';
}

export function normalizeDayTimeSlots(day: DayName, rawSlots: PeriodSlot[]): PeriodSlot[] {
  let pbmCounter = 0;
  let nonPbmCounter = 0;
  return rawSlots.map((raw, idx) => {
    const slotType = inferSlotType(raw);
    const startMinutes = Number.isFinite(raw.startMinutes)
      ? Math.max(0, Math.min(1439, Math.round(raw.startMinutes)))
      : 420;
    const endMinutes = Number.isFinite(raw.endMinutes)
      ? Math.max(startMinutes + 1, Math.min(1439, Math.round(raw.endMinutes)))
      : Math.min(1439, startMinutes + 40);
    const time = `${formatMinutesToHHMM(startMinutes)} - ${formatMinutesToHHMM(endMinutes)}`;

    if (slotType === 'pbm') {
      pbmCounter += 1;
      const period =
        typeof raw.period === 'number' && raw.period > 0 ? Math.round(raw.period) : pbmCounter;
      return {
        id: raw.id || `${day.toLowerCase()}-pbm-${idx}-${period}`,
        period,
        slotType: 'pbm',
        label: raw.label?.trim() || String(period),
        title: raw.title?.trim() || `Jam Pelajaran Ke-${period}`,
        time,
        startMinutes,
        endMinutes,
        isBreak: false,
      };
    }

    if (slotType === 'ceremony') {
      return {
        id: raw.id || `${day.toLowerCase()}-ceremony-${idx}`,
        period: 0,
        slotType: 'ceremony',
        label: raw.label?.trim() || '0',
        title:
          raw.title?.trim() ||
          (day === 'SENIN' ? 'Upacara Bendera' : day === 'JUMAT' ? 'Yasinan / Pembiasaan' : 'Literasi Pagi'),
        time,
        startMinutes,
        endMinutes,
        isBreak: false,
      };
    }

    nonPbmCounter += 1;
    const isPrayer = slotType === 'prayer';
    return {
      id: raw.id || `${day.toLowerCase()}-${slotType}-${idx}`,
      period: -nonPbmCounter,
      slotType,
      label: raw.label?.trim() || (isPrayer ? 'SHL' : 'IST'),
      title: raw.title?.trim() || (isPrayer ? 'Waktu Sholat' : 'Istirahat'),
      time,
      startMinutes,
      endMinutes,
      isBreak: true,
    };
  });
}

export function createDefaultDailyTimeSlotsForDay(day: DayName): PeriodSlot[] {
  const filtered = PERIOD_SLOTS.filter((p) => {
    if (day === 'SABTU' && (p.period >= 5 || p.isBreak)) return false;
    if (day === 'JUMAT' && (p.period >= 5 || p.isBreak)) return false;
    if (day === 'MINGGU' && p.period >= 7) return false;
    return true;
  }).map((p) => ({
    ...p,
    id: `${day.toLowerCase()}-${p.id ?? p.period}`,
    title:
      p.period === 0
        ? day === 'SENIN'
          ? 'Upacara Bendera'
          : day === 'JUMAT'
            ? 'Yasinan / Pembiasaan'
            : 'Literasi Pagi'
        : p.title,
  }));
  return normalizeDayTimeSlots(day, filtered);
}

export function createDefaultDailyTimeSlots(): DailyScheduleConfig {
  return {
    SENIN: createDefaultDailyTimeSlotsForDay('SENIN'),
    SELASA: createDefaultDailyTimeSlotsForDay('SELASA'),
    RABU: createDefaultDailyTimeSlotsForDay('RABU'),
    KAMIS: createDefaultDailyTimeSlotsForDay('KAMIS'),
    JUMAT: createDefaultDailyTimeSlotsForDay('JUMAT'),
    SABTU: createDefaultDailyTimeSlotsForDay('SABTU'),
    MINGGU: createDefaultDailyTimeSlotsForDay('MINGGU'),
  };
}

export const INITIAL_TEACHERS: Teacher[] = [
  { code: '00', name: 'Moch. Ahsan Ramadhani Cakra Dirgananda, S.H.', shortName: 'Moch. Ahsan Ramadhani Cakra Dirgananda, S.H.', subjectCode: '-', subjectName: 'Pembina / Kepala' },
  { code: '01', name: 'MOH. ALI JABLI, S.Ag.', shortName: 'Ust. ALI', subjectCode: 'AI', subjectName: 'PAI' },
  { code: '02', name: 'A. RASULI, SH., M.Pd.I.', shortName: 'Ust. RASULI', subjectCode: 'AI', subjectName: 'PAI' },
  { code: '03', name: "SYAFI'I, S.Hi.", shortName: "Ust. SYAFI'I", subjectCode: 'AI', subjectName: 'PAI' },
  { code: '04', name: 'HAEFI, S.Pd.', shortName: 'Ust. HAEFI', subjectCode: 'PK', subjectName: 'PKN' },
  { code: '05', name: 'ROBET AGUS PRAYOGO, S.E.', shortName: 'Ust. ROBET', subjectCode: 'PK', subjectName: 'PKN' },
  { code: '06', name: "JAMIATUS SA'DIYA, S.Pd.i", shortName: 'Ustd. MIA', subjectCode: 'PK', subjectName: 'PKN' },
  { code: '07', name: 'ANIK DWI WINARTI, S.Pd.', shortName: 'Ustd. ANIK', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '08', name: 'RAHMAWATI, S.Pd.', shortName: 'Ustd. RAHMA', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '09', name: 'RIKA INDAH UMITASARI, S.S.', shortName: 'Ustd. RIKA', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '10', name: 'QOIYIMA APRILIYANI, S.Pd.', shortName: 'Ustd. APRIL', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '11', name: 'M. SAIFUR RIDZAL, S.Pd.', shortName: 'Ust. RIDZAL', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '12', name: 'SWILANDA PRIHARDINI, S. Pd.', shortName: 'Ustd. WILAN', subjectCode: 'BI', subjectName: 'Bahasa Indonesia' },
  { code: '13', name: 'NAILI FAIRUSSAFIRA, S.Pd.', shortName: 'Ustd. FIRA', subjectCode: 'BG', subjectName: 'Bahasa Indonesia' },
  { code: '14', name: 'ATIK TRIWAHYUNIK, S.Pd.', shortName: 'Ustd. ATIK', subjectCode: 'BG', subjectName: 'Bhs Inggris' },
  { code: '15', name: 'SAMORI, S.PD', shortName: 'Ust. SAM', subjectCode: 'BG', subjectName: 'Bhs Inggris' },
  { code: '16', name: 'HALIMATUS SADIA, S.Pd.', shortName: 'Ustd. DIAH', subjectCode: 'BG', subjectName: 'Bhs Inggris' },
  { code: '17', name: 'ZAINUL ARIFIN, S.Pd.', shortName: 'Ust. ZEN BG', subjectCode: 'BG', subjectName: 'Bhs Inggris' },
  { code: '18', name: 'KOMARI, S.Pd.', shortName: 'Ust. KOMARI', subjectCode: 'MA', subjectName: 'Matematika' },
  { code: '19', name: 'SARI FEBRIANA, S.Pd', shortName: 'Ustd. ANA', subjectCode: 'MA', subjectName: 'Matematika' },
  { code: '20', name: 'TUTIK QOMARIA, S.Si', shortName: 'Ustd. TUTIK Q', subjectCode: 'MA', subjectName: 'Matematika' },
  { code: '21', name: 'DIANA APRILIA, S.Pd.', shortName: 'Ustd. DIANA', subjectCode: 'MA', subjectName: 'Matematika' },
  { code: '22', name: 'FIFI MAULIDATIL WAHIDAH, S.Pd.', shortName: 'Ustd. FIFI', subjectCode: 'MA', subjectName: 'Matematika' },
  { code: '23', name: 'EMA PRIATINI, S.Pd.', shortName: 'Ustd. EMA', subjectCode: 'PA', subjectName: 'IPA' },
  { code: '24', name: 'ZAINUL ARIFIN, S.Si.', shortName: 'Ust. ZEN IPA', subjectCode: 'PA', subjectName: 'IPA' },
  { code: '25', name: 'ELOK LAILATUS SARIFAH, S.Pd.', shortName: 'Ustd. ELOK', subjectCode: 'PA', subjectName: 'IPA' },
  { code: '26', name: 'SITI MAISYAROH, S.Pd.', shortName: 'Ustd. MAI', subjectCode: 'PA', subjectName: 'IPA' },
  { code: '27', name: 'IDA MUFLIHATI, S.Pd.', shortName: 'Ustd. IDA', subjectCode: 'PS', subjectName: 'IPS' },
  { code: '28', name: 'NING JENNY RAMADHANTY, S.E', shortName: 'Ning Jenny Ramadhanty, S.E', subjectCode: 'PS', subjectName: 'IPS' },
  { code: '29', name: 'TUTIK HIDAYATI, S.Pd.', shortName: 'Ustd. TUTIK H', subjectCode: 'PS', subjectName: 'IPS' },
  { code: '30', name: 'TRI RAHAYU PUJI LESTARI, S.Pd.', shortName: 'Ustd. TRI', subjectCode: 'PS', subjectName: 'IPS' },
  { code: '31', name: 'SYAIFUL HADI, S.Pd.', shortName: 'Ust. S HADI', subjectCode: 'PJ', subjectName: 'Penjaskes' },
  { code: '32', name: 'SULASTRI, ST.', shortName: 'Ustd. SULASTRI', subjectCode: 'PJ', subjectName: 'Penjaskes/Informatika' },
  { code: '33', name: 'SAIFUL HAFFI, S.Pd.', shortName: 'Ust. S HAFFI', subjectCode: 'PJ', subjectName: 'Penjaskes' },
  { code: '34', name: 'SHOLEHUDDIN, S.Pd.I, M.Pd.', shortName: 'Ust. SHOL', subjectCode: 'IP', subjectName: 'Informatika/Prakarya' },
  { code: '35', name: 'SUMARYONO, M.Pd.I.', shortName: 'Ust. SUMARYONO', subjectCode: 'IP', subjectName: 'Informatika/Prakarya' },
  { code: '36', name: 'Umi Kulsum, S.Pd.I', shortName: 'Ustd. UMMI', subjectCode: 'SB', subjectName: 'Seni Budaya' },
  { code: '37', name: 'Gus MOH. IRSYAD SYAMSUDDIN, SH.', shortName: 'Gus Moh. Irsyad Syamsuddin, SH.', subjectCode: 'SB', subjectName: 'Seni Budaya' },
  { code: '38', name: 'IRFAN ADI ANSYAH, S.Pd', shortName: 'Ust. IRFAN', subjectCode: 'SB', subjectName: 'Seni Budaya' },
  { code: '39', name: 'KHOLIS HIDAYATI, S.Hum.', shortName: 'Ustd. KHOLIS', subjectCode: 'BA', subjectName: 'Bahasa Arab' },
  { code: '40', name: 'HIMAMI M.H FIRDAUSIYAH, S.Hum', shortName: 'Himami M.H Firdausiyah, S.Hum', subjectCode: 'BA', subjectName: 'Bahasa Daerah (B. Arab)' },
  { code: '41', name: 'DWI NUR AINI, S.Pd.I', shortName: 'Dwi Nur Aini, S.Pd.I', subjectCode: 'BA', subjectName: 'Bahasa Daerah (B. Arab)' },
  { code: '42', name: 'MARIYATUL KIPTIYAH, S.Ag.', shortName: 'Mariyatul Kiptiyah, S.Ag.', subjectCode: 'IB', subjectName: 'Ibadah Syariah' },
  { code: '43', name: 'MAHMUDAH, S.Pd.I.', shortName: 'Mahmudah, S.Pd.I.', subjectCode: 'IB', subjectName: 'Ibadah Syariah' },
  { code: '44', name: 'HARIANTO, M.Pd.', shortName: 'Ust. HAR', subjectCode: 'IB', subjectName: 'Ibadah Syariah' },
  { code: '45', name: 'ABDUL MUNIR, S.Pd.I.', shortName: 'Abdul Munir, S.Pd.I.', subjectCode: 'IB', subjectName: 'Ibadah Syariah' },
  { code: '46', name: 'BASHIROH', shortName: 'Bashiroh', subjectCode: 'Q1', subjectName: "Al-Qur'an" },
  { code: '47', name: 'Ning SILVIA ATIKA HIDAYATI, S.Pd.', shortName: 'Ning Silvia Atika Hidayati, S.Pd.', subjectCode: 'Q2', subjectName: "Al-Qur'an" },
  { code: '48', name: 'Ning MURIA UYUN SALSABILA', shortName: 'Ning Muria Uyun Salsabila', subjectCode: 'Q3', subjectName: "Al-Qur'an" },
  { code: '49', name: 'HIMAMI DIANA WILADATUS S., S.Pd.I.', shortName: 'Himami Diana Wiladatus S., S.Pd.I.', subjectCode: 'Q4', subjectName: "Al-Qur'an" },
  { code: '50', name: 'YANU RAHMAT PURWANTO, S.Pd', shortName: 'Ust. YANU', subjectCode: 'Q5', subjectName: "Al-Qur'an" },
  { code: '51', name: 'M. FIKRI WAHYU', shortName: 'Ust. FIKRI', subjectCode: 'Q6', subjectName: "Al-Qur'an" },
  { code: '52', name: 'JAMILATUN NISA, S.Sos', shortName: 'BK 1', subjectCode: 'BK1', subjectName: 'Bimbingan Konseling 1' },
  { code: '53', name: 'Guru BK 2', shortName: 'BK 2', subjectCode: 'BK2', subjectName: 'Bimbingan Konseling 2' },
  { code: '54', name: 'M. MASSYKUR AFANDI', shortName: 'Ust. Massykur', subjectCode: 'SF', subjectName: 'Shorrof' },
  { code: '55', name: 'NUR MUHAMMAD ISKANDAR', shortName: 'Ust. Iskandar', subjectCode: 'IM', subjectName: "Imla' Pegon" },
  { code: '56', name: 'AMINULLAH HASAN', shortName: 'Ust. Aminullah', subjectCode: 'MF', subjectName: "Mabadi' Fiqih" },
  { code: '57', name: 'MUJIBUS SHOLIHIN, S.T', shortName: 'Ust. Mujibus', subjectCode: 'WRD', subjectName: 'Word' },
  { code: '58', name: 'KHOLIFATUL IKLIMAH, S.S', shortName: 'Ustd. Kholifatul', subjectCode: 'GLT', subjectName: 'Greeting and Leave Taking' },
  { code: '59', name: 'ABD. JAMIK ANDRIK', shortName: 'Ust. Jamik', subjectCode: 'CH', subjectName: 'Chord' },
  { code: '60', name: 'AMELIA MUDRIKA', shortName: 'Ustd. AMEL', subjectCode: 'PA', subjectName: 'IPA' },
];

export const INITIAL_PIKET: PiketEntry[] = [
  { day: 'SENIN', petugas: 'Moh. Zaenal Arifin / Raudhatul Jannah' },
  { day: 'SELASA', petugas: 'Moh. Zaenal Arifin / Raudhatul Jannah' },
  { day: 'RABU', petugas: 'Yanu Rahmad Purwanto / FAIZZATUN NAJAH' },
  { day: 'KAMIS', petugas: 'Yanu Rahmad Purwanto / FAIZZATUN NAJAH' },
  { day: 'JUMAT', petugas: '—' },
  { day: 'SABTU', petugas: 'ABDULLAH, SH., M.Pd / Raudhatul Jannah' },
  { day: 'MINGGU', petugas: 'ABDULLAH, SH., M.Pd / FAIZZATUN NAJAH' },
];

const CLASS_ORDER: ClassId[] = CLASSES.map((c) => c.id);

function parseRow(rowStr: string): Record<ClassId, ScheduleSlot | null> {
  const tokens = rowStr.trim().split(',').map((t) => t.trim());
  const row = {} as Record<ClassId, ScheduleSlot | null>;
  CLASS_ORDER.forEach((cid, idx) => {
    const token = tokens[idx];
    if (!token || token === '-') {
      row[cid] = null;
    } else {
      const [teacherCode, subjectCode] = token.split('/');
      row[cid] = { teacherCode: teacherCode.padStart(2, '0'), subjectCode };
    }
  });
  return row;
}

function emptyRow(): Record<ClassId, ScheduleSlot | null> {
  const row = {} as Record<ClassId, ScheduleSlot | null>;
  CLASS_ORDER.forEach((cid) => {
    row[cid] = null;
  });
  return row;
}

export function createInitialGrid(): ScheduleGrid {
  return {
    SENIN: {
      1: parseRow('22/MA, 17/BG, 34/IP, 24/PA, 14/BG, 23/PA, 20/MA, 12/BI, 31/PJ, 35/IP, 10/BI, 25/PA, 13/BI, 15/BG, 38/SB, 05/PK, 18/MA, 42/IB, 07/BI, 27/PS, 44/IB, 04/PK, 41/BA, 21/MA, 36/SB'),
      2: parseRow('22/MA, 17/BG, 34/IP, 24/PA, 14/BG, 23/PA, 20/MA, 12/BI, 31/PJ, 35/IP, 10/BI, 25/PA, 13/BI, 15/BG, 38/SB, 05/PK, 18/MA, 42/IB, 07/BI, 27/PS, 44/IB, 04/PK, 41/BA, 21/MA, 36/SB'),
      3: parseRow('06/PK, 22/MA, 40/BA, 36/SB, 41/BA, 14/BG, 12/BI, 26/PA, 03/AI, 31/PJ, 35/IP, 19/MA, 13/BI, 21/MA, 27/PS, 05/PK, 18/MA, 01/AI, 42/IB, 44/IB, 23/PA, 04/PK, 16/BG, 29/PS, 08/BI'),
      4: parseRow('50/Q5, 22/MA, 40/BA, 36/SB, 41/BA, 14/BG, 12/BI, 26/PA, 03/AI, 31/PJ, 35/IP, 19/MA, 13/BI, 05/PK, 27/PS, 18/MA, 05/PK, 07/BI, 42/IB, 44/IB, 23/PA, 51/BK1, 16/BG, 29/PS, 08/BI'),
      5: parseRow('50/Q5, 22/MA, 24/PA, 36/SB, 23/PA, 41/BA, 26/PA, 12/BI, 03/AI, 10/BI, 19/MA, 31/PJ, 30/PS, 13/BI, 05/PK, 18/MA, 15/BG, 07/BI, 14/BG, 20/MA, 27/PS, 42/IB, 16/BG, 08/BI, 29/PS'),
      6: parseRow('36/SB, 06/PK, 24/PA, 22/MA, 23/PA, 41/BA, 26/PA, 12/BI, 03/AI, 10/BI, 19/MA, 31/PJ, 30/PS, 13/BI, 18/MA, 03/AI, 15/BG, 07/BI, 14/BG, 20/MA, 27/PS, 42/IB, 16/BG, 08/BI, 29/PS'),
      7: parseRow('34/IP, 06/PK, 36/SB, 22/MA, 40/BA, 30/PS, 12/BI, 20/MA, 29/PS, 05/PK, 15/BG, 10/BI, 21/MA, 25/PA, 09/BI, 31/PJ, 26/PA, 04/PK, 27/PS, 23/PA, 07/BI, 08/BI, 01/AI, 16/BG, 32/PJ'),
      8: parseRow('34/IP, 06/PK, 36/SB, 22/MA, 40/BA, 30/PS, 12/BI, 20/MA, 29/PS, 05/PK, 15/BG, 10/BI, 21/MA, 25/PA, 09/BI, 31/PJ, 26/PA, 04/PK, 27/PS, 23/PA, 07/BI, 08/BI, 01/AI, 16/BG, 32/PJ'),
    },
    SELASA: {
      1: parseRow('33/PJ, 11/BI, 24/PA, 22/MA, 30/PS, 23/PA, 20/MA, 12/BI, 35/IP, 45/IB, 38/SB, 29/PS, 21/MA, 25/PA, 40/BA, 27/PS, 05/PK, 36/SB, 01/AI, 07/BI, 31/PJ, 08/BI, 32/PJ, 16/BG, 04/PK'),
      2: parseRow('33/PJ, 11/BI, 24/PA, 22/MA, 30/PS, 23/PA, 20/MA, 12/BI, 35/IP, 45/IB, 38/SB, 29/PS, 52/BK1, 25/PA, 40/BA, 27/PS, 05/PK, 36/SB, 01/AI, 07/BI, 31/PJ, 08/BI, 32/PJ, 16/BG, 04/PK'),
      3: parseRow('22/MA, 36/SB, 11/BI, 34/IP, 52/BK1, 30/PS, 20/MA, 02/AI, 17/BG, 03/AI, 31/PJ, 35/IP, 05/PK, 38/SB, 26/PA, 18/MA, 27/PS, 07/BI, 01/AI, 14/BG, 39/BA, 25/PA, 21/MA, 29/PS, 04/PK'),
      4: parseRow('53/BK2, 36/SB, 11/BI, 34/IP, 22/MA, 30/PS, 06/PK, 02/AI, 17/BG, 03/AI, 31/PJ, 35/IP, 05/PK, 38/SB, 26/PA, 18/MA, 27/PS, 07/BI, 04/PK, 14/BG, 39/BA, 25/PA, 51/BK1, 29/PS, 21/MA'),
      5: parseRow('22/MA, 40/BA, 17/BG, 11/BI, 32/PJ, 12/BI, 26/PA, 02/AI, 10/BI, 03/AI, 53/BK2, 39/BA, 30/PS, 52/BK1, 18/MA, 41/BA, 43/IB, 14/BG, 04/PK, 07/BI, 27/PS, 16/BG, 08/BI, 25/PA, 29/PS'),
      6: parseRow('22/MA, 40/BA, 17/BG, 11/BI, 32/PJ, 12/BI, 26/PA, 20/MA, 10/BI, 52/BK1, 19/MA, 39/BA, 30/PS, 03/AI, 18/MA, 41/BA, 43/IB, 14/BG, 04/PK, 07/BI, 27/PS, 16/BG, 08/BI, 25/PA, 29/PS'),
      7: parseRow('17/BG, 24/PA, 22/MA, 44/IB, 32/PJ, 14/BG, 06/PK, 20/MA, 39/BA, 10/BI, 19/MA, 38/SB, 43/IB, 03/AI, 05/PK, 26/PA, 09/BI, 23/PA, 07/BI, 50/Q5, 04/PK, 01/AI, 29/PS, 21/MA, 16/BG'),
      8: parseRow('17/BG, 24/PA, 22/MA, 44/IB, 32/PJ, 14/BG, 06/PK, 20/MA, 39/BA, 10/BI, 19/MA, 38/SB, 43/IB, 03/AI, 05/PK, 26/PA, 09/BI, 23/PA, 07/BI, 50/Q5, 52/BK2, 01/AI, 29/PS, 21/MA, 16/BG'),
    },
    RABU: {
      1: parseRow('11/BI, 33/PJ, 22/MA, 17/BG, 23/PA, 32/PJ, 12/BI, 06/PK, 10/BI, 05/PK, 60/PA, 24/PA, 38/SB, 35/IP, 09/BI, 27/PS, 31/PJ, 07/BI, 39/BA, 01/AI, 14/BG, 08/BI, 21/MA, 36/SB, 42/IB'),
      2: parseRow('11/BI, 33/PJ, 22/MA, 17/BG, 23/PA, 32/PJ, 12/BI, 06/PK, 10/BI, 05/PK, 60/PA, 24/PA, 38/SB, 35/IP, 09/BI, 27/PS, 31/PJ, 07/BI, 39/BA, 01/AI, 14/BG, 08/BI, 21/MA, 36/SB, 42/IB'),
      3: parseRow('38/SB, 36/SB, 11/BI, 24/PA, 14/BG, 32/PJ, 02/AI, 17/BG, 60/PA, 39/BA, 29/PS, 44/IB, 32/PJ, 40/BA, 49/Q4, 35/IP, 27/PS, 23/PA, 52/BK2, 01/AI, 07/BI, 21/MA, 08/BI, 42/IB, 47/Q2'),
      4: parseRow('38/SB, 52/BK2, 11/BI, 24/PA, 14/BG, 32/PJ, 02/AI, 17/BG, 60/PA, 39/BA, 29/PS, 44/IB, 32/PJ, 40/BA, 49/Q4, 35/IP, 27/PS, 23/PA, 20/MA, 04/PK, 07/BI, 21/MA, 08/BI, 42/IB, 47/Q2'),
      5: parseRow('24/PA, 38/SB, 17/BG, 40/BA, 30/PS, 51/Q6, 48/Q3, 28/PS, 19/MA, 10/BI, 39/BA, 03/AI, 25/PA, 43/IB, 32/PJ, 15/BG, 41/BA, 20/MA, 36/SB, 27/PS, 01/AI, 21/MA, 42/IB, 47/Q2, 08/BI'),
      6: parseRow('24/PA, 38/SB, 17/BG, 40/BA, 30/PS, 22/MA, 48/Q3, 28/PS, 19/MA, 10/BI, 39/BA, 03/AI, 25/PA, 43/IB, 32/PJ, 15/BG, 41/BA, 20/MA, 36/SB, 27/PS, 01/AI, 29/PS, 42/IB, 47/Q2, 08/BI'),
      7: parseRow('30/PS, 24/PA, 38/SB, 11/BI, 06/PK, 22/MA, 28/PS, 32/PJ, 17/BG, 05/PK, 60/PA, 53/BK2, 03/AI, 13/BI, 43/IB, 15/BG, 18/MA, 20/MA, 27/PS, 34/IP, 01/AI, 29/PS, 25/PA, 08/BI, 16/BG'),
      8: parseRow('30/PS, 24/PA, 38/SB, 11/BI, 06/PK, 22/MA, 28/PS, 32/PJ, 17/BG, 19/MA, 60/PA, 05/PK, 03/AI, 13/BI, 43/IB, 15/BG, 52/BK2, 20/MA, 27/PS, 34/IP, 20/MA, 01/AI, 25/PA, 08/BI, 16/BG'),
    },
    KAMIS: {
      1: parseRow('36/AI, 30/PS, 22/MA, 38/SB, 14/BG, 41/IB, 02/AI, 17/BG, 60/PA, 16/BG, 10/BI, 19/MA, 25/PA, 32/PJ, 15/BG, 09/BI, 18/MA, 27/PS, 07/BI, 31/PJ, 20/MA, 35/IP, 21/MA, 04/PK, 08/BI'),
      2: parseRow('36/AI, 30/PS, 53/BK2, 38/SB, 14/BG, 52/BK1, 02/AI, 17/BG, 60/PA, 16/BG, 10/BI, 19/MA, 25/PA, 32/PJ, 15/BG, 09/BI, 18/MA, 27/PS, 07/BI, 31/PJ, 20/MA, 35/IP, 21/MA, 04/PK, 08/BI'),
      3: parseRow('06/PK, 11/BI, 30/PS, 17/BG, 22/MA, 38/SB, 31/PJ, 28/PS, 05/PK, 19/MA, 03/AI, 10/BI, 32/PJ, 16/BG, 18/MA, 15/BG, 09/BI, 01/AI, 20/MA, 53/BK2, 04/PK, 36/SB, 47/Q2, 52/Q2, 35/IP'),
      4: parseRow('06/PK, 11/BI, 30/PS, 17/BG, 22/MA, 38/SB, 31/PJ, 28/PS, 05/PK, 19/MA, 03/AI, 10/BI, 32/PJ, 16/BG, 18/MA, 15/BG, 09/BI, 01/AI, 20/MA, 07/BI, 04/PK, 36/SB, 47/Q2, 21/MA, 35/IP'),
      5: parseRow('17/BG, 22/MA, 36/BI, 11/BI, 38/SB, 48/Q3, 28/PS, 40/BA, 10/BI, 29/PS, 46/Q1, 05/PK, 30/PS, 21/MA, 09/BI, 18/MA, 15/BG, 27/PS, 34/IP, 07/BI, 14/BG, 47/Q2, 25/PA, 04/PK, 16/BG'),
      6: parseRow('17/BG, 22/MA, 06/PK, 11/BI, 38/SB, 48/Q3, 28/PS, 40/BA, 10/BI, 29/PS, 46/Q1, 05/PK, 30/PS, 21/MA, 09/BI, 18/MA, 15/BG, 27/PS, 34/IP, 20/MA, 14/BG, 47/Q2, 25/PA, 01/AI, 16/BG'),
      7: parseRow('11/BI, 17/BG, 51/Q6, 30/PS, 12/BI, 06/PK, 14/BG, 48/Q3, 38/SB, 46/Q1, 05/PK, 29/PS, 03/AI, 27/PS, 26/PA, 09/BI, 02/AI, 34/IP, 23/PA, 04/PK, 07/BI, 16/BG, 08/BI, 01/AI, 25/PA'),
      8: parseRow('11/BI, 17/BG, 51/Q6, 30/PS, 12/BI, 06/PK, 14/BG, 48/Q3, 38/SB, 46/Q1, 03/AI, 29/PS, 05/PK, 27/PS, 26/PA, 09/BI, 02/AI, 34/IP, 23/PA, 04/PK, 07/BI, 16/BG, 08/BI, 01/AI, 25/PA'),
    },
    JUMAT: {
      1: emptyRow(),
      2: emptyRow(),
      3: emptyRow(),
      4: emptyRow(),
      5: emptyRow(),
      6: emptyRow(),
      7: emptyRow(),
      8: emptyRow(),
    },
    SABTU: {
      1: parseRow('30/PS, 51/Q6, 06/PK, 33/PJ, 12/BI, 02/AI, 41/IB, 26/PA, 53/BK2, 16/BG, 05/PK, 10/BI, 15/BG, 27/PS, 09/BI, 38/SB, 49/Q4, 31/PJ, 20/MA, 36/SB, 34/IP, 29/PS, 04/PK, 32/PJ, 21/MA'),
      2: parseRow('30/PS, 51/Q6, 06/PK, 33/PJ, 12/BI, 02/AI, 41/IB, 26/PA, 19/MA, 16/BG, 05/PK, 10/BI, 15/BG, 27/PS, 09/BI, 38/SB, 49/Q4, 31/PJ, 20/MA, 36/SB, 34/IP, 29/PS, 04/PK, 32/PJ, 52/BK1'),
      3: parseRow('44/IB, 30/PS, 33/PJ, 06/PK, 22/MA, 02/AI, 38/SB, 12/BI, 29/PS, 60/PA, 10/BI, 15/BG, 40/BA, 49/Q4, 27/PS, 09/BI, 31/PJ, 50/Q5, 14/BG, 23/PA, 20/MA, 32/PJ, 04/PK, 35/IP, 21/MA'),
      4: parseRow('44/IB, 30/PS, 33/PJ, 53/BK2, 22/MA, 06/PK, 38/SB, 12/BI, 29/PS, 60/PA, 10/BI, 15/BG, 40/BA, 49/Q4, 27/PS, 09/BI, 31/PJ, 50/Q5, 14/BG, 23/PA, 20/MA, 32/PJ, 01/AI, 35/IP, 21/MA'),
      5: emptyRow(),
      6: emptyRow(),
      7: emptyRow(),
      8: emptyRow(),
    },
    MINGGU: {
      1: parseRow('11/BI, 44/IB, 30/PS, 06/PK, 02/AI, 22/MA, 40/BA, 31/PJ, 45/IB, 60/PA, 29/PS, 19/MA, 21/MA, 15/BG, 52/BK1, 18/MA, 38/SB, 14/BG, 50/Q5, 39/BA, 23/PA, 16/BG, 35/IP, 25/PA, 01/AI'),
      2: parseRow('11/BI, 44/IB, 30/PS, 06/PK, 02/AI, 22/MA, 40/BA, 31/PJ, 45/IB, 60/PA, 29/PS, 19/MA, 21/MA, 15/BG, 38/AI, 18/MA, 38/SB, 14/BG, 50/Q5, 39/BA, 23/PA, 16/BG, 35/IP, 25/PA, 01/AI'),
      3: parseRow('24/PA, 11/BI, 44/IB, 30/PS, 02/AI, 12/BI, 32/PJ, 06/PK, 19/MA, 38/SB, 15/BG, 10/BI, 35/IP, 05/PK, 03/AI, 43/IB, 09/BI, 20/MA, 31/PJ, 14/BG, 36/SB, 25/PA, 29/PS, 41/BA, 01/AI'),
      4: parseRow('24/PA, 11/BI, 44/IB, 30/PS, 06/PK, 12/BI, 32/PJ, 52/BK1, 52/BK1, 38/SB, 15/BG, 10/BI, 35/IP, 05/PK, 03/AI, 43/IB, 09/BI, 20/MA, 31/PJ, 14/BG, 36/SB, 25/PA, 29/PS, 41/BA, 21/MA'),
      5: parseRow('40/BA, 34/IP, 11/BI, 51/Q6, 12/BI, 48/Q3, 14/BG, 38/SB, 46/Q1, 29/PS, 44/IB, 15/BG, 49/Q4, 21/MA, 35/IP, 03/AI, 18/MA, 39/BA, 23/PA, 20/MA, 50/Q5, 41/BA, 36/SB, 08/BI, 25/PA'),
      6: parseRow('40/BA, 34/IP, 11/BI, 51/Q6, 12/BI, 48/Q3, 14/BG, 38/SB, 46/Q1, 29/PS, 44/IB, 15/BG, 49/Q4, 21/MA, 35/IP, 03/AI, 52/BK1, 39/BA, 23/PA, 20/MA, 50/Q5, 41/BA, 36/SB, 08/BI, 25/PA'),
      7: emptyRow(),
      8: emptyRow(),
    },
  };
}

export function computeInitialTargetClassWorkloads(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  holidays?: DayName[]
): Record<string, Record<ClassId, number>> {
  const matrix: Record<string, Record<ClassId, number>> = {};
  const makeEmpty = (): Record<ClassId, number> => {
    const rec: Record<ClassId, number> = {};
    for (const c of classes) rec[c.id] = 0;
    return rec;
  };

  for (const t of teachers) {
    matrix[t.code] = makeEmpty();
  }

  for (const day of getActiveDays(holidays)) {
    for (const period of ACTIVE_PERIODS) {
      const row = grid[day]?.[period];
      if (!row) continue;
      for (const cls of classes) {
        const slot = row[cls.id];
        if (slot?.teacherCode) {
          if (!matrix[slot.teacherCode]) matrix[slot.teacherCode] = makeEmpty();
          matrix[slot.teacherCode][cls.id] = (matrix[slot.teacherCode][cls.id] ?? 0) + 1;
        }
      }
    }
  }
  return matrix;
}

export function sumTeacherClassWorkloads(
  byClass: Record<ClassId, number> | undefined,
  classes: ClassInfo[]
): number {
  if (!byClass) return 0;
  return classes.reduce((sum, cls) => sum + (Number(byClass[cls.id]) || 0), 0);
}

export function computeInitialTargetWorkloads(
  grid: ScheduleGrid,
  teachers: Teacher[],
  classes: ClassInfo[],
  holidays?: DayName[]
): Record<string, number> {
  const byClass = computeInitialTargetClassWorkloads(grid, teachers, classes, holidays);
  const totals: Record<string, number> = {};
  for (const t of teachers) {
    totals[t.code] = sumTeacherClassWorkloads(byClass[t.code], classes);
  }
  return totals;
}

export function computeInitialClassLearningHours(
  grid: ScheduleGrid,
  classes: ClassInfo[],
  holidays?: DayName[]
): Record<ClassId, number> {
  const result: Record<ClassId, number> = {};
  const activeDays = getActiveDays(holidays);
  for (const cls of classes) {
    let count = 0;
    for (const day of activeDays) {
      for (const period of ACTIVE_PERIODS) {
        if (grid[day]?.[period]?.[cls.id]) count += 1;
      }
    }
    result[cls.id] = count > 0 ? count : 42;
  }
  return result;
}

export function ensureScheduleStateDefaults(raw: Partial<ScheduleState>): ScheduleState {
  const base = createInitialScheduleState();
  const classes = Array.isArray(raw.classes) && raw.classes.length > 0 ? raw.classes : base.classes;
  const subjects =
    Array.isArray(raw.subjects) && raw.subjects.length > 0 ? raw.subjects : base.subjects;
  const teachers =
    Array.isArray(raw.teachers) && raw.teachers.length > 0 ? raw.teachers : base.teachers;

  const holidays: DayName[] = Array.isArray(raw.holidays)
    ? Array.from(new Set(raw.holidays.filter((d): d is DayName => DAYS.includes(d))))
    : [...DEFAULT_HOLIDAYS];

  const rawGrid = raw.grid ?? base.grid;
  const grid = {} as ScheduleGrid;
  for (const day of DAYS) {
    grid[day] = rawGrid[day] ? { ...rawGrid[day] } : { ...base.grid[day] };
  }

  const seededClassWorkloads = computeInitialTargetClassWorkloads(grid, teachers, classes, holidays);
  const targetClassWorkloads: Record<string, Record<ClassId, number>> = {};

  for (const t of teachers) {
    const existingRow = raw.targetClassWorkloads?.[t.code];
    const row: Record<ClassId, number> = {};
    for (const c of classes) {
      if (existingRow && typeof existingRow[c.id] === 'number') {
        row[c.id] = existingRow[c.id];
      } else {
        row[c.id] = seededClassWorkloads[t.code]?.[c.id] ?? 0;
      }
    }
    targetClassWorkloads[t.code] = row;
  }

  const targetWorkloads: Record<string, number> = {};
  for (const t of teachers) {
    targetWorkloads[t.code] = sumTeacherClassWorkloads(targetClassWorkloads[t.code], classes);
  }

  const seededLearningHours = computeInitialClassLearningHours(grid, classes, holidays);
  const targetClassLearningHours: Record<ClassId, number> = {};
  for (const c of classes) {
    targetClassLearningHours[c.id] =
      raw.targetClassLearningHours && typeof raw.targetClassLearningHours[c.id] === 'number'
        ? raw.targetClassLearningHours[c.id]
        : seededLearningHours[c.id] ?? 42;
  }

  const defaultDailyTimeSlots = createDefaultDailyTimeSlots();
  const dailyTimeSlots = {} as DailyScheduleConfig;
  for (const day of DAYS) {
    const rawDaySlots = raw.dailyTimeSlots?.[day];
    dailyTimeSlots[day] =
      Array.isArray(rawDaySlots) && rawDaySlots.length > 0
        ? normalizeDayTimeSlots(day, rawDaySlots)
        : defaultDailyTimeSlots[day];
  }

  const rawPiket = Array.isArray(raw.piket) ? raw.piket : base.piket;
  const piket: PiketEntry[] = DAYS.map((day) => {
    const found = rawPiket.find((p) => p.day === day);
    const defaultFound = base.piket.find((p) => p.day === day);
    const petugas = found ? getPiketDisplayText(found) : defaultFound?.petugas ?? '';
    return { day, petugas };
  });

  const teacherCodeSet = new Set(teachers.map((t) => t.code));
  const lockedTeacherCodes = Array.from(
    new Set(
      (Array.isArray(raw.lockedTeacherCodes) ? raw.lockedTeacherCodes : []).filter(
        (code): code is string => typeof code === 'string' && teacherCodeSet.has(code)
      )
    )
  ).sort((a, b) => a.localeCompare(b));

  const rawAttendance =
    raw.teacherAttendance && typeof raw.teacherAttendance === 'object' ? raw.teacherAttendance : {};

  return {
    ...base,
    ...raw,
    schoolName: typeof raw.schoolName === 'string' && raw.schoolName.trim() ? raw.schoolName : base.schoolName,
    schoolAddress:
      typeof raw.schoolAddress === 'string' && raw.schoolAddress.trim()
        ? raw.schoolAddress
        : base.schoolAddress,
    schoolLogo: typeof raw.schoolLogo === 'string' && raw.schoolLogo.trim() ? raw.schoolLogo : undefined,
    semester: typeof raw.semester === 'string' && raw.semester.trim() ? raw.semester : base.semester,
    academicYear:
      typeof raw.academicYear === 'string' && raw.academicYear.trim()
        ? raw.academicYear
        : base.academicYear,
    holidays,
    classes,
    subjects,
    teachers,
    dailyTimeSlots,
    piket,
    grid,
    targetClassWorkloads,
    targetWorkloads,
    targetClassLearningHours,
    teacherDayRequests: Array.isArray(raw.teacherDayRequests) ? raw.teacherDayRequests : [],
    lockedTeacherCodes,
    teacherAttendance: rawAttendance,
  };
}

export function createInitialScheduleState(): ScheduleState {
  const grid = createInitialGrid();
  const teachers = INITIAL_TEACHERS;
  const classes = CLASSES;
  const holidays = [...DEFAULT_HOLIDAYS];
  const dailyTimeSlots = createDefaultDailyTimeSlots();
  const targetClassWorkloads = computeInitialTargetClassWorkloads(grid, teachers, classes, holidays);
  const targetWorkloads: Record<string, number> = {};
  for (const t of teachers) {
    targetWorkloads[t.code] = sumTeacherClassWorkloads(targetClassWorkloads[t.code], classes);
  }
  const targetClassLearningHours = computeInitialClassLearningHours(grid, classes, holidays);
  return {
    schoolName: 'SMP ZAINUL HASAN 1 GENGGONG',
    schoolAddress: 'Jl. Raya Condong KM 03 Pajarakan, Probolinggo Jawa Timur PO.BOX. 05. Kode Pos 67281',
    semester: 'SEMESTER GANJIL',
    academicYear: '2026-2027',
    version: 1,
    lastSyncedAt: new Date().toISOString(),
    holidays,
    classes,
    subjects: INITIAL_SUBJECTS,
    teachers,
    dailyTimeSlots,
    targetWorkloads,
    targetClassWorkloads,
    targetClassLearningHours,
    teacherDayRequests: [],
    lockedTeacherCodes: [],
    teacherAttendance: {},
    piket: INITIAL_PIKET,
    grid,
    alerts: [
      {
        id: 'alert-welcome',
        title: 'Sinkronisasi Jadwal Aktif',
        message: 'Seluruh perubahan pada Jadwal Induk, Kartu Guru, dan Rekap Beban Mengajar saling terhubung secara real-time.',
        sender: 'Kurikulum SMP ZAHA 1',
        createdAt: new Date().toISOString(),
        priority: 'normal',
      },
    ],
    activityLog: [
      {
        id: 'act-init',
        action: 'Inisialisasi Sistem',
        detail: 'Dataset jadwal SMP Zainul Hasan 1 Genggong (25 kelas, 61 guru) siap disinkronkan.',
        userName: 'Sistem Kurikulum',
        timestamp: new Date().toISOString(),
      },
    ],
  };
}
