import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  autoMapAcroFormFields,
  resolveDttrFieldValue,
  calculateDttrRangeSummary,
  type PdfTextItemBounds,
} from './dttrFields';
import { extractPdfTextItems, inspectPdfTemplate } from './dttrPdfService';
import { buildSystemDttrMonthData, getMonthName } from './dttrSystemTemplate';
import { formatTime12Hour, parseTimeToMinutes } from './scheduleCalculations';
import type { AttendanceRecord } from '../types/attendance';
import type { OjtProfileRecord, WorkingScheduleData } from '../types/onboarding';

export interface OfficialScheduleSlots {
  amArrival: string;
  amDeparture: string;
  pmArrival: string;
  pmDeparture: string;
  isConfigured: boolean;
}

/**
 * Derives Official Working Schedule AM/PM slots strictly from the saved Phase 3
 * onboarding WorkingScheduleData — NEVER from actual attendance records.
 * Returns blank strings when schedule is missing or flexible.
 */
export function deriveOfficialScheduleSlots(
  schedule: WorkingScheduleData | null | undefined,
): OfficialScheduleSlots {
  if (!schedule || schedule.scheduleType !== 'fixed') {
    return {
      amArrival: '',
      amDeparture: '',
      pmArrival: '',
      pmDeparture: '',
      isConfigured: false,
    };
  }

  const inMins = parseTimeToMinutes(schedule.defaultTimeIn);
  const outMins = parseTimeToMinutes(schedule.defaultTimeOut);
  if (inMins === null || outMins === null || outMins <= inMins) {
    return {
      amArrival: '',
      amDeparture: '',
      pmArrival: '',
      pmDeparture: '',
      isConfigured: false,
    };
  }

  const amArrival = formatTime12Hour(schedule.defaultTimeIn);
  const pmDeparture = formatTime12Hour(schedule.defaultTimeOut);

  const breakMins =
    Number.isFinite(schedule.defaultBreakMinutes) && schedule.defaultBreakMinutes > 0
      ? Math.round(schedule.defaultBreakMinutes)
      : 0;

  if (breakMins === 0) {
    return {
      amArrival,
      amDeparture: '',
      pmArrival: '',
      pmDeparture,
      isConfigured: true,
    };
  }

  // Standard lunch midpoint (e.g. 08:00–17:00 w/ 60m break -> 12:00 PM / 1:00 PM)
  const rawMid = Math.round((inMins + outMins - breakMins) / 2);
  const lunchStartMins = rawMid >= inMins && rawMid < outMins ? rawMid : inMins + 240;
  const lunchEndMins = lunchStartMins + breakMins;

  const to24 = (totalMins: number) => {
    const clamped = ((totalMins % 1440) + 1440) % 1440;
    const h = String(Math.floor(clamped / 60)).padStart(2, '0');
    const m = String(clamped % 60).padStart(2, '0');
    return `${h}:${m}`;
  };

  return {
    amArrival,
    amDeparture: formatTime12Hour(to24(lunchStartMins)),
    pmArrival: formatTime12Hour(to24(lunchEndMins)),
    pmDeparture,
    isConfigured: true,
  };
}

export interface AutoPopulateInput {
  pdfData: ArrayBuffer;
  profile: OjtProfileRecord | null;
  workingSchedule?: WorkingScheduleData | null;
  studentName?: string;
  allRecords: AttendanceRecord[];
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  year: number;
}

export interface AutoPopulateResult {
  pdfData: ArrayBuffer;
  fileSize: number;
  pageCount: number;
  totalRenderedHours: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
  placedCount: number;
  recognizedFields: string[];
  warnings: string[];
}

interface DetectedColumn {
  x: number;
  width: number;
  centerX: number;
}

export interface DetectedTableStructure {
  pageIndex: number;
  dayRows: Map<number, { y: number; height: number }>;
  columns: {
    amIn?: DetectedColumn;
    amOut?: DetectedColumn;
    pmIn?: DetectedColumn;
    pmOut?: DetectedColumn;
    hours?: DetectedColumn;
    tasks?: DetectedColumn;
  };
  totalHoursLabel?: PdfTextItemBounds;
}

function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let clipped = clean;
  while (clipped.length > 1 && font.widthOfTextAtSize(`${clipped}…`, size) > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

function normalizeLabel(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Strips AM/PM suffix for compact uploaded DTTR display without altering stored timestamps.
 * Examples: "8:00 AM" -> "8:00", "12:00 PM" -> "12:00", "1:00 PM" -> "1:00", "5:00 PM" -> "5:00".
 */
export function stripMeridiem(timeText: string): string {
  return timeText.replace(/\s*\b(AM|PM)\b/gi, '').trim();
}

/**
 * Analyzes PDF text items to locate day rows (1..31) and AM/PM/Hours/Tasks columns
 * in a flat or text-based school DTR PDF without modifying the original document.
 */
export function detectAttendanceTableStructure(
  items: PdfTextItemBounds[],
): DetectedTableStructure | null {
  // Group items by page
  const byPage = new Map<number, PdfTextItemBounds[]>();
  for (const item of items) {
    const list = byPage.get(item.pageIndex) ?? [];
    list.push(item);
    byPage.set(item.pageIndex, list);
  }

  for (const [pageIndex, pageItems] of byPage.entries()) {
    // 1. Find vertical column of day numbers (1..31)
    const numericCandidates = pageItems.filter((item) => {
      const t = item.text.trim();
      return /^(?:[1-9]|[12]\d|3[01])$/.test(t);
    });

    if (numericCandidates.length < 5) continue;

    // Cluster by X coordinate (bucket width ~0.04)
    const xBuckets = new Map<number, PdfTextItemBounds[]>();
    for (const cand of numericCandidates) {
      const bucket = Math.round(cand.x / 0.04);
      const list = xBuckets.get(bucket) ?? [];
      list.push(cand);
      xBuckets.set(bucket, list);
    }

    // Pick the leftmost bucket that contains at least 5 distinct day numbers
    const sortedBuckets = Array.from(xBuckets.entries()).sort((a, b) => a[0] - b[0]);
    let bestDayItems: PdfTextItemBounds[] | null = null;
    for (const [, bucketItems] of sortedBuckets) {
      const uniqueDays = new Set(bucketItems.map((b) => Number(b.text.trim())));
      if (uniqueDays.size >= 5 && (!bestDayItems || uniqueDays.size > new Set(bestDayItems.map((b) => Number(b.text.trim()))).size)) {
        bestDayItems = bucketItems;
      }
    }

    if (!bestDayItems) continue;

    const dayRows = new Map<number, { y: number; height: number }>();
    for (const d of bestDayItems) {
      const dayNum = Number(d.text.trim());
      if (!dayRows.has(dayNum)) {
        dayRows.set(dayNum, { y: d.y, height: d.height });
      }
    }

    const firstRowY = Math.min(...Array.from(dayRows.values()).map((r) => r.y));
    const dayX = Math.min(...bestDayItems.map((d) => d.x));

    // 2. Inspect column headers strictly above the first day row
    const headerItems = pageItems.filter((item) => item.y < firstRowY && item.y > Math.max(0, firstRowY - 0.14));

    const amHeaders = headerItems.filter((h) => /^am$|^morning$/.test(normalizeLabel(h.text)));
    const pmHeaders = headerItems.filter((h) => /^pm$|^afternoon$/.test(normalizeLabel(h.text)));

    const arrivalItems = headerItems
      .filter((h) => /^(arrival|in|time\s*in)$/.test(normalizeLabel(h.text)))
      .sort((a, b) => a.x - b.x);
    const departureItems = headerItems
      .filter((h) => /^(departure|depart|out|time\s*out)$/.test(normalizeLabel(h.text)))
      .sort((a, b) => a.x - b.x);

    const columns: DetectedTableStructure['columns'] = {};

    // Direct explicit headers first (e.g. "AM Arrival", "AM Time In")
    // Exclude "Official Hour Of Arrival And Departure" subtitle so it never hijacks the Hours column!
    for (const h of headerItems) {
      const n = normalizeLabel(h.text);
      if (/\bofficial\b/.test(n) || /\barrival\s+and\s+departure\b/.test(n)) {
        continue;
      }
      const col: DetectedColumn = { x: h.x, width: Math.max(0.05, h.width), centerX: h.x + h.width / 2 };
      if (/\b(am|morning)\b.*\b(arrival|in)\b/.test(n) && !columns.amIn) {
        columns.amIn = col;
      } else if (/\b(am|morning)\b.*\b(departure|depart|out)\b/.test(n) && !columns.amOut) {
        columns.amOut = col;
      } else if (/\b(pm|afternoon)\b.*\b(arrival|in)\b/.test(n) && !columns.pmIn) {
        columns.pmIn = col;
      } else if (/\b(pm|afternoon)\b.*\b(departure|depart|out)\b/.test(n) && !columns.pmOut) {
        columns.pmOut = col;
      } else if (
        /\b(no\s*of\s*hrs?|no\s*hours?|no\s*of\s*hours?|total\s*hours?|hours?|hrs?)\b/.test(n) &&
        !/\btotal\s*no/.test(n) &&
        !columns.hours
      ) {
        columns.hours = col;
      } else if (/\b(tasks?|assignments?|activities|work\s*performed|accomplished)\b/.test(n) && !columns.tasks) {
        columns.tasks = { x: h.x, width: Math.max(0.24, 0.94 - h.x), centerX: h.x + Math.max(0.24, 0.94 - h.x) / 2 };
      }
    }

    // Paired sub-column headers under AM / PM (e.g. ARRIVAL / DEPARTURE repeated twice)
    const amCenter = amHeaders[0] ? amHeaders[0].x + amHeaders[0].width / 2 : null;
    const pmCenter = pmHeaders[0] ? pmHeaders[0].x + pmHeaders[0].width / 2 : null;

    if (arrivalItems.length >= 2 && (!columns.amIn || !columns.pmIn)) {
      if (!columns.amIn) {
        const a = arrivalItems[0];
        columns.amIn = { x: a.x, width: Math.max(0.06, a.width), centerX: a.x + a.width / 2 };
      }
      if (!columns.pmIn) {
        const a = arrivalItems[1];
        columns.pmIn = { x: a.x, width: Math.max(0.06, a.width), centerX: a.x + a.width / 2 };
      }
    } else if (arrivalItems.length === 1 && !columns.amIn && amCenter !== null && pmCenter !== null) {
      const a = arrivalItems[0];
      const cx = a.x + a.width / 2;
      if (Math.abs(cx - amCenter) <= Math.abs(cx - pmCenter)) {
        columns.amIn = { x: a.x, width: Math.max(0.06, a.width), centerX: cx };
      } else {
        columns.pmIn = { x: a.x, width: Math.max(0.06, a.width), centerX: cx };
      }
    }

    if (departureItems.length >= 2 && (!columns.amOut || !columns.pmOut)) {
      if (!columns.amOut) {
        const d = departureItems[0];
        columns.amOut = { x: d.x, width: Math.max(0.06, d.width), centerX: d.x + d.width / 2 };
      }
      if (!columns.pmOut) {
        const d = departureItems[1];
        columns.pmOut = { x: d.x, width: Math.max(0.06, d.width), centerX: d.x + d.width / 2 };
      }
    }

    // Enforce strict geometric column ordering: amIn < amOut < pmIn < pmOut < hours < tasks
    // Guarantees "No. of Hours" never overlaps or drifts into "Tasks / Assignments Performed"
    if (columns.pmOut && columns.tasks) {
      const gapStart = columns.pmOut.x + columns.pmOut.width;
      const gapEnd = columns.tasks.x;
      if (gapEnd > gapStart) {
        if (
          !columns.hours ||
          columns.hours.centerX <= columns.pmOut.centerX ||
          columns.hours.centerX >= columns.tasks.x
        ) {
          const gapWidth = Math.max(0.04, gapEnd - gapStart);
          columns.hours = {
            x: gapStart,
            width: gapWidth,
            centerX: gapStart + gapWidth / 2,
          };
        }
      }
    }

    // Refine tasks column width so it doesn't cross past the right margin
    if (columns.tasks && dayX < columns.tasks.x) {
      columns.tasks.width = Math.max(0.18, 0.94 - columns.tasks.x);
    }

    const totalHoursLabel = pageItems.find((item) =>
      /\btotal\s*(no\s*of\s*)?hours?\b/.test(normalizeLabel(item.text)) && item.y > firstRowY,
    );

    if (Object.keys(columns).length > 0) {
      return { pageIndex, dayRows, columns, totalHoursLabel };
    }
  }

  return null;
}

function drawCenteredInColumn(
  page: PDFPage,
  text: string,
  col: DetectedColumn,
  normY: number,
  normH: number,
  font: PDFFont,
  size: number,
): void {
  if (!text) return;
  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const maxW = Math.max(24, col.width * pageW - 2);
  let drawSize = size;
  let tw = font.widthOfTextAtSize(text, drawSize);
  while (tw > maxW && drawSize > 6) {
    drawSize -= 0.4;
    tw = font.widthOfTextAtSize(text, drawSize);
  }
  const cx = col.centerX * pageW;
  const x = cx - tw / 2;
  const yTop = pageH - normY * pageH;
  const y = yTop - normH * pageH + Math.max(0.5, (normH * pageH - drawSize) / 2);
  page.drawText(text, { x, y, size: drawSize, font, color: rgb(0, 0, 0) });
}

function drawLeftInColumn(
  page: PDFPage,
  text: string,
  col: DetectedColumn,
  normY: number,
  normH: number,
  font: PDFFont,
  size: number,
): void {
  if (!text) return;
  const pageW = page.getWidth();
  const pageH = page.getHeight();
  const maxW = Math.max(40, col.width * pageW - 6);
  const clipped = fitText(text, font, size, maxW);
  const x = col.x * pageW + 3;
  const yTop = pageH - normY * pageH;
  const y = yTop - normH * pageH + Math.max(0.5, (normH * pageH - size) / 2);
  page.drawText(clipped, { x, y, size, font, color: rgb(0, 0, 0) });
}

/**
 * Automatically analyzes and populates an uploaded DTR PDF template using existing
 * Phase 3 onboarding data and real IndexedDB attendance records.
 * Preserves the original uploaded PDF visually (dimensions, orientation, table, borders).
 */
export async function autoPopulateUploadedDtr(
  input: AutoPopulateInput,
): Promise<AutoPopulateResult> {
  const { pdfData, profile, workingSchedule, studentName = '', allRecords, month, year } = input;
  const resolvedStudentName = studentName.trim() || profile?.academic.studentFullName?.trim() || '';
  const officialSchedule = deriveOfficialScheduleSlots(workingSchedule);
  const monthData = buildSystemDttrMonthData(allRecords, month, year);
  const dateFrom = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const dateTo = `${year}-${String(month + 1).padStart(2, '0')}-${String(monthData.daysInMonth).padStart(2, '0')}`;
  const rangeSummary = calculateDttrRangeSummary(allRecords, dateFrom, dateTo);

  const inspection = await inspectPdfTemplate(pdfData);
  const doc = await PDFDocument.load(new Uint8Array(pdfData));
  const pageCount = doc.getPageCount();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const recognizedFields: string[] = [];
  const warnings: string[] = [];
  let placedCount = 0;

  // 1. Fill recognizable AcroForm fields when present
  let formUsed = false;
  if (inspection.hasFormFields) {
    try {
      const form = doc.getForm();
      const autoMapped = autoMapAcroFormFields(inspection.formFieldNames);
      for (const m of autoMapped) {
        if (!m.formFieldName) continue;
        const val = resolveDttrFieldValue(
          m.fieldKey,
          { profile, studentName: resolvedStudentName, allRecords, dateFrom, dateTo },
          rangeSummary,
          m.attendanceRowIndex ?? 0,
        );
        try {
          const tf = form.getTextField(m.formFieldName);
          tf.setText(val);
          formUsed = true;
          if (val) {
            placedCount += 1;
            if (!recognizedFields.includes(m.label)) recognizedFields.push(m.label);
          }
        } catch {
          // Ignore non-text form fields
        }
      }
      if (formUsed) {
        try {
          form.updateFieldAppearances(helvetica);
        } catch {
          // Ignore custom widget appearance errors
        }
      }
    } catch {
      // Ignore AcroForm access errors and fall through to text-layer recognition
    }
  }

  // 2. Analyze text layer for flat / non-fillable PDFs (or header labels & day rows)
  const textItems = await extractPdfTextItems(pdfData);
  if (textItems.length === 0 && !formUsed) {
    warnings.push(
      'This PDF appears to be scanned or image-only (no readable text or fillable fields). Tempus cannot safely guess column positions on scanned images — use Advanced Field Mapping or the System Template instead.',
    );
  } else if (textItems.length > 0) {
    const table = detectAttendanceTableStructure(textItems);
    const firstPageItems = textItems.filter((it) => it.pageIndex === (table?.pageIndex ?? 0));
    const targetPage = doc.getPage(table?.pageIndex ?? 0);
    const pageW = targetPage.getWidth();
    const pageH = targetPage.getHeight();

    // Helper: draw a static header value right above/beside a recognized label
    const drawStaticHeaderAboveOrBeside = (labelItem: PdfTextItemBounds, value: string, fieldLabel: string) => {
      if (!value.trim()) return;
      const maxW = Math.min(300, pageW * 0.48);
      const clipped = fitText(value, helveticaBold, 10.2, maxW);
      const tw = helveticaBold.widthOfTextAtSize(clipped, 10.2);
      // Center value slightly above the label (standard school DTTR style)
      const labelCenterX = (labelItem.x + labelItem.width / 2) * pageW;
      const x = Math.max(18, Math.min(pageW - tw - 18, labelCenterX - tw / 2));
      const y = pageH - labelItem.y * pageH + 4;
      targetPage.drawText(clipped, { x, y, size: 10.2, font: helveticaBold, color: rgb(0, 0, 0) });
      placedCount += 1;
      if (!recognizedFields.includes(fieldLabel)) recognizedFields.push(fieldLabel);
    };

    const agencyValue = [profile?.company.companyName, profile?.company.department]
      .filter(Boolean)
      .join(' / ');

    const headerLimitY = table
      ? Math.max(0.05, Math.min(...Array.from(table.dayRows.values()).map((r) => r.y)) - 0.04)
      : 0.4;

    const placedHeaderKinds = new Set<string>();
    for (const item of firstPageItems) {
      if (item.y > headerLimitY) continue;
      const n = normalizeLabel(item.text);

      if (!placedHeaderKinds.has('name') && /^(name|full\s*name|student\s*name|trainee\s*name)$/.test(n)) {
        if (resolvedStudentName) {
          drawStaticHeaderAboveOrBeside(item, resolvedStudentName, 'Student Full Name');
          placedHeaderKinds.add('name');
        }
      } else if (!placedHeaderKinds.has('company') && /\b(company|industry|agency|hte)\b/.test(n) && !/supervisor/.test(n)) {
        if (agencyValue) {
          drawStaticHeaderAboveOrBeside(item, agencyValue, 'Company / Department');
          placedHeaderKinds.add('company');
        }
      } else if (!placedHeaderKinds.has('school') && /^(school|university|college)$/.test(n)) {
        if (profile?.academic.schoolName) {
          drawStaticHeaderAboveOrBeside(item, profile.academic.schoolName, 'School');
          placedHeaderKinds.add('school');
        }
      } else if (!placedHeaderKinds.has('month') && /^month$/.test(n)) {
        drawStaticHeaderAboveOrBeside(item, `${getMonthName(month).toUpperCase()} ${year}`, 'Month');
        placedHeaderKinds.add('month');
      } else if (
        !placedHeaderKinds.has('officialSchedule') &&
        /\b(official\s*hour|official\s*time|working\s*schedule|scheduled\s*time|am\s*schedule|pm\s*schedule)\b/.test(n)
      ) {
        if (officialSchedule.isConfigured) {
          const scheduleText = [
            officialSchedule.amArrival,
            officialSchedule.amDeparture,
            officialSchedule.pmArrival,
            officialSchedule.pmDeparture,
          ]
            .filter(Boolean)
            .join(' - ');
          drawStaticHeaderAboveOrBeside(item, scheduleText, 'Official Working Schedule');
          placedHeaderKinds.add('officialSchedule');
        } else {
          warnings.push(
            'Official Working Schedule section detected, but no fixed onboarding schedule is configured. Leaving it blank.',
          );
          placedHeaderKinds.add('officialSchedule');
        }
      }
    }

    // Populate detected attendance table rows
    if (table) {
      const { amIn, amOut, pmIn, pmOut, hours, tasks } = table.columns;
      if (!amIn || !amOut) warnings.push('Morning AM Arrival/Departure column could not be confidently recognized.');
      if (!pmIn || !pmOut) warnings.push('Afternoon PM Arrival/Departure column could not be confidently recognized.');
      if (!hours) warnings.push('Total Hours / No. of Hrs column could not be confidently recognized.');
      if (!tasks) warnings.push('Tasks / Assignments column could not be confidently recognized.');

      const tablePage = doc.getPage(table.pageIndex);
      for (const row of monthData.rows) {
        const pos = table.dayRows.get(row.day);
        if (!pos) continue;
        if (!row.morningTimeIn && !row.morningTimeOut && !row.afternoonTimeIn && !row.afternoonTimeOut && !row.tasks) {
          continue;
        }

        if (amIn && row.morningTimeIn) {
          drawCenteredInColumn(tablePage, stripMeridiem(row.morningTimeIn), amIn, pos.y, pos.height, helveticaBold, 8.4);
          placedCount += 1;
          if (!recognizedFields.includes('Morning Time In')) recognizedFields.push('Morning Time In');
        }
        if (amOut && row.morningTimeOut) {
          drawCenteredInColumn(tablePage, stripMeridiem(row.morningTimeOut), amOut, pos.y, pos.height, helveticaBold, 8.4);
          placedCount += 1;
          if (!recognizedFields.includes('Morning Time Out')) recognizedFields.push('Morning Time Out');
        }
        if (pmIn && row.afternoonTimeIn) {
          drawCenteredInColumn(tablePage, stripMeridiem(row.afternoonTimeIn), pmIn, pos.y, pos.height, helveticaBold, 8.4);
          placedCount += 1;
          if (!recognizedFields.includes('Afternoon Time In')) recognizedFields.push('Afternoon Time In');
        }
        if (pmOut && row.afternoonTimeOut) {
          drawCenteredInColumn(tablePage, stripMeridiem(row.afternoonTimeOut), pmOut, pos.y, pos.height, helveticaBold, 8.4);
          placedCount += 1;
          if (!recognizedFields.includes('Afternoon Time Out')) recognizedFields.push('Afternoon Time Out');
        }
        if (hours && row.hoursDisplay) {
          drawCenteredInColumn(tablePage, row.hoursDisplay, hours, pos.y, pos.height, helveticaBold, 8.8);
          placedCount += 1;
          if (!recognizedFields.includes('Completed Hours')) recognizedFields.push('Completed Hours');
        }
        if (tasks && row.tasks) {
          drawLeftInColumn(tablePage, row.tasks, tasks, pos.y, pos.height, helvetica, 8.0);
          placedCount += 1;
          if (!recognizedFields.includes('Tasks Accomplished')) recognizedFields.push('Tasks Accomplished');
        }
      }

      if (table.totalHoursLabel && monthData.monthlyTotalHours > 0) {
        const lbl = table.totalHoursLabel;
        const tx = (lbl.x + lbl.width + 0.015) * pageW;
        const ty = pageH - (lbl.y + lbl.height * 0.8) * pageH;
        tablePage.drawText(monthData.monthlyTotalHours.toFixed(1), {
          x: Math.min(pageW - 44, tx),
          y: ty,
          size: 9.8,
          font: helveticaBold,
          color: rgb(0, 0, 0),
        });
        placedCount += 1;
        if (!recognizedFields.includes('Monthly Total Hours')) {
          recognizedFields.push('Monthly Total Hours');
        }
      }
    } else if (!formUsed) {
      warnings.push(
        'No standard daily attendance table (DAY 1–31 with AM/PM/Hours/Tasks headers) was confidently recognized on this PDF. You can use Advanced Field Mapping or the System Template to ensure every entry is placed accurately.',
      );
    }
  }

  const savedBytes = await doc.save({ updateFieldAppearances: formUsed });
  const outBuffer = savedBytes.buffer.slice(
    savedBytes.byteOffset,
    savedBytes.byteOffset + savedBytes.byteLength,
  ) as ArrayBuffer;

  return {
    pdfData: outBuffer,
    fileSize: outBuffer.byteLength,
    pageCount,
    totalRenderedHours: monthData.monthlyTotalHours,
    cumulativeOjtHours: rangeSummary.cumulativeOjtHours,
    recordsIncluded: monthData.daysRecorded,
    placedCount,
    recognizedFields,
    warnings,
  };
}
