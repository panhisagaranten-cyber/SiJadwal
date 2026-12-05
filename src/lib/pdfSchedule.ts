import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import {
  DAY_LABELS,
  DAYS,
  getActiveDays,
  getPiketDisplayText,
  inferSlotType,
} from '../shared/seedData';
import {
  buildMonthAttendanceCalendar,
  computeAttendanceCountsForRows,
  computeTeacherScheduleBlocks,
  getAttendanceMarkSymbol,
  getAttendancePeriodColumns,
} from '../shared/attendanceUtils';
import {
  getClassWeeklySchedule,
  getDaySlots,
  getSlotDisplayName,
  getTeacherWeeklySchedule,
  type ConflictDetail,
} from '../shared/scheduleUtils';
import type {
  AttendanceMark,
  ClassInfo,
  DayName,
  ScheduleState,
  Teacher,
} from '../shared/types';

type AutoTableDoc = jsPDF & { lastAutoTable?: { finalY: number } };

const DEFAULT_CREST_SVG = `<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" fill="#FACC15" stroke="#0B6B3A" stroke-width="3"/>
  <polygon points="50,12 83,31 83,69 50,88 17,69 17,31" fill="#0B6B3A" stroke="#FFFFFF" stroke-width="1.5"/>
  <rect x="30" y="28" width="40" height="44" rx="4" fill="#FFFFFF"/>
  <rect x="30" y="28" width="40" height="12" rx="3" fill="#064E3B"/>
  <text x="50" y="36.5" text-anchor="middle" fill="#FACC15" font-size="7.5" font-weight="700" font-family="sans-serif">SMP-1</text>
  <text x="50" y="52" text-anchor="middle" fill="#0B6B3A" font-size="10" font-weight="800" font-family="sans-serif">ZAHA</text>
  <rect x="36" y="58" width="28" height="3" rx="1.5" fill="#0B6B3A"/>
  <rect x="40" y="64" width="20" height="2.5" rx="1.2" fill="#D97706"/>
</svg>`;

function loadImageAsPngDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const ratio = Math.min(size / (img.width || size), size / (img.height || size));
        const drawW = (img.width || size) * ratio;
        const drawH = (img.height || size) * ratio;
        const offsetX = (size - drawW) / 2;
        const offsetY = (size - drawH) / 2;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function resolveSchoolLogoPng(schoolLogo?: string): Promise<string | null> {
  if (schoolLogo) {
    const customPng = await loadImageAsPngDataUrl(schoolLogo);
    if (customPng) return customPng;
  }
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DEFAULT_CREST_SVG)}`;
  return loadImageAsPngDataUrl(svgUrl);
}

function getFileSafeSlug(text: string): string {
  return text
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function drawKopSurat(
  doc: jsPDF,
  state: ScheduleState,
  logoPng: string | null,
  documentHeading: string,
  marginX = 10
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  if (logoPng) {
    try {
      doc.addImage(logoPng, 'PNG', marginX + 2, 7.5, 14, 14);
    } catch {
      // Ignore logo render failure silently
    }
  }

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`${documentHeading} · ${state.semester.toUpperCase()}`, centerX, 10.5, {
    align: 'center',
  });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(state.schoolName.toUpperCase(), centerX, 15.5, { align: 'center' });

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const addressLine = state.schoolAddress || '';
  if (addressLine) {
    doc.text(addressLine, centerX, 19.5, { align: 'center', maxWidth: pageWidth - marginX * 2 - 36 });
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`TAHUN PELAJARAN ${state.academicYear}`, centerX, 23.5, { align: 'center' });

  // Double kop divider
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.55);
  doc.line(marginX, 25.5, pageWidth - marginX, 25.5);
  doc.setLineWidth(0.2);
  doc.line(marginX, 26.4, pageWidth - marginX, 26.4);

  return 29;
}

function drawFooterOnAllPages(doc: jsPDF, state: ScheduleState, marginX = 10): void {
  const totalPages = doc.getNumberOfPages();
  const printedAt = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SiJadwal ZAHA · ${state.schoolName} · Dicetak ${printedAt}`,
      marginX,
      pageHeight - 5
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - marginX, pageHeight - 5, {
      align: 'right',
    });
  }
}

export async function exportMasterScheduleToPdf(
  state: ScheduleState,
  options?: {
    days?: DayName[];
    classes?: ClassInfo[];
    conflictMap?: Map<string, ConflictDetail>;
  }
): Promise<string> {
  const activeDays = getActiveDays(state.holidays);
  const days = options?.days && options.days.length > 0 ? options.days : activeDays;
  const classes = options?.classes && options.classes.length > 0 ? options.classes : state.classes;
  const conflictMap = options?.conflictMap;

  const isWide = classes.length > 14;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: isWide ? 'a3' : 'a4',
  }) as AutoTableDoc;

  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);
  const startY = drawKopSurat(doc, state, logoPng, 'MATRIKS JADWAL INDUK KBM', 8);

  const gradeSpans: Array<{ content: string; colSpan: number; styles: Record<string, unknown> }> =
    [];

  for (const grade of [7, 8, 9] as const) {
    const inGrade = classes.filter((c) => c.grade === grade);
    if (inGrade.length === 0) continue;
    gradeSpans.push({
      content: `KELAS ${grade}`,
      colSpan: inGrade.length,
      styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] },
    });
  }

  if (gradeSpans.length === 0) {
    gradeSpans.push({
      content: 'DAFTAR KELAS',
      colSpan: classes.length,
      styles: { halign: 'center', fillColor: [241, 245, 249], textColor: [15, 23, 42] },
    });
  }

  const head: RowInput[] = [
    [
      { content: 'HARI', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
      { content: 'JAM', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
      { content: 'WAKTU', rowSpan: 2, styles: { valign: 'middle', halign: 'center' } },
      ...gradeSpans,
    ],
    classes.map((c) => ({
      content: c.id,
      styles: {
        halign: 'center',
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
      },
    })),
  ];

  const body: RowInput[] = [];
  const conflictCoords = new Set<string>();

  for (const day of days) {
    const daySlots = getDaySlots(day, state.dailyTimeSlots);
    daySlots.forEach((pSlot, idx) => {
      const sType = inferSlotType(pSlot);
      const rowCells: Array<Record<string, unknown> | string> = [];

      if (idx === 0) {
        rowCells.push({
          content: DAY_LABELS[day].toUpperCase().split('').join('\n'),
          rowSpan: daySlots.length,
          styles: {
            valign: 'middle',
            halign: 'center',
            fontStyle: 'bold',
            fillColor: [248, 250, 252],
            textColor: [15, 23, 42],
          },
        });
      }

      if (sType === 'ceremony') {
        rowCells.push(
          {
            content: pSlot.label || '0',
            styles: { halign: 'center', fillColor: [241, 245, 249], fontStyle: 'bold' },
          },
          {
            content: pSlot.time,
            styles: { halign: 'center', fillColor: [241, 245, 249] },
          },
          {
            content: getSlotDisplayName(pSlot, day).toUpperCase(),
            colSpan: classes.length,
            styles: {
              halign: 'center',
              fontStyle: 'bold',
              fillColor: [241, 245, 249],
              textColor: [51, 65, 85],
            },
          }
        );
        body.push(rowCells);
        return;
      }

      if (sType === 'break' || sType === 'prayer') {
        const isPrayer = sType === 'prayer';
        const bg = isPrayer ? [236, 253, 245] : [254, 243, 199];
        const fg = isPrayer ? [6, 95, 70] : [146, 64, 14];
        rowCells.push(
          {
            content: pSlot.label || (isPrayer ? 'SHL' : 'IST'),
            styles: { halign: 'center', fillColor: bg, textColor: fg, fontStyle: 'bold' },
          },
          {
            content: pSlot.time,
            styles: { halign: 'center', fillColor: bg, textColor: fg },
          },
          {
            content: getSlotDisplayName(pSlot, day).toUpperCase(),
            colSpan: classes.length,
            styles: {
              halign: 'center',
              fontStyle: 'bold',
              fillColor: bg,
              textColor: fg,
            },
          }
        );
        body.push(rowCells);
        return;
      }

      const periodRow = state.grid[day]?.[pSlot.period];
      const rowIdx = body.length;
      rowCells.push(
        { content: String(pSlot.period), styles: { halign: 'center', fontStyle: 'bold' } },
        { content: pSlot.time, styles: { halign: 'center' } }
      );

      classes.forEach((cls, cOffset) => {
        const slot = periodRow?.[cls.id];
        const isConflict = Boolean(conflictMap?.get(`${day}-${pSlot.period}-${cls.id}`));
        const colIdx = (idx === 0 ? 3 : 2) + cOffset;
        if (isConflict) {
          conflictCoords.add(`${rowIdx}-${colIdx}`);
        }
        rowCells.push({
          content: slot ? `${slot.teacherCode}/${slot.subjectCode}` : '',
          styles: {
            halign: 'center',
            fontStyle: slot ? 'bold' : 'normal',
            fillColor: isConflict ? [254, 226, 226] : [255, 255, 255],
            textColor: isConflict ? [153, 27, 27] : [15, 23, 42],
          },
        });
      });

      body.push(rowCells);
    });
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 8;
  const fixedColsWidth = 7 + 8 + 20;
  const classColWidth = Math.max(8, (pageWidth - marginX * 2 - fixedColsWidth) / classes.length);

  const columnStyles: Record<number, Record<string, unknown>> = {
    0: { cellWidth: 7 },
    1: { cellWidth: 8 },
    2: { cellWidth: 20 },
  };
  classes.forEach((_, i) => {
    columnStyles[3 + i] = { cellWidth: classColWidth };
  });

  autoTable(doc, {
    startY,
    margin: { left: marginX, right: marginX, bottom: 10 },
    head,
    body,
    theme: 'grid',
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: isWide ? 6.2 : 7,
      cellPadding: isWide
        ? { top: 0.7, bottom: 0.7, left: 0.4, right: 0.4 }
        : { top: 0.9, bottom: 0.9, left: 0.6, right: 0.6 },
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fontSize: isWide ? 6.3 : 7,
      fontStyle: 'bold',
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      cellPadding: { top: 0.9, bottom: 0.9, left: 0.4, right: 0.4 },
    },
    columnStyles,
  });

  // Page 2: Guru Piket Harian & Keterangan Kode Guru
  doc.addPage();
  const refStartY = drawKopSurat(doc, state, logoPng, 'KETERANGAN KODE GURU & PIKET HARIAN', 10);

  const holidaySet = new Set(state.holidays ?? []);
  const piketRows = DAYS.map((d) => {
    const p = state.piket.find((item) => item.day === d);
    const label = holidaySet.has(d) ? `${DAY_LABELS[d]} (Libur)` : DAY_LABELS[d];
    return [label, getPiketDisplayText(p) || '—'];
  });

  autoTable(doc, {
    startY: refStartY,
    margin: { left: 10, right: 10 },
    head: [['HARI', 'GURU PIKET HARIAN']],
    body: piketRows,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.2, lineColor: [203, 213, 225], lineWidth: 0.15 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  const afterPiketY = (doc.lastAutoTable?.finalY ?? refStartY + 35) + 5;

  // Arrange teachers into 3 side-by-side column triplets for compact readability
  const sortedTeachers = [...state.teachers].sort((a, b) => a.code.localeCompare(b.code));
  const perCol = Math.ceil(sortedTeachers.length / 3);
  const teacherTableRows: string[][] = [];
  for (let r = 0; r < perCol; r++) {
    const t1 = sortedTeachers[r];
    const t2 = sortedTeachers[r + perCol];
    const t3 = sortedTeachers[r + perCol * 2];
    teacherTableRows.push([
      t1 ? t1.code : '',
      t1 ? t1.name : '',
      t1 ? `${t1.subjectCode} (${t1.subjectName})` : '',
      t2 ? t2.code : '',
      t2 ? t2.name : '',
      t2 ? `${t2.subjectCode} (${t2.subjectName})` : '',
      t3 ? t3.code : '',
      t3 ? t3.name : '',
      t3 ? `${t3.subjectCode} (${t3.subjectName})` : '',
    ]);
  }

  autoTable(doc, {
    startY: afterPiketY,
    margin: { left: 10, right: 10, bottom: 10 },
    head: [
      [
        'KODE',
        'NAMA GURU',
        'MAPEL',
        'KODE',
        'NAMA GURU',
        'MAPEL',
        'KODE',
        'NAMA GURU',
        'MAPEL',
      ],
    ],
    body: teacherTableRows,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 0.9,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
    },
  });

  drawFooterOnAllPages(doc, state, 8);
  const filename = `Jadwal_Induk_${getFileSafeSlug(state.schoolName)}_${getFileSafeSlug(state.academicYear)}.pdf`;
  doc.save(filename);
  return filename;
}

function buildDayCardRows(
  day: DayName,
  mode: 'teacher' | 'class',
  state: ScheduleState,
  teacherSchedule: ReturnType<typeof getTeacherWeeklySchedule> | null,
  classSchedule: ReturnType<typeof getClassWeeklySchedule> | null
): RowInput[] {
  const dayPeriods = getDaySlots(day, state.dailyTimeSlots);
  const rows: RowInput[] = [];

  dayPeriods.forEach((pSlot, idx) => {
    const sType = inferSlotType(pSlot);
    const cells: Array<Record<string, unknown> | string> = [];

    if (idx === 0) {
      cells.push({
        content: DAY_LABELS[day].toUpperCase().split('').join('\n'),
        rowSpan: dayPeriods.length,
        styles: {
          valign: 'middle',
          halign: 'center',
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [15, 23, 42],
        },
      });
    }

    if (sType === 'ceremony') {
      cells.push(
        { content: pSlot.label || '0', styles: { halign: 'center', fillColor: [241, 245, 249] } },
        { content: pSlot.time, styles: { halign: 'center', fillColor: [241, 245, 249] } },
        {
          content: getSlotDisplayName(pSlot, day).toUpperCase(),
          colSpan: 2,
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            fillColor: [241, 245, 249],
            textColor: [51, 65, 85],
          },
        }
      );
      rows.push(cells);
      return;
    }

    if (sType === 'break' || sType === 'prayer') {
      const isPrayer = sType === 'prayer';
      const bg = isPrayer ? [236, 253, 245] : [254, 243, 199];
      const fg = isPrayer ? [6, 95, 70] : [146, 64, 14];
      cells.push(
        {
          content: pSlot.label || (isPrayer ? 'SHL' : 'IST'),
          styles: { halign: 'center', fillColor: bg, textColor: fg, fontStyle: 'bold' },
        },
        { content: pSlot.time, styles: { halign: 'center', fillColor: bg, textColor: fg } },
        {
          content: getSlotDisplayName(pSlot, day).toUpperCase(),
          colSpan: 2,
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            fillColor: bg,
            textColor: fg,
          },
        }
      );
      rows.push(cells);
      return;
    }

    if (mode === 'teacher' && teacherSchedule) {
      const tSlot = teacherSchedule[day]?.find((s) => s.period === pSlot.period);
      const entries = tSlot?.entries ?? [];
      const hasEntry = entries.length > 0;
      const bg = hasEntry ? [236, 253, 245] : [255, 255, 255];
      cells.push(
        { content: String(pSlot.period), styles: { halign: 'center', fillColor: bg } },
        { content: pSlot.time, styles: { halign: 'center', fillColor: bg } },
        {
          content: hasEntry ? entries.map((e) => e.classRoman).join(', ') : '',
          styles: { halign: 'center', fontStyle: 'bold', fillColor: bg, textColor: [6, 95, 70] },
        },
        {
          content: hasEntry
            ? `${entries[0].subjectName}${entries.length > 1 ? ' (Bentrok!)' : ''}`
            : '',
          styles: { halign: 'left', fontStyle: hasEntry ? 'bold' : 'normal', fillColor: bg },
        }
      );
      rows.push(cells);
      return;
    }

    const cSlot = classSchedule?.[day]?.find((s) => s.period === pSlot.period);
    const hasClassEntry = Boolean(cSlot?.teacherCode);
    cells.push(
      { content: String(pSlot.period), styles: { halign: 'center' } },
      { content: pSlot.time, styles: { halign: 'center' } },
      {
        content: hasClassEntry ? `${cSlot!.teacherCode}/${cSlot!.subjectCode}` : '—',
        styles: { halign: 'center', fontStyle: hasClassEntry ? 'bold' : 'normal' },
      },
      {
        content: hasClassEntry
          ? `${cSlot!.subjectName}${cSlot!.teacherShortName ? ` · ${cSlot!.teacherShortName}` : ''}`
          : '—',
        styles: { halign: 'left' },
      }
    );
    rows.push(cells);
  });

  return rows;
}

function getColumnRowBudget(days: DayName[], state: ScheduleState): number {
  let total = 0;
  for (const d of days) {
    total += getDaySlots(d, state.dailyTimeSlots).length + 1; // +1 for table head
  }
  return total;
}

function renderCardColumns(
  doc: jsPDF,
  state: ScheduleState,
  mode: 'teacher' | 'class',
  startY: number,
  teacherSchedule: ReturnType<typeof getTeacherWeeklySchedule> | null,
  classSchedule: ReturnType<typeof getClassWeeklySchedule> | null
): void {
  const activeDays = getActiveDays(state.holidays);
  const splitIdx = Math.ceil(activeDays.length / 2);
  const leftDays = activeDays.slice(0, splitIdx);
  const rightDays = activeDays.slice(splitIdx);

  const maxRows = Math.max(
    getColumnRowBudget(leftDays, state),
    getColumnRowBudget(rightDays, state)
  );
  const compact = maxRows > 34;
  const fontSize = compact ? 6.2 : 6.9;
  const padV = compact ? 0.52 : 0.72;

  const colHead: RowInput[] = [
    [
      'HARI',
      'JAM',
      'WAKTU',
      mode === 'teacher' ? 'KELAS' : 'KODE',
      mode === 'teacher' ? 'MATA PELAJARAN' : 'MAPEL & GURU',
    ],
  ];

  const renderStack = (days: DayName[], leftMargin: number, width: number): number => {
    let curY = startY;
    const rightMargin = doc.internal.pageSize.getWidth() - (leftMargin + width);
    for (const day of days) {
      const body = buildDayCardRows(day, mode, state, teacherSchedule, classSchedule);
      autoTable(doc, {
        startY: curY,
        margin: { left: leftMargin, right: rightMargin, bottom: 14 },
        head: colHead,
        body,
        theme: 'grid',
        pageBreak: 'avoid',
        styles: {
          font: 'helvetica',
          fontSize,
          cellPadding: { top: padV, bottom: padV, left: 0.9, right: 0.9 },
          lineColor: [203, 213, 225],
          lineWidth: 0.15,
          valign: 'middle',
        },
        headStyles: {
          fontSize: compact ? 6.2 : 6.8,
          fontStyle: 'bold',
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          halign: 'center',
        },
        columnStyles: {
          0: { cellWidth: 8 },
          1: { cellWidth: 8.5 },
          2: { cellWidth: 23 },
          3: { cellWidth: 20 },
          4: { cellWidth: width - 59.5 },
        },
      });
      curY = ((doc as AutoTableDoc).lastAutoTable?.finalY ?? curY + 30) + 2.2;
    }
    return curY;
  };

  const cardPage = doc.getCurrentPageInfo().pageNumber;
  renderStack(leftDays, 10, 136);
  doc.setPage(cardPage);
  renderStack(rightDays, 151, 136);
}

function renderTeacherCardPage(
  doc: jsPDF,
  state: ScheduleState,
  teacher: Teacher,
  logoPng: string | null
): void {
  const startY = drawKopSurat(doc, state, logoPng, 'KARTU JADWAL MENGAJAR GURU', 10);
  const teacherSchedule = getTeacherWeeklySchedule(
    state.grid,
    teacher.code,
    state.teachers,
    state.classes,
    state.dailyTimeSlots
  );

  let totalHours = 0;
  for (const day of getActiveDays(state.holidays)) {
    for (const slot of teacherSchedule[day] ?? []) {
      totalHours += slot.entries.length;
    }
  }

  // Identity summary box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.roundedRect(10, startY, 277, 13, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('KODE GURU', 14, startY + 4.5);
  doc.text('NAMA GURU', 14, startY + 9.5);
  doc.text('MATA PELAJARAN', 115, startY + 4.5);
  doc.text('BEBAN MENGAJAR', 115, startY + 9.5);

  doc.setTextColor(15, 23, 42);
  doc.text(`: ${teacher.code}`, 40, startY + 4.5);
  doc.text(`: ${teacher.name}`, 40, startY + 9.5);
  doc.text(`: ${teacher.subjectName} (${teacher.subjectCode})`, 148, startY + 4.5);
  doc.setTextColor(6, 95, 70);
  doc.text(`: ${totalHours} Jam Pelajaran / Minggu`, 148, startY + 9.5);

  renderCardColumns(doc, state, 'teacher', startY + 15.5, teacherSchedule, null);
}

function renderClassCardPage(
  doc: jsPDF,
  state: ScheduleState,
  classInfo: ClassInfo,
  logoPng: string | null
): void {
  const startY = drawKopSurat(doc, state, logoPng, 'KARTU JADWAL PELAJARAN KELAS', 10);
  const classSchedule = getClassWeeklySchedule(
    state.grid,
    classInfo.id,
    state.teachers,
    state.dailyTimeSlots
  );

  let totalHours = 0;
  for (const day of getActiveDays(state.holidays)) {
    for (const slot of classSchedule[day] ?? []) {
      if (slot.teacherCode) totalHours += 1;
    }
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.roundedRect(10, startY, 277, 13, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('KELAS / ROMBEL', 14, startY + 4.5);
  doc.text('JENJANG', 14, startY + 9.5);
  doc.text('TOTAL JAM KBM', 145, startY + 4.5);
  doc.text('STATUS', 145, startY + 9.5);

  doc.setTextColor(15, 23, 42);
  doc.text(`: ${classInfo.roman} (${classInfo.id})`, 46, startY + 4.5);
  doc.text(`: Kelas ${classInfo.grade} SMP`, 46, startY + 9.5);
  doc.setTextColor(6, 95, 70);
  doc.text(`: ${totalHours} Jam Pelajaran / Minggu`, 176, startY + 4.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`: ${state.semester} TA ${state.academicYear}`, 176, startY + 9.5);

  renderCardColumns(doc, state, 'class', startY + 15.5, null, classSchedule);
}

export async function exportTeacherCardToPdf(
  state: ScheduleState,
  teacherCode: string
): Promise<string> {
  const teacher = state.teachers.find((t) => t.code === teacherCode) ?? state.teachers[0];
  if (!teacher) throw new Error('Data guru tidak ditemukan.');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);
  renderTeacherCardPage(doc, state, teacher, logoPng);
  drawFooterOnAllPages(doc, state, 10);

  const filename = `Kartu_Guru_${teacher.code}_${getFileSafeSlug(teacher.shortName || teacher.name)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportAllTeacherCardsToPdf(state: ScheduleState): Promise<string> {
  const activeTeachers = state.teachers
    .filter((t) => {
      if (t.code !== '00') return true;
      return (state.targetWorkloads[t.code] ?? 0) > 0;
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  if (activeTeachers.length === 0) {
    throw new Error('Tidak ada data guru untuk diekspor.');
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);

  activeTeachers.forEach((teacher, idx) => {
    if (idx > 0) doc.addPage();
    renderTeacherCardPage(doc, state, teacher, logoPng);
  });

  drawFooterOnAllPages(doc, state, 10);
  const filename = `Semua_Kartu_Guru_${getFileSafeSlug(state.schoolName)}_${getFileSafeSlug(state.academicYear)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportClassCardToPdf(
  state: ScheduleState,
  classId: string
): Promise<string> {
  const classInfo = state.classes.find((c) => c.id === classId) ?? state.classes[0];
  if (!classInfo) throw new Error('Data kelas tidak ditemukan.');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);
  renderClassCardPage(doc, state, classInfo, logoPng);
  drawFooterOnAllPages(doc, state, 10);

  const filename = `Kartu_Kelas_${getFileSafeSlug(classInfo.roman)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportAllClassCardsToPdf(state: ScheduleState): Promise<string> {
  if (state.classes.length === 0) {
    throw new Error('Tidak ada data kelas untuk diekspor.');
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);

  state.classes.forEach((cls, idx) => {
    if (idx > 0) doc.addPage();
    renderClassCardPage(doc, state, cls, logoPng);
  });

  drawFooterOnAllPages(doc, state, 10);
  const filename = `Semua_Kartu_Kelas_${getFileSafeSlug(state.schoolName)}_${getFileSafeSlug(state.academicYear)}.pdf`;
  doc.save(filename);
  return filename;
}

function drawVectorCheckmark(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  const cx = x + width / 2;
  const cy = y + height / 2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.42);
  doc.line(cx - 1.45, cy - 0.1, cx - 0.35, cy + 1.1);
  doc.line(cx - 0.35, cy + 1.1, cx + 1.65, cy - 1.25);
  doc.setLineWidth(0.15);
}

function renderTeacherAttendancePage(
  doc: jsPDF,
  state: ScheduleState,
  teacher: Teacher,
  monthKey: string
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  const calendar = buildMonthAttendanceCalendar(monthKey, state.holidays);
  const periodCols = getAttendancePeriodColumns(state.dailyTimeSlots, state.holidays);
  const scheduleSummary = computeTeacherScheduleBlocks(state, teacher.code);
  const record = state.teacherAttendance?.[monthKey]?.[teacher.code];
  const marks: Record<string, AttendanceMark> = record?.marks ?? {};
  const monthlyTotals = computeAttendanceCountsForRows(calendar.rows, marks, periodCols);
  const totalMarked =
    monthlyTotals.H + monthlyTotals.T + monthlyTotals.A + monthlyTotals.S + monthlyTotals.I;

  // Official Centered Header
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('REKAPITULASI ABSEN GURU', centerX, 12, { align: 'center' });

  doc.setFontSize(12);
  doc.text(state.schoolName.toUpperCase(), centerX, 17.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    `Tahun Pelajaran ${state.academicYear}  ·  Bulan ${calendar.monthName} ${calendar.year}`,
    centerX,
    22.5,
    { align: 'center' }
  );

  // Teacher Identity Block
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Kode Guru', 10, 29.5);
  doc.text(`: ${teacher.code}`, 38, 29.5);
  doc.text('Nama', 10, 34.2);
  doc.setFont('helvetica', 'bold');
  doc.text(`: ${teacher.name}`, 38, 34.2);
  doc.setFont('helvetica', 'normal');
  doc.text('Mata Pelajaran', 10, 38.9);
  doc.text(`: ${teacher.subjectName}`, 38, 38.9);

  const tableStartY = 43.5;

  // Build week block lookup for merged Keterangan column
  const weekBlockByStartIdx = new Map<
    number,
    {
      rowSpan: number;
      counts: Record<AttendanceMark, number>;
    }
  >();
  for (const blk of calendar.weekBlocks) {
    const sliceRows = calendar.rows.slice(blk.startIdx, blk.startIdx + blk.rowSpan);
    weekBlockByStartIdx.set(blk.startIdx, {
      rowSpan: blk.rowSpan,
      counts: computeAttendanceCountsForRows(sliceRows, marks, periodCols),
    });
  }

  const leftHead: RowInput[] = [
    [
      { content: 'Tgl', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'HARI', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      {
        content: 'JAM KE',
        colSpan: periodCols.length,
        styles: { halign: 'center', valign: 'middle' },
      },
      { content: 'Keterangan', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    ],
    periodCols.map((p) => ({
      content: String(p),
      styles: { halign: 'center', valign: 'middle' },
    })),
  ];

  const checkmarkCoords = new Set<string>();
  const leftBody: RowInput[] = [];

  calendar.rows.forEach((row, rowIdx) => {
    const cells: Array<Record<string, unknown> | string> = [
      {
        content: String(row.date),
        styles: { halign: 'center', valign: 'middle' },
      },
      {
        content: row.dayDisplay,
        styles: { halign: 'left', valign: 'middle' },
      },
    ];

    periodCols.forEach((p, pIdx) => {
      const mark = marks[`${row.date}-${p}`];
      const isEven = p % 2 === 0;
      const bg: [number, number, number] = isEven ? [141, 167, 71] : [255, 255, 255];
      if (mark === 'H') {
        checkmarkCoords.add(`${rowIdx}-${2 + pIdx}`);
      }
      cells.push({
        content: mark && mark !== 'H' ? getAttendanceMarkSymbol(mark) : '',
        styles: {
          halign: 'center',
          valign: 'middle',
          fontStyle: 'bold',
          fillColor: bg,
          textColor: [15, 23, 42],
        },
      });
    });

    const weekMeta = weekBlockByStartIdx.get(rowIdx);
    if (weekMeta) {
      const c = weekMeta.counts;
      const fmt = (n: number) => (n > 0 ? String(n) : '');
      cells.push({
        content: `Hadir        : ${fmt(c.H)}\nTerlambat : ${fmt(c.T)}\nAlfa          : ${fmt(c.A)}\nSakit         : ${fmt(c.S)}\nIzin           : ${fmt(c.I)}`,
        rowSpan: weekMeta.rowSpan,
        styles: {
          halign: 'left',
          valign: 'middle',
          fontSize: 6.2,
          fillColor: [255, 255, 255],
          textColor: [15, 23, 42],
          cellPadding: { top: 0.6, bottom: 0.6, left: 1.4, right: 1.4 },
        },
      });
    }

    leftBody.push(cells);
  });

  // 3 trailing blank rows matching printed book
  for (let b = 0; b < 3; b++) {
    const blankRow: Array<Record<string, unknown>> = [
      { content: '', styles: { fillColor: [255, 255, 255] } },
      { content: '', styles: { fillColor: [255, 255, 255] } },
    ];
    periodCols.forEach(() => {
      blankRow.push({ content: '', styles: { fillColor: [255, 255, 255] } });
    });
    blankRow.push({ content: '', styles: { fillColor: [255, 255, 255] } });
    leftBody.push(blankRow);
  }

  const leftTableWidth = 140;
  const fixedDateWidth = 7;
  const fixedDayWidth = 16;
  const periodColWidth = Math.min(7.5, Math.floor((75 / periodCols.length) * 10) / 10);
  const ketColWidth = leftTableWidth - fixedDateWidth - fixedDayWidth - periodColWidth * periodCols.length;

  const leftColStyles: Record<number, Record<string, unknown>> = {
    0: { cellWidth: fixedDateWidth },
    1: { cellWidth: fixedDayWidth },
  };
  periodCols.forEach((_, idx) => {
    leftColStyles[2 + idx] = { cellWidth: periodColWidth };
  });
  leftColStyles[2 + periodCols.length] = { cellWidth: ketColWidth };

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 10, right: pageWidth - (10 + leftTableWidth), bottom: 10 },
    head: leftHead,
    body: leftBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      minCellHeight: 4.9,
      cellPadding: { top: 0.55, bottom: 0.55, left: 0.8, right: 0.8 },
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fontSize: 7.5,
      fontStyle: 'bold',
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
      minCellHeight: 4.5,
    },
    columnStyles: leftColStyles,
    didDrawCell: (data) => {
      if (data.section === 'body') {
        const key = `${data.row.index}-${data.column.index}`;
        if (checkmarkCoords.has(key)) {
          drawVectorCheckmark(doc, data.cell.x, data.cell.y, data.cell.width, data.cell.height);
        }
      }
    },
  });

  const leftFinalY = (doc as AutoTableDoc).lastAutoTable?.finalY ?? 235;

  // Right-side Live Schedule Mini-Table (Hari | Kls | Jam)
  const minRightRows = Math.max(14, scheduleSummary.rows.length);
  const rightBody: RowInput[] = [];
  for (let i = 0; i < minRightRows; i++) {
    const blk = scheduleSummary.rows[i];
    rightBody.push([
      {
        content: blk && blk.showDayLabel ? blk.dayLabel : '',
        styles: { halign: 'left', valign: 'middle', fontStyle: 'normal' },
      },
      {
        content: blk ? blk.classId : '',
        styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
      },
      {
        content: blk ? blk.jamText : '',
        styles: { halign: 'center', valign: 'middle' },
      },
    ]);
  }

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 155, right: 10 },
    head: [['Hari', 'Kls', 'Jam']],
    body: rightBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      minCellHeight: 5.5,
      cellPadding: { top: 0.7, bottom: 0.7, left: 1.2, right: 1.2 },
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
    },
    headStyles: {
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'center',
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
    },
    columnStyles: {
      0: { cellWidth: 16.5 },
      1: { cellWidth: 11.5 },
      2: { cellWidth: 17 },
    },
  });

  const rightFinalY = (doc as AutoTableDoc).lastAutoTable?.finalY ?? tableStartY + 85;

  // Monthly Totals Recap Box (Hadir, Terlambat, Alfa, Sakit, Izin)
  autoTable(doc, {
    startY: rightFinalY + 4,
    margin: { left: 155, right: 10 },
    head: [[{ content: 'REKAP BULAN INI', colSpan: 2, styles: { halign: 'center' } }]],
    body: [
      ['Hadir', String(monthlyTotals.H)],
      ['Terlambat', String(monthlyTotals.T)],
      ['Alfa', String(monthlyTotals.A)],
      ['Sakit', String(monthlyTotals.S)],
      ['Izin', String(monthlyTotals.I)],
      [
        { content: 'Total Tercatat', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        {
          content: String(totalMarked),
          styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      minCellHeight: 4.5,
      cellPadding: { top: 0.6, bottom: 0.6, left: 1.4, right: 1.4 },
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
    },
    headStyles: {
      fontSize: 7.5,
      fontStyle: 'bold',
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.18,
    },
    columnStyles: {
      0: { cellWidth: 31, halign: 'left' },
      1: { cellWidth: 14, halign: 'right', fontStyle: 'bold' },
    },
  });

  const rekapFinalY = (doc as AutoTableDoc).lastAutoTable?.finalY ?? rightFinalY + 34;

  // PETUGAS block below right mini-table & monthly recap box
  const petugasLabelY = Math.max(rekapFinalY + 10, leftFinalY - 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PETUGAS', 155, petugasLabelY);

  const officerLineY = petugasLabelY + 16;
  if (record?.officerName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(record.officerName, 155, officerLineY - 1.5);
  }
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.25);
  doc.line(155, officerLineY, 198, officerLineY);

  // Bottom CATATAN : dashed area
  const catatanStartY = Math.max(leftFinalY, officerLineY) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CATATAN :', 10, catatanStartY);

  const noteLines = record?.note
    ? doc.splitTextToSize(record.note, 188)
    : [];

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.22);
  doc.setLineDashPattern([1.1, 1.1], 0);
  for (let lineIdx = 0; lineIdx < 3; lineIdx++) {
    const lineY = catatanStartY + 7 + lineIdx * 6.5;
    if (noteLines[lineIdx]) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.text(String(noteLines[lineIdx]), 11, lineY - 1.3);
    }
    doc.line(10, lineY, 200, lineY);
  }
  doc.setLineDashPattern([], 0);
}

export async function exportTeacherAttendanceToPdf(
  state: ScheduleState,
  teacherCode: string,
  monthKey: string
): Promise<string> {
  const teacher = state.teachers.find((t) => t.code === teacherCode) ?? state.teachers[0];
  if (!teacher) throw new Error('Data guru tidak ditemukan.');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderTeacherAttendancePage(doc, state, teacher, monthKey);
  drawFooterOnAllPages(doc, state, 10);

  const filename = `Rekap_Absen_Guru_${teacher.code}_${getFileSafeSlug(teacher.shortName || teacher.name)}_${monthKey}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportAllTeacherAttendanceToPdf(
  state: ScheduleState,
  monthKey: string
): Promise<string> {
  const activeTeachers = state.teachers
    .filter((t) => t.code !== '00' || (state.targetWorkloads[t.code] ?? 0) > 0)
    .sort((a, b) => a.code.localeCompare(b.code));

  if (activeTeachers.length === 0) {
    throw new Error('Tidak ada data guru untuk diekspor.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  activeTeachers.forEach((teacher, idx) => {
    if (idx > 0) doc.addPage();
    renderTeacherAttendancePage(doc, state, teacher, monthKey);
  });

  drawFooterOnAllPages(doc, state, 10);
  const filename = `Semua_Rekap_Absen_Guru_${getFileSafeSlug(state.schoolName)}_${monthKey}.pdf`;
  doc.save(filename);
  return filename;
}

export async function exportAllTeacherAttendanceSummaryToPdf(
  state: ScheduleState,
  monthKey: string
): Promise<string> {
  const activeTeachers = state.teachers
    .filter((t) => t.code !== '00' || (state.targetWorkloads[t.code] ?? 0) > 0)
    .sort((a, b) => a.code.localeCompare(b.code));

  if (activeTeachers.length === 0) {
    throw new Error('Tidak ada data guru untuk diekspor.');
  }

  const calendar = buildMonthAttendanceCalendar(monthKey, state.holidays);
  const periodCols = getAttendancePeriodColumns(state.dailyTimeSlots, state.holidays);
  const logoPng = await resolveSchoolLogoPng(state.schoolLogo);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const kopBottomY = drawKopSurat(
    doc,
    state,
    logoPng,
    `REKAPITULASI TOTAL ABSEN GURU — ${calendar.monthName.toUpperCase()} ${calendar.year}`,
    10
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Bulan ${calendar.monthName} ${calendar.year} · Total Hadir, Terlambat, Alfa, Sakit, Izin (dalam JP)`,
    doc.internal.pageSize.getWidth() / 2,
    kopBottomY + 4,
    { align: 'center' }
  );
  const headerBottomY = kopBottomY + 7.5;

  let grandH = 0;
  let grandT = 0;
  let grandA = 0;
  let grandS = 0;
  let grandI = 0;
  let grandSchedule = 0;

  const bodyRows: RowInput[] = activeTeachers.map((teacher, idx) => {
    const marks = state.teacherAttendance?.[monthKey]?.[teacher.code]?.marks ?? {};
    const counts = computeAttendanceCountsForRows(calendar.rows, marks, periodCols);
    const schedHours = computeTeacherScheduleBlocks(state, teacher.code).totalHours;
    const total = counts.H + counts.T + counts.A + counts.S + counts.I;

    grandH += counts.H;
    grandT += counts.T;
    grandA += counts.A;
    grandS += counts.S;
    grandI += counts.I;
    grandSchedule += schedHours;

    return [
      String(idx + 1),
      teacher.code,
      teacher.name,
      teacher.subjectName,
      String(schedHours),
      String(counts.H),
      String(counts.T),
      String(counts.A),
      String(counts.S),
      String(counts.I),
      String(total),
    ];
  });

  const grandTotal = grandH + grandT + grandA + grandS + grandI;
  bodyRows.push([
    { content: 'TOTAL KESELURUHAN', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: String(grandSchedule), styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: String(grandH), styles: { halign: 'center', fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
    { content: String(grandT), styles: { halign: 'center', fontStyle: 'bold', fillColor: [255, 251, 235] } },
    { content: String(grandA), styles: { halign: 'center', fontStyle: 'bold', fillColor: [255, 241, 242] } },
    { content: String(grandS), styles: { halign: 'center', fontStyle: 'bold', fillColor: [240, 249, 255] } },
    { content: String(grandI), styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: String(grandTotal), styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] } },
  ]);

  autoTable(doc, {
    startY: headerBottomY,
    margin: { left: 10, right: 10, bottom: 16 },
    head: [['No', 'Kode', 'Nama Guru', 'Mata Pelajaran', 'JP/Mgg', 'Hadir', 'Telat', 'Alfa', 'Sakit', 'Izin', 'Total']],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 1.4,
      lineColor: [203, 213, 225],
      lineWidth: 0.18,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [11, 107, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 7.5,
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 48, halign: 'left' },
      3: { cellWidth: 38, halign: 'left' },
      4: { cellWidth: 14, halign: 'center' },
      5: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 11, halign: 'center' },
      7: { cellWidth: 11, halign: 'center' },
      8: { cellWidth: 11, halign: 'center' },
      9: { cellWidth: 11, halign: 'center' },
      10: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
    },
  });

  drawFooterOnAllPages(doc, state, 10);
  const filename = `Rekap_Total_Absen_Guru_${getFileSafeSlug(state.schoolName)}_${monthKey}.pdf`;
  doc.save(filename);
  return filename;
}
