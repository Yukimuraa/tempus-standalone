import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import {
  formatLocalTime,
  getNormalizedSessions,
  secondsToDisplayHours,
} from './attendanceCalculations';
import type { DttrDataContext } from './dttrFields';
import type { GeneratedPdfResult } from './dttrPdfService';
import type { AttendanceRecord } from '../types/attendance';

export const SYSTEM_TEMPLATE_NAME = 'Tempus System Template';

// US Letter Portrait (single-page 31-day DTTR layout matching reference)
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN_X = 32;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 548pt

const INK = rgb(0.06, 0.09, 0.14); // near-black crisp form text
const NAVY = rgb(0.08, 0.17, 0.29); // #142B49
const EMERALD = rgb(0.06, 0.73, 0.51); // #10B981
const SLATE = rgb(0.39, 0.45, 0.55); // #64748B
const LINE_BLACK = rgb(0.1, 0.1, 0.1);

export interface SystemDttrHeaderOverrides {
  studentName?: string;
  agencyAndDepartment?: string;
  amArrival?: string;
  amDeparture?: string;
  pmArrival?: string;
  pmDeparture?: string;
}

export interface SystemDttrMonthData {
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  year: number;
  monthLabel: string; // e.g. "DECEMBER 2026"
  daysInMonth: number;
  recordsByDay: Map<number, AttendanceRecord>;
  daysRecorded: number;
  monthlyTotalSeconds: number;
  monthlyTotalHours: number;
  rows: Array<{
    day: number;
    date: string;
    morningTimeIn: string;
    morningTimeOut: string;
    afternoonTimeIn: string;
    afternoonTimeOut: string;
    hoursDisplay: string;
    dailyCompletedSeconds: number;
    tasks: string;
  }>;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getMonthName(monthIndex: number): string {
  return MONTH_NAMES[Math.max(0, Math.min(11, monthIndex))] ?? 'January';
}

function fitText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (font.widthOfTextAtSize(clean, fontSize) <= maxWidth) return clean;
  let clipped = clean;
  while (clipped.length > 1 && font.widthOfTextAtSize(`${clipped}…`, fontSize) > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

function drawCenteredText(
  page: ReturnType<PDFDocument['addPage']>,
  text: string,
  y: number,
  size: number,
  font: PDFFont,
  color = INK,
): void {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: (PAGE_WIDTH - width) / 2,
    y,
    size,
    font,
    color,
  });
}

function parseYearMonth(dateStr: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})/.exec(dateStr);
  if (match) {
    return { year: Number(match[1]), month: Math.max(0, Math.min(11, Number(match[2]) - 1)) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

/**
 * Builds the 31-day (or days-in-month) attendance map strictly from real saved records.
 * Incomplete sessions (missing Time Out) are NOT counted toward completed hours.
 */
export function buildSystemDttrMonthData(
  allRecords: AttendanceRecord[],
  month: number,
  year: number,
  dateFrom?: string,
  dateTo?: string,
): SystemDttrMonthData {
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const recordsByDay = new Map<number, AttendanceRecord>();

  for (const rec of allRecords) {
    if (!rec.date.startsWith(monthPrefix)) continue;
    if (dateFrom && rec.date < dateFrom) continue;
    if (dateTo && rec.date > dateTo) continue;
    const dayNum = Number(rec.date.slice(8, 10));
    if (dayNum >= 1 && dayNum <= 31 && !recordsByDay.has(dayNum)) {
      recordsByDay.set(dayNum, rec);
    }
  }

  let monthlyTotalSeconds = 0;
  let daysRecorded = 0;
  const rows: SystemDttrMonthData['rows'] = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const rec = recordsByDay.get(day);
    const date = `${monthPrefix}${String(day).padStart(2, '0')}`;
    if (!rec) {
      rows.push({
        day,
        date,
        morningTimeIn: '',
        morningTimeOut: '',
        afternoonTimeIn: '',
        afternoonTimeOut: '',
        hoursDisplay: '',
        dailyCompletedSeconds: 0,
        tasks: '',
      });
      continue;
    }

    daysRecorded += 1;
    const { morning, afternoon } = getNormalizedSessions(rec);
    const mSec =
      morning.timeInAt && morning.timeOutAt ? Math.max(0, morning.workingDurationSeconds) : 0;
    const aSec =
      afternoon.timeInAt && afternoon.timeOutAt ? Math.max(0, afternoon.workingDurationSeconds) : 0;
    const dailyCompletedSeconds = mSec + aSec;
    monthlyTotalSeconds += dailyCompletedSeconds;

    const hoursVal = secondsToDisplayHours(dailyCompletedSeconds);
    const hoursDisplay = dailyCompletedSeconds > 0 ? hoursVal.toFixed(1) : '';

    const taskParts = [
      morning.taskAccomplished.trim(),
      afternoon.taskAccomplished.trim(),
    ].filter(Boolean);

    rows.push({
      day,
      date,
      morningTimeIn: morning.timeInAt ? formatLocalTime(morning.timeInAt) : '',
      morningTimeOut: morning.timeOutAt ? formatLocalTime(morning.timeOutAt) : '',
      afternoonTimeIn: afternoon.timeInAt ? formatLocalTime(afternoon.timeInAt) : '',
      afternoonTimeOut: afternoon.timeOutAt ? formatLocalTime(afternoon.timeOutAt) : '',
      hoursDisplay,
      dailyCompletedSeconds,
      tasks: taskParts.join(' / '),
    });
  }

  return {
    month,
    year,
    monthLabel: `${getMonthName(month).toUpperCase()} ${year}`,
    daysInMonth,
    recordsByDay,
    daysRecorded,
    monthlyTotalSeconds,
    monthlyTotalHours: secondsToDisplayHours(monthlyTotalSeconds),
    rows,
  };
}

/**
 * Generates the exact 31-day single-page Tempus System DTTR PDF matching the reference layout:
 * - ON-THE-JOB TRAINING PROGRAM / Official Trainee Daily Attendance & Tasks Record · System Template
 * - Emerald horizontal rule
 * - DAILY TIME & TASKS RECORD (DTTR)
 * - NAME / INDUSTRY / AGENCY NAME / DEPARTMENT / MONTH / Official Hour Of Arrival And Departure
 * - Table: DAY | AM (ARRIVAL / DEPARTURE) | PM (ARRIVAL / DEPARTURE) | NO. OF HRS | TASKS / ASSIGNMENTS PERFORMED
 * - Rows 1..daysInMonth (31 for Dec/etc.)
 * - TOTAL NO. OF HOURS boxed readout
 * - Certification statement + Student's Signature / HTE Supervisor's Name & Signature
 */
export async function generateSystemDttrPdfBuffer(
  context: DttrDataContext & {
    month?: number;
    year?: number;
    headerOverrides?: SystemDttrHeaderOverrides;
  },
): Promise<GeneratedPdfResult> {
  const inferred = parseYearMonth(context.dateFrom || context.dateTo || '');
  const month = context.month ?? inferred.month;
  const year = context.year ?? inferred.year;

  const monthData = buildSystemDttrMonthData(
    context.allRecords,
    month,
    year,
    context.dateFrom,
    context.dateTo,
  );

  // Compute cumulative completed hours across all saved records up to end of selected month (or dateTo)
  const monthEnd = `${year}-${String(month + 1).padStart(2, '0')}-${String(monthData.daysInMonth).padStart(2, '0')}`;
  const cutoff = context.dateTo && context.dateTo < monthEnd ? context.dateTo : monthEnd;
  let cumulativeSeconds = 0;
  for (const rec of context.allRecords) {
    if (rec.date > cutoff) continue;
    const { morning, afternoon } = getNormalizedSessions(rec);
    const mSec =
      morning.timeInAt && morning.timeOutAt ? Math.max(0, morning.workingDurationSeconds) : 0;
    const aSec =
      afternoon.timeInAt && afternoon.timeOutAt ? Math.max(0, afternoon.workingDurationSeconds) : 0;
    cumulativeSeconds += mSec + aSec;
  }

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  // Title block
  let y = PAGE_HEIGHT - 34;
  drawCenteredText(page, 'ON-THE-JOB TRAINING PROGRAM', y, 13, fontBold, NAVY);
  y -= 11;
  drawCenteredText(
    page,
    'Official Trainee Daily Attendance & Tasks Record · System Template',
    y,
    7.2,
    font,
    SLATE,
  );

  // Emerald rule
  y -= 7;
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1.4,
    color: EMERALD,
  });

  // Form heading
  y -= 16;
  drawCenteredText(page, 'DAILY TIME & TASKS RECORD (DTTR)', y, 10.5, fontBold, INK);

  const profile = context.profile;
  const overrides = context.headerOverrides;

  const studentName = (overrides?.studentName ?? context.studentName ?? '').trim();
  const defaultAgency = [profile?.company.companyName, profile?.company.department]
    .filter(Boolean)
    .join(' / ');
  const agencyName = (overrides?.agencyAndDepartment ?? defaultAgency).trim();

  const amArr = (overrides?.amArrival ?? '8:00 AM').trim();
  const amDep = (overrides?.amDeparture ?? '12:00 PM').trim();
  const pmArr = (overrides?.pmArrival ?? '1:00 PM').trim();
  const pmDep = (overrides?.pmDeparture ?? '5:00 PM').trim();

  const lineCenterWidth = 280;
  const lineStartX = (PAGE_WIDTH - lineCenterWidth) / 2;
  const lineEndX = lineStartX + lineCenterWidth;

  // NAME
  y -= 15;
  if (studentName) {
    drawCenteredText(page, fitText(studentName, fontBold, 8.8, lineCenterWidth - 10), y, 8.8, fontBold, INK);
  }
  y -= 3;
  page.drawLine({ start: { x: lineStartX, y }, end: { x: lineEndX, y }, thickness: 0.7, color: LINE_BLACK });
  y -= 8;
  drawCenteredText(page, 'NAME', y, 6.2, fontBold, INK);

  // INDUSTRY / AGENCY NAME / DEPARTMENT
  y -= 13;
  if (agencyName) {
    drawCenteredText(page, fitText(agencyName, fontBold, 8.5, lineCenterWidth - 10), y, 8.5, fontBold, INK);
  }
  y -= 3;
  page.drawLine({ start: { x: lineStartX, y }, end: { x: lineEndX, y }, thickness: 0.7, color: LINE_BLACK });
  y -= 8;
  drawCenteredText(page, 'INDUSTRY / AGENCY NAME / DEPARTMENT', y, 6.2, fontBold, INK);

  // MONTH
  y -= 13;
  drawCenteredText(page, monthData.monthLabel, y, 8.5, fontBold, INK);
  const monthLineW = 140;
  y -= 3;
  page.drawLine({
    start: { x: (PAGE_WIDTH - monthLineW) / 2, y },
    end: { x: (PAGE_WIDTH + monthLineW) / 2, y },
    thickness: 0.7,
    color: LINE_BLACK,
  });
  y -= 8;
  drawCenteredText(page, 'MONTH', y, 6.2, fontBold, INK);

  // Official Hour Of Arrival And Departure
  y -= 12;
  const slotW = 46;
  const dashGap = 12;
  const totalSlotsW = slotW * 4 + dashGap * 3;
  const slotStartX = (PAGE_WIDTH - totalSlotsW) / 2;
  const slots = [amArr, amDep, pmArr, pmDep];
  slots.forEach((val, idx) => {
    const sx = slotStartX + idx * (slotW + dashGap);
    const valW = fontBold.widthOfTextAtSize(val, 7.2);
    page.drawText(val, { x: sx + (slotW - valW) / 2, y, size: 7.2, font: fontBold, color: INK });
    page.drawLine({ start: { x: sx, y: y - 2 }, end: { x: sx + slotW, y: y - 2 }, thickness: 0.65, color: LINE_BLACK });
    if (idx < 3) {
      page.drawText('-', { x: sx + slotW + 4.5, y: y - 1, size: 7.2, font: fontBold, color: INK });
    }
  });
  y -= 10;
  drawCenteredText(page, 'Official Hour Of Arrival And Departure', y, 6.2, fontBold, INK);

  // Grid Table (DAY | AM (ARRIVAL / DEPARTURE) | PM (ARRIVAL / DEPARTURE) | NO. OF HRS | TASKS / ASSIGNMENTS PERFORMED)
  y -= 10;
  const colDay = 30;
  const colTime = 50; // x4 = 200
  const colHrs = 46;
  const colTasks = CONTENT_WIDTH - (colDay + colTime * 4 + colHrs); // 272

  const xDay = MARGIN_X;
  const xAmIn = xDay + colDay;
  const xAmOut = xAmIn + colTime;
  const xPmIn = xAmOut + colTime;
  const xPmOut = xPmIn + colTime;
  const xHrs = xPmOut + colTime;
  const xTasks = xHrs + colHrs;
  const xEnd = MARGIN_X + CONTENT_WIDTH;

  const headerTop = y;
  const headerH1 = 13;
  const headerH2 = 13;
  const headerTotalH = headerH1 + headerH2;
  const headerMid = headerTop - headerH1;
  const headerBottom = headerTop - headerTotalH;

  // Outer header rect
  page.drawRectangle({
    x: MARGIN_X,
    y: headerBottom,
    width: CONTENT_WIDTH,
    height: headerTotalH,
    borderColor: LINE_BLACK,
    borderWidth: 0.85,
  });

  // Vertical header dividers
  [xAmIn, xPmIn, xHrs, xTasks].forEach((vx) => {
    page.drawLine({ start: { x: vx, y: headerTop }, end: { x: vx, y: headerBottom }, thickness: 0.7, color: LINE_BLACK });
  });
  // Sub-column dividers (AM & PM middle)
  [xAmOut, xPmOut].forEach((vx) => {
    page.drawLine({ start: { x: vx, y: headerMid }, end: { x: vx, y: headerBottom }, thickness: 0.65, color: LINE_BLACK });
  });
  // Horizontal divider under AM / PM
  page.drawLine({ start: { x: xAmIn, y: headerMid }, end: { x: xHrs, y: headerMid }, thickness: 0.65, color: LINE_BLACK });

  const centerInCell = (text: string, left: number, width: number, cy: number, size: number, f: PDFFont) => {
    const tw = f.widthOfTextAtSize(text, size);
    page.drawText(text, { x: left + (width - tw) / 2, y: cy, size, font: f, color: INK });
  };

  centerInCell('DAY', xDay, colDay, headerBottom + 10, 6.8, fontBold);
  centerInCell('AM', xAmIn, colTime * 2, headerMid + 3.8, 6.8, fontBold);
  centerInCell('PM', xPmIn, colTime * 2, headerMid + 3.8, 6.8, fontBold);
  centerInCell('ARRIVAL', xAmIn, colTime, headerBottom + 3.8, 6.0, fontBold);
  centerInCell('DEPARTURE', xAmOut, colTime, headerBottom + 3.8, 6.0, fontBold);
  centerInCell('ARRIVAL', xPmIn, colTime, headerBottom + 3.8, 6.0, fontBold);
  centerInCell('DEPARTURE', xPmOut, colTime, headerBottom + 3.8, 6.0, fontBold);
  centerInCell('NO. OF HRS', xHrs, colHrs, headerBottom + 10, 6.0, fontBold);
  page.drawText('TASKS / ASSIGNMENTS PERFORMED', {
    x: xTasks + 6,
    y: headerBottom + 10,
    size: 6.2,
    font: fontBold,
    color: INK,
  });

  // Body rows (1..daysInMonth, compact height so all 31 rows fit comfortably on 1 page)
  const rowH = 14.2;
  let ry = headerBottom;

  for (const row of monthData.rows) {
    const rowBottom = ry - rowH;
    page.drawRectangle({
      x: MARGIN_X,
      y: rowBottom,
      width: CONTENT_WIDTH,
      height: rowH,
      borderColor: LINE_BLACK,
      borderWidth: 0.55,
    });

    [xAmIn, xAmOut, xPmIn, xPmOut, xHrs, xTasks].forEach((vx) => {
      page.drawLine({ start: { x: vx, y: ry }, end: { x: vx, y: rowBottom }, thickness: 0.55, color: LINE_BLACK });
    });

    const textY = rowBottom + 4.2;
    const hasData =
      row.morningTimeIn || row.morningTimeOut || row.afternoonTimeIn || row.afternoonTimeOut || row.tasks;

    centerInCell(String(row.day), xDay, colDay, textY, 6.8, hasData ? fontBold : font);
    if (row.morningTimeIn) centerInCell(row.morningTimeIn, xAmIn, colTime, textY, 6.6, font);
    if (row.morningTimeOut) centerInCell(row.morningTimeOut, xAmOut, colTime, textY, 6.6, font);
    if (row.afternoonTimeIn) centerInCell(row.afternoonTimeIn, xPmIn, colTime, textY, 6.6, font);
    if (row.afternoonTimeOut) centerInCell(row.afternoonTimeOut, xPmOut, colTime, textY, 6.6, font);
    if (row.hoursDisplay) centerInCell(row.hoursDisplay, xHrs, colHrs, textY, 6.8, fontBold);
    if (row.tasks) {
      page.drawText(fitText(row.tasks, font, 6.6, colTasks - 10), {
        x: xTasks + 5,
        y: textY,
        size: 6.6,
        font,
        color: INK,
      });
    }

    ry = rowBottom;
  }

  // TOTAL NO. OF HOURS boxed readout
  const totalBoxW = 128;
  const totalBoxH = 18;
  const totalBoxTop = ry - 6;
  const totalBoxBottom = totalBoxTop - totalBoxH;
  page.drawRectangle({
    x: MARGIN_X,
    y: totalBoxBottom,
    width: totalBoxW,
    height: totalBoxH,
    borderColor: LINE_BLACK,
    borderWidth: 0.9,
  });
  page.drawText('TOTAL NO. OF HOURS:', {
    x: MARGIN_X + 6,
    y: totalBoxBottom + 6,
    size: 6.6,
    font: fontBold,
    color: INK,
  });
  const totalText = monthData.monthlyTotalHours.toFixed(1);
  page.drawText(totalText, {
    x: MARGIN_X + 90,
    y: totalBoxBottom + 6,
    size: 7.4,
    font: fontBold,
    color: INK,
  });
  page.drawLine({
    start: { x: MARGIN_X + 86, y: totalBoxBottom + 4 },
    end: { x: MARGIN_X + totalBoxW - 6, y: totalBoxBottom + 4 },
    thickness: 0.6,
    color: LINE_BLACK,
  });

  // Certification statement
  const certY = totalBoxBottom - 16;
  page.drawText(
    'I hereby certify on my honor that the above is a true and correct report of hours and assignments/tasks performed, a record of which was made daily at the time of arrival and departure from the office.',
    {
      x: MARGIN_X,
      y: certY,
      size: 6.0,
      font: fontItalic,
      color: INK,
      maxWidth: CONTENT_WIDTH,
    },
  );

  // Signature lines
  const sigLineY = certY - 32;
  const sigW = 215;
  const leftSigStart = MARGIN_X + 6;
  const rightSigStart = xEnd - sigW - 6;

  page.drawLine({
    start: { x: leftSigStart, y: sigLineY },
    end: { x: leftSigStart + sigW, y: sigLineY },
    thickness: 0.75,
    color: LINE_BLACK,
  });
  centerInCell("Student's Signature", leftSigStart, sigW, sigLineY - 9, 6.8, fontBold);

  page.drawLine({
    start: { x: rightSigStart, y: sigLineY },
    end: { x: rightSigStart + sigW, y: sigLineY },
    thickness: 0.75,
    color: LINE_BLACK,
  });
  centerInCell("HTE Supervisor's Name & Signature", rightSigStart, sigW, sigLineY - 9, 6.8, fontBold);

  // Bottom emerald divider & subtle footer
  const footerLineY = 30;
  page.drawLine({
    start: { x: MARGIN_X, y: footerLineY },
    end: { x: xEnd, y: footerLineY },
    thickness: 1.0,
    color: EMERALD,
  });
  page.drawText('Tempus Standalone · Built-in System Template', {
    x: MARGIN_X,
    y: footerLineY - 10,
    size: 6.2,
    font,
    color: SLATE,
  });
  const rightNote = 'Not an official school form unless approved';
  page.drawText(rightNote, {
    x: xEnd - font.widthOfTextAtSize(rightNote, 6.2),
    y: footerLineY - 10,
    size: 6.2,
    font,
    color: SLATE,
  });

  const savedBytes = await doc.save();
  const pdfData = savedBytes.buffer.slice(
    savedBytes.byteOffset,
    savedBytes.byteOffset + savedBytes.byteLength,
  ) as ArrayBuffer;

  return {
    pdfData,
    fileSize: pdfData.byteLength,
    pageCount: 1,
    totalRenderedHours: monthData.monthlyTotalHours,
    cumulativeOjtHours: secondsToDisplayHours(cumulativeSeconds),
    recordsIncluded: monthData.daysRecorded,
  };
}
