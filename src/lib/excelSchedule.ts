import * as XLSX from 'xlsx';
import {
  DAY_LABELS,
  DAYS,
  getActiveDays,
  getPiketDisplayText,
  inferSlotType,
} from '../shared/seedData';
import {
  getAllActivePbmPeriods,
  getDaySlots,
  getSlotDisplayName,
} from '../shared/scheduleUtils';
import type {
  BulkSlotChange,
  ClassId,
  ClassInfo,
  DayName,
  ScheduleState,
  SubjectItem,
  Teacher,
} from '../shared/types';

export function exportScheduleToExcel(state: ScheduleState): void {
  const wb = XLSX.utils.book_new();
  const activeDays = getActiveDays(state.holidays);

  // Sheet 1: Jadwal Induk (mengikuti hari aktif sekolah; baris atas = kode guru, baris bawah = kode mapel)
  const headerRow = ['HARI', 'JAM', 'WAKTU', ...state.classes.map((c) => c.id)];
  const rows: (string | number)[][] = [headerRow];
  const merges: XLSX.Range[] = [];
  const teacherCodeRowIndices: number[] = [];

  for (const day of activeDays) {
    const daySlots = getDaySlots(day, state.dailyTimeSlots);
    const dayStartRow = rows.length;

    for (const pSlot of daySlots) {
      const slotType = inferSlotType(pSlot);
      if (slotType === 'ceremony') {
        const bannerRowIdx = rows.length;
        rows.push([
          day,
          pSlot.label || 0,
          pSlot.time,
          getSlotDisplayName(pSlot, day).toUpperCase(),
          ...Array<string>(Math.max(0, state.classes.length - 1)).fill(''),
        ]);
        if (state.classes.length > 1) {
          merges.push({
            s: { r: bannerRowIdx, c: 3 },
            e: { r: bannerRowIdx, c: 3 + state.classes.length - 1 },
          });
        }
        continue;
      }
      if (slotType === 'break' || slotType === 'prayer') {
        const bannerRowIdx = rows.length;
        rows.push([
          day,
          pSlot.label || (slotType === 'prayer' ? 'SHL' : 'IST'),
          pSlot.time,
          getSlotDisplayName(pSlot, day).toUpperCase(),
          ...Array<string>(Math.max(0, state.classes.length - 1)).fill(''),
        ]);
        if (state.classes.length > 1) {
          merges.push({
            s: { r: bannerRowIdx, c: 3 },
            e: { r: bannerRowIdx, c: 3 + state.classes.length - 1 },
          });
        }
        continue;
      }

      const periodRow = state.grid[day]?.[pSlot.period];
      const topRowIdx = rows.length;
      const bottomRowIdx = topRowIdx + 1;

      const teacherCells = state.classes.map((cls) => periodRow?.[cls.id]?.teacherCode ?? '');
      const subjectCells = state.classes.map((cls) => periodRow?.[cls.id]?.subjectCode ?? '');

      rows.push([day, pSlot.period, pSlot.time, ...teacherCells]);
      rows.push(['', '', '', ...subjectCells]);
      teacherCodeRowIndices.push(topRowIdx);

      // Merge JAM dan WAKTU secara vertikal untuk pasangan baris guru & mapel
      merges.push({ s: { r: topRowIdx, c: 1 }, e: { r: bottomRowIdx, c: 1 } });
      merges.push({ s: { r: topRowIdx, c: 2 }, e: { r: bottomRowIdx, c: 2 } });
    }

    const dayEndRow = rows.length - 1;
    if (dayEndRow > dayStartRow) {
      merges.push({ s: { r: dayStartRow, c: 0 }, e: { r: dayEndRow, c: 0 } });
    }
  }

  const wsMatrix = XLSX.utils.aoa_to_sheet(rows);
  if (merges.length > 0) {
    wsMatrix['!merges'] = merges;
  }
  wsMatrix['!cols'] = [
    { wch: 11 },
    { wch: 6 },
    { wch: 15 },
    ...state.classes.map(() => ({ wch: 8 })),
  ];
  for (const rIdx of teacherCodeRowIndices) {
    for (let c = 0; c < state.classes.length; c++) {
      const addr = XLSX.utils.encode_cell({ r: rIdx, c: 3 + c });
      const cell = wsMatrix[addr];
      if (cell) {
        cell.t = 's';
        cell.z = '@';
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Jadwal Induk');

  // Sheet 2: Guru & Mapel
  const teacherHeader = [
    'KODE GURU',
    'NAMA GURU',
    'NAMA PENDEK',
    'KODE MAPEL',
    'MATA PELAJARAN',
    'TARGET JML',
  ];
  const teacherRows = [
    teacherHeader,
    ...state.teachers.map((t) => [
      t.code,
      t.name,
      t.shortName,
      t.subjectCode,
      t.subjectName,
      state.targetWorkloads[t.code] ?? 0,
    ]),
  ];
  const wsTeachers = XLSX.utils.aoa_to_sheet(teacherRows);
  XLSX.utils.book_append_sheet(wb, wsTeachers, 'Guru & Mapel');

  // Sheet 3: Daftar Kelas (tanpa pemisahan Putra/Putri)
  const classHeader = ['ID KELAS', 'ROMAN', 'JENJANG', 'ROMBEL'];
  const classRows = [
    classHeader,
    ...state.classes.map((c) => [c.id, c.roman, c.grade, c.section]),
  ];
  const wsClasses = XLSX.utils.aoa_to_sheet(classRows);
  XLSX.utils.book_append_sheet(wb, wsClasses, 'Daftar Kelas');

  // Sheet 4: Guru Piket & Hari Sekolah (7 Hari)
  const holidaySet = new Set(state.holidays ?? []);
  const piketHeader = ['HARI', 'GURU PIKET', 'STATUS HARI'];
  const piketRows = [
    piketHeader,
    ...DAYS.map((d) => {
      const p = state.piket.find((item) => item.day === d);
      return [
        DAY_LABELS[d],
        getPiketDisplayText(p) || '-',
        holidaySet.has(d) ? 'Libur Sekolah' : 'Aktif KBM',
      ];
    }),
  ];
  const wsPiket = XLSX.utils.aoa_to_sheet(piketRows);
  XLSX.utils.book_append_sheet(wb, wsPiket, 'Guru Piket');

  XLSX.writeFile(wb, `Jadwal_Induk_SMP_ZAHA1_${state.academicYear}.xlsx`);
}

export function exportTeachersToExcel(state: ScheduleState): void {
  const wb = XLSX.utils.book_new();
  const header = [
    'KODE GURU',
    'NAMA GURU',
    'NAMA PENDEK',
    'KODE MAPEL',
    'MATA PELAJARAN',
    'TARGET JML',
  ];
  const sortedTeachers = [...state.teachers].sort((a, b) => a.code.localeCompare(b.code));
  const rows = [
    header,
    ...sortedTeachers.map((t) => [
      t.code,
      t.name,
      t.shortName,
      t.subjectCode,
      t.subjectName,
      state.targetWorkloads[t.code] ?? 0,
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data Guru');
  XLSX.writeFile(wb, `Data_Guru_${state.academicYear}.xlsx`);
}

function normalizeTeacherCode(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (!clean) return '';
  if (/^\d+$/.test(clean) && clean.length === 1) {
    return clean.padStart(2, '0');
  }
  return clean;
}

export async function parseTeachersFromExcel(
  file: File,
  state: ScheduleState
): Promise<{
  teachers: Teacher[];
  subjectsToAdd: SubjectItem[];
  workloadTotals: Record<string, number>;
  matchedRows: number;
  skippedRows: number;
}> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('guru')) ?? wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Sheet data guru tidak ditemukan pada file Excel.');
  }

  const aoa = XLSX.utils.sheet_to_json<(string | number | undefined)[]>(sheet, {
    header: 1,
    defval: '',
  });
  if (aoa.length < 2) {
    throw new Error('File Excel kosong atau tidak memiliki baris data guru.');
  }

  let headerIdx = 0;
  let foundHeader = false;
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    const rowUpper = aoa[i].map((c) => String(c ?? '').trim().toUpperCase());
    const hasCode = rowUpper.some((h) => h.includes('KODE'));
    const hasName = rowUpper.some((h) => h.includes('NAMA'));
    if (hasCode && hasName) {
      headerIdx = i;
      foundHeader = true;
      break;
    }
  }
  if (!foundHeader) {
    throw new Error('Header kolom "KODE GURU" dan "NAMA GURU" tidak ditemukan pada Excel.');
  }

  const headers = aoa[headerIdx].map((c) => String(c ?? '').trim().toUpperCase());
  const codeCol = headers.findIndex((h) => h === 'KODE GURU' || h === 'KODE');
  const nameCol = headers.findIndex((h) => h === 'NAMA GURU' || h === 'NAMA');
  const shortCol = headers.findIndex((h) => h === 'NAMA PENDEK' || h === 'PANGGILAN');
  const subjCodeCol = headers.findIndex((h) => h === 'KODE MAPEL' || h === 'MAPEL KODE');
  const subjNameCol = headers.findIndex(
    (h) => h === 'MATA PELAJARAN' || h === 'MAPEL' || h === 'NAMA MAPEL'
  );
  const targetCol = headers.findIndex(
    (h) => h === 'TARGET JML' || h === 'TARGET' || h === 'BEBAN'
  );

  if (codeCol === -1 || nameCol === -1) {
    throw new Error('Kolom KODE GURU dan NAMA GURU wajib ada pada baris header Excel.');
  }

  const existingSubjectMap = new Map(state.subjects.map((s) => [s.code.toUpperCase(), s]));
  const existingTeacherMap = new Map(state.teachers.map((t) => [t.code.toUpperCase(), t]));
  const subjectsToAddMap = new Map<string, SubjectItem>();
  const teachersMap = new Map<string, Teacher>();
  const workloadTotals: Record<string, number> = {};

  let matchedRows = 0;
  let skippedRows = 0;

  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.length === 0) continue;

    const code = normalizeTeacherCode(String(row[codeCol] ?? ''));
    const name = String(row[nameCol] ?? '').trim();
    if (!code || !name) {
      skippedRows += 1;
      continue;
    }

    const prevTeacher = existingTeacherMap.get(code);
    const rawShort = shortCol >= 0 ? String(row[shortCol] ?? '').trim() : '';
    const shortName = rawShort || prevTeacher?.shortName || name.split(',')[0].trim();

    const rawSubjCode =
      subjCodeCol >= 0 ? String(row[subjCodeCol] ?? '').trim().toUpperCase() : '';
    const subjectCode = rawSubjCode || prevTeacher?.subjectCode || '-';
    const rawSubjName = subjNameCol >= 0 ? String(row[subjNameCol] ?? '').trim() : '';
    const matchedSubj = existingSubjectMap.get(subjectCode);
    const subjectName =
      rawSubjName || matchedSubj?.name || prevTeacher?.subjectName || subjectCode;

    if (subjectCode !== '-' && !matchedSubj && !subjectsToAddMap.has(subjectCode)) {
      subjectsToAddMap.set(subjectCode, {
        code: subjectCode,
        name: subjectName,
      });
    }

    teachersMap.set(code, {
      code,
      name,
      shortName,
      subjectCode,
      subjectName,
    });

    if (targetCol >= 0) {
      const rawTarget = String(row[targetCol] ?? '').trim();
      if (rawTarget !== '') {
        const num = Number(rawTarget);
        if (Number.isFinite(num) && num >= 0) {
          workloadTotals[code] = Math.floor(num);
        }
      }
    }

    matchedRows += 1;
  }

  if (matchedRows === 0) {
    throw new Error('Tidak ada baris guru yang valid ditemukan pada file Excel.');
  }

  return {
    teachers: Array.from(teachersMap.values()),
    subjectsToAdd: Array.from(subjectsToAddMap.values()),
    workloadTotals,
    matchedRows,
    skippedRows,
  };
}

function buildClassLookup(classes: ClassInfo[]): Map<string, ClassId> {
  const map = new Map<string, ClassId>();
  for (const c of classes) {
    const idUpper = c.id.toUpperCase();
    const romanUpper = c.roman.toUpperCase();
    const gradeSec = `${c.grade}${c.section}`.toUpperCase();
    const gradeDash = `${c.grade}-${c.section}`.toUpperCase();
    const gradeSpace = `${c.grade} ${c.section}`.toUpperCase();
    map.set(idUpper, c.id);
    map.set(romanUpper, c.id);
    map.set(gradeSec, c.id);
    map.set(gradeDash, c.id);
    map.set(gradeSpace, c.id);
    map.set(`KELAS ${idUpper}`, c.id);
    map.set(`KELAS ${gradeDash}`, c.id);
  }
  return map;
}

export function exportWorkloadsToExcel(state: ScheduleState): void {
  const wb = XLSX.utils.book_new();
  const sortedClasses = [...state.classes].sort((a, b) => {
    if (a.grade !== b.grade) return a.grade - b.grade;
    return a.section.localeCompare(b.section);
  });
  const sortedTeachers = [...state.teachers].sort((a, b) => a.code.localeCompare(b.code));

  const header = [
    'KODE GURU',
    'NAMA GURU',
    'KODE MAPEL',
    'MATA PELAJARAN',
    ...sortedClasses.map((c) => c.id),
    'JML',
  ];

  const rows: (string | number)[][] = [header];
  for (const t of sortedTeachers) {
    const classTargets = state.targetClassWorkloads[t.code] ?? {};
    let rowSum = 0;
    const perClassValues = sortedClasses.map((c) => {
      const val = Math.max(0, Math.floor(Number(classTargets[c.id]) || 0));
      rowSum += val;
      return val;
    });
    rows.push([t.code, t.name, t.subjectCode, t.subjectName, ...perClassValues, rowSum]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Beban Mengajar');
  XLSX.writeFile(wb, `Beban_Mengajar_${state.academicYear}.xlsx`);
}

export async function parseWorkloadsFromExcel(
  file: File,
  state: ScheduleState
): Promise<{
  workloadsByTeacher: Record<string, Record<ClassId, number>>;
  matchedTeachers: number;
  matchedCells: number;
  classColumnsCount: number;
  skippedRows: number;
}> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => {
      const lower = n.toLowerCase();
      return lower.includes('beban') || lower.includes('jml') || lower.includes('workload');
    }) ?? wb.SheetNames[0];

  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Sheet beban mengajar tidak ditemukan pada file Excel.');
  }

  const aoa = XLSX.utils.sheet_to_json<(string | number | undefined)[]>(sheet, {
    header: 1,
    defval: '',
  });
  if (aoa.length < 2) {
    throw new Error('File Excel kosong atau tidak memiliki baris data beban mengajar.');
  }

  const classLookup = buildClassLookup(state.classes);
  let headerIdx = -1;
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    const rowUpper = aoa[i].map((c) => String(c ?? '').trim().toUpperCase());
    const hasCodeOrName = rowUpper.some(
      (h) => h === 'KODE' || h === 'KODE GURU' || h === 'NAMA' || h === 'NAMA GURU'
    );
    const hasClassCol = rowUpper.some((h) => classLookup.has(h) || /^KELAS\s*[789]$/.test(h));
    if (hasCodeOrName || hasClassCol) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Header kolom "KODE GURU" dan kolom kelas (misal: 7A, 7B, dst.) tidak ditemukan.'
    );
  }

  const headerRow = aoa[headerIdx].map((c) => String(c ?? '').trim().toUpperCase());
  const nextRow = (aoa[headerIdx + 1] ?? []).map((c) => String(c ?? '').trim().toUpperCase());

  const codeCol = headerRow.findIndex((h) => h === 'KODE GURU' || h === 'KODE');
  const nameCol = headerRow.findIndex((h) => h === 'NAMA GURU' || h === 'NAMA');

  if (codeCol === -1 && nameCol === -1) {
    throw new Error('Kolom KODE GURU atau NAMA GURU wajib ada pada baris header Excel.');
  }

  // Detect class columns (supports both single header row "7A" and 2-row grouped header "KELAS 7" + "A")
  const classColMap = new Map<number, ClassId>();
  let activeGroupedGrade = '';
  let usedSecondHeaderRow = false;

  const maxCols = Math.max(headerRow.length, nextRow.length);
  for (let col = 0; col < maxCols; col++) {
    if (col === codeCol || col === nameCol) continue;
    const h = headerRow[col] ?? '';
    const directMatch = classLookup.get(h);
    if (directMatch) {
      classColMap.set(col, directMatch);
      activeGroupedGrade = '';
      continue;
    }
    const gradeMatch = /^(?:KELAS\s*)?([789])$/.exec(h);
    if (gradeMatch) {
      activeGroupedGrade = gradeMatch[1];
    } else if (
      h !== '' &&
      ['MAPEL', 'KODE MAPEL', 'MATA PELAJARAN', 'JML', 'INDUK', 'KUNCI', 'STATUS'].includes(h)
    ) {
      activeGroupedGrade = '';
    }

    if (activeGroupedGrade && nextRow[col]) {
      const sub = nextRow[col];
      const combined = classLookup.get(`${activeGroupedGrade}${sub}`) ??
        classLookup.get(`${activeGroupedGrade}-${sub}`);
      if (combined) {
        classColMap.set(col, combined);
        usedSecondHeaderRow = true;
      }
    }
  }

  if (classColMap.size === 0) {
    throw new Error(
      'Tidak ada kolom kelas yang cocok (contoh: 7A, 7B, VII-A, dst.) pada header Excel.'
    );
  }

  const teacherByCode = new Map(state.teachers.map((t) => [t.code.toUpperCase(), t]));
  const teacherByName = new Map<string, Teacher>();
  for (const t of state.teachers) {
    teacherByName.set(t.name.trim().toLowerCase(), t);
    teacherByName.set(t.shortName.trim().toLowerCase(), t);
  }

  const workloadsByTeacher: Record<string, Record<ClassId, number>> = {};
  let matchedTeachers = 0;
  let matchedCells = 0;
  let skippedRows = 0;

  const dataStartRow = usedSecondHeaderRow ? headerIdx + 2 : headerIdx + 1;
  for (let r = dataStartRow; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.length === 0) continue;

    const rawCode = codeCol >= 0 ? String(row[codeCol] ?? '').trim() : '';
    const rawName = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';

    if (!rawCode && !rawName) continue;
    const upperTag = `${rawCode} ${rawName}`.toUpperCase();
    if (upperTag.includes('JUMLAH') || upperTag.startsWith('TOTAL')) continue;

    let teacher: Teacher | undefined;
    if (rawCode) {
      teacher = teacherByCode.get(normalizeTeacherCode(rawCode));
    }
    if (!teacher && rawName) {
      teacher = teacherByName.get(rawName.toLowerCase());
    }
    if (!teacher) {
      skippedRows += 1;
      continue;
    }

    const rowUpdates: Record<ClassId, number> = {};
    let rowHasValue = false;
    for (const [colIdx, classId] of classColMap.entries()) {
      const rawCell = String(row[colIdx] ?? '').trim();
      if (rawCell === '' || rawCell === '-') {
        rowUpdates[classId] = 0;
        matchedCells += 1;
        rowHasValue = true;
        continue;
      }
      const parsedNum = Number(rawCell);
      if (Number.isFinite(parsedNum) && parsedNum >= 0) {
        rowUpdates[classId] = Math.max(0, Math.min(24, Math.floor(parsedNum)));
        matchedCells += 1;
        rowHasValue = true;
      }
    }

    if (rowHasValue) {
      workloadsByTeacher[teacher.code] = rowUpdates;
      matchedTeachers += 1;
    }
  }

  if (matchedTeachers === 0) {
    throw new Error(
      'Tidak ada kode atau nama guru yang cocok dengan Data Guru pada file Excel tersebut.'
    );
  }

  return {
    workloadsByTeacher,
    matchedTeachers,
    matchedCells,
    classColumnsCount: classColMap.size,
    skippedRows,
  };
}

function normalizeDay(val: string): DayName | null {
  const upper = val.trim().toUpperCase();
  for (const d of DAYS) {
    if (upper === d || upper === DAY_LABELS[d].toUpperCase()) return d;
  }
  return null;
}

function resolveTeacherCode(
  rawToken: string,
  teacherMap: Map<string, Teacher>
): string {
  const trimmed = rawToken.trim();
  if (!trimmed) return '';
  if (teacherMap.has(trimmed)) return trimmed;
  if (/^\d+$/.test(trimmed)) {
    const padded = trimmed.padStart(2, '0');
    if (teacherMap.has(padded)) return padded;
    return padded;
  }
  return trimmed;
}

function parseTopScheduleCell(
  rawCell: string,
  teacherMap: Map<string, Teacher>
): { teacherCode: string; inlineSubjectCode?: string } | null {
  const trimmed = rawCell.trim();
  if (!trimmed || trimmed === '-' || trimmed.toUpperCase() === 'KOSONG') {
    return null;
  }

  // Mendukung format multiline (Alt+Enter) maupun format lama kodeGuru/kodeMapel
  const splitParts = trimmed
    .split(/[\r\n\/|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (splitParts.length >= 2) {
    return {
      teacherCode: resolveTeacherCode(splitParts[0], teacherMap),
      inlineSubjectCode: splitParts[1].toUpperCase(),
    };
  }

  const dashMatch = /^([A-Za-z0-9]+)\s*-\s*([A-Za-z][A-Za-z0-9]*)$/.exec(trimmed);
  if (dashMatch) {
    return {
      teacherCode: resolveTeacherCode(dashMatch[1], teacherMap),
      inlineSubjectCode: dashMatch[2].toUpperCase(),
    };
  }

  return {
    teacherCode: resolveTeacherCode(trimmed, teacherMap),
  };
}

function normalizeBottomSubjectCell(rawCell: string): string {
  const trimmed = rawCell.trim();
  if (!trimmed || trimmed === '-' || trimmed.toUpperCase() === 'KOSONG') {
    return '';
  }
  return trimmed.toUpperCase();
}

export async function parseScheduleFromExcel(
  file: File,
  state: ScheduleState
): Promise<{ changes: BulkSlotChange[]; matchedRows: number; skippedRows: number }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('jadwal')) ?? wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Sheet jadwal tidak ditemukan pada file Excel.');
  }

  const aoa = XLSX.utils.sheet_to_json<(string | number | undefined)[]>(sheet, {
    header: 1,
    defval: '',
  });

  if (aoa.length < 2) {
    throw new Error('File Excel kosong atau tidak memiliki baris data.');
  }

  // Locate header row containing HARI and JAM
  let headerIdx = 0;
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    const rowUpper = aoa[i].map((c) => String(c ?? '').trim().toUpperCase());
    if (rowUpper.includes('HARI') && (rowUpper.includes('JAM') || rowUpper.includes('JAM KE'))) {
      headerIdx = i;
      break;
    }
  }

  const headers = aoa[headerIdx].map((c) => String(c ?? '').trim());
  const dayCol = headers.findIndex((h) => h.toUpperCase() === 'HARI');
  const jamCol = headers.findIndex((h) => {
    const u = h.toUpperCase();
    return u === 'JAM' || u === 'JAM KE';
  });

  if (dayCol === -1 || jamCol === -1) {
    throw new Error('Kolom HARI dan JAM tidak ditemukan pada baris header Excel.');
  }

  // Map column index -> ClassId
  const classColMap = new Map<number, string>();
  const classById = new Map(state.classes.map((c) => [c.id.toUpperCase(), c.id]));
  const classByRoman = new Map(state.classes.map((c) => [c.roman.toUpperCase(), c.id]));

  headers.forEach((h, idx) => {
    if (idx === dayCol || idx === jamCol) return;
    const clean = h.trim().toUpperCase();
    const matched = classById.get(clean) ?? classByRoman.get(clean);
    if (matched) {
      classColMap.set(idx, matched);
    }
  });

  if (classColMap.size === 0) {
    throw new Error(
      'Tidak ada kolom kelas yang cocok (contoh: 7A, 7B, VII-A, dst.) pada header Excel.'
    );
  }

  const teacherMap = new Map(state.teachers.map((t) => [t.code, t]));
  const activePeriods = getAllActivePbmPeriods(state.dailyTimeSlots, state.holidays);
  const maxPeriod = Math.max(8, ...activePeriods);
  const changes: BulkSlotChange[] = [];
  let currentDay: DayName | null = null;
  let matchedRows = 0;
  let skippedRows = 0;

  const isCompanionSubjectRow = (
    nextRow: (string | number | undefined)[] | undefined,
    activeDay: DayName,
    period: number
  ): boolean => {
    if (!nextRow || nextRow.length === 0) return false;
    const nextRawDay = String(nextRow[dayCol] ?? '').trim();
    const nextParsedDay = nextRawDay ? normalizeDay(nextRawDay) : null;
    if (nextParsedDay && nextParsedDay !== activeDay) return false;

    const nextRawJam = String(nextRow[jamCol] ?? '').trim();
    if (nextRawJam === '') return true;

    const nextPeriod = Number(nextRawJam);
    if (Number.isInteger(nextPeriod) && nextPeriod === period) {
      let hasLetters = false;
      let hasPureDigits = false;
      for (const colIdx of classColMap.keys()) {
        const val = String(nextRow[colIdx] ?? '').trim();
        if (!val || val === '-') continue;
        if (/^\d+$/.test(val)) hasPureDigits = true;
        else if (/[A-Za-z]/.test(val)) hasLetters = true;
      }
      return hasLetters && !hasPureDigits;
    }

    return false;
  };

  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.length === 0) continue;

    const rawDay = String(row[dayCol] ?? '').trim();
    if (rawDay) {
      const parsedDay = normalizeDay(rawDay);
      if (parsedDay) currentDay = parsedDay;
    }

    const rawJam = String(row[jamCol] ?? '').trim();
    const period = Number(rawJam);
    if (!currentDay || !rawJam || !Number.isInteger(period) || period < 1 || period > maxPeriod) {
      skippedRows += 1;
      continue;
    }

    const nextRow = aoa[r + 1];
    const hasBottomSubjectRow = isCompanionSubjectRow(nextRow, currentDay, period);
    const subjectRow = hasBottomSubjectRow ? nextRow : undefined;

    matchedRows += 1;
    for (const [colIdx, classId] of classColMap.entries()) {
      const rawTopCell = String(row[colIdx] ?? '');
      const parsedTop = parseTopScheduleCell(rawTopCell, teacherMap);
      if (!parsedTop || !parsedTop.teacherCode) {
        changes.push({ day: currentDay, period, classId, slot: null });
        continue;
      }

      const rawBottomCell = subjectRow ? String(subjectRow[colIdx] ?? '') : '';
      const bottomSubject = normalizeBottomSubjectCell(rawBottomCell);
      const teacher = teacherMap.get(parsedTop.teacherCode);
      const subjectCode =
        bottomSubject || parsedTop.inlineSubjectCode || teacher?.subjectCode || '-';

      changes.push({
        day: currentDay,
        period,
        classId,
        slot: {
          teacherCode: parsedTop.teacherCode,
          subjectCode,
          note: 'Diimpor dari Excel',
        },
      });
    }

    if (hasBottomSubjectRow) {
      r += 1;
    }
  }

  return { changes, matchedRows, skippedRows };
}
