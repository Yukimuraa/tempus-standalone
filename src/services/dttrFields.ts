import type { AttendanceRecord } from '../types/attendance';
import type { DttrFieldDefinition, DttrFieldKey } from '../types/dttr';
import type { OjtProfileRecord } from '../types/onboarding';
import {
  formatLocalTime,
  getNormalizedSessions,
  secondsToDisplayHours,
} from './attendanceCalculations';
import { formatHours } from './scheduleCalculations';

export const DTTR_FIELD_DEFINITIONS: DttrFieldDefinition[] = [
  // Student information
  {
    key: 'student.name',
    label: 'Student Name',
    category: 'student',
    description: 'Optional student full name (leave blank if not provided).',
    defaultWidth: 0.34,
    defaultHeight: 0.032,
  },
  {
    key: 'student.id',
    label: 'Student ID',
    category: 'student',
    description: 'Student ID number from Academic Information.',
    defaultWidth: 0.22,
    defaultHeight: 0.032,
  },
  {
    key: 'student.school',
    label: 'School / University',
    category: 'student',
    description: 'School or university name from Academic Information.',
    defaultWidth: 0.38,
    defaultHeight: 0.032,
  },
  {
    key: 'student.department',
    label: 'College / Department',
    category: 'student',
    description: 'College or department from Academic Information.',
    defaultWidth: 0.34,
    defaultHeight: 0.032,
  },
  {
    key: 'student.program',
    label: 'Program / Course',
    category: 'student',
    description: 'Course or program from Academic Information.',
    defaultWidth: 0.32,
    defaultHeight: 0.032,
  },
  {
    key: 'student.yearLevel',
    label: 'Year Level',
    category: 'student',
    description: 'Year level from Academic Information.',
    defaultWidth: 0.16,
    defaultHeight: 0.032,
  },

  // Company information
  {
    key: 'company.name',
    label: 'Company / Organization',
    category: 'company',
    description: 'Host organization name from Placement Information.',
    defaultWidth: 0.36,
    defaultHeight: 0.032,
  },
  {
    key: 'company.department',
    label: 'Company Department',
    category: 'company',
    description: 'Host department from Placement Information.',
    defaultWidth: 0.28,
    defaultHeight: 0.032,
  },
  {
    key: 'company.position',
    label: 'Position / Role',
    category: 'company',
    description: 'Internship role or position from Placement Information.',
    defaultWidth: 0.26,
    defaultHeight: 0.032,
  },
  {
    key: 'company.supervisor',
    label: 'Supervisor',
    category: 'company',
    description: 'Supervisor name from Placement Information.',
    defaultWidth: 0.28,
    defaultHeight: 0.032,
  },
  {
    key: 'company.placementDates',
    label: 'Placement Dates',
    category: 'company',
    description: 'Placement start and optional end dates.',
    defaultWidth: 0.28,
    defaultHeight: 0.032,
  },

  // Attendance information
  {
    key: 'attendance.date',
    label: 'Training Date',
    category: 'attendance',
    description: 'Local attendance date (YYYY-MM-DD).',
    defaultWidth: 0.15,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.morningTimeIn',
    label: 'Morning Time In',
    category: 'attendance',
    description: 'Morning session Time In (AM/PM).',
    defaultWidth: 0.12,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.morningTimeOut',
    label: 'Morning Time Out',
    category: 'attendance',
    description: 'Morning session Time Out (AM/PM).',
    defaultWidth: 0.12,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.afternoonTimeIn',
    label: 'Afternoon Time In',
    category: 'attendance',
    description: 'Afternoon session Time In (AM/PM).',
    defaultWidth: 0.12,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.afternoonTimeOut',
    label: 'Afternoon Time Out',
    category: 'attendance',
    description: 'Afternoon session Time Out (AM/PM).',
    defaultWidth: 0.12,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.dailyTotalHours',
    label: 'Daily Total Hours',
    category: 'attendance',
    description: 'Total completed working hours for the day.',
    defaultWidth: 0.12,
    defaultHeight: 0.026,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.cumulativeHours',
    label: 'Cumulative OJT Hours',
    category: 'attendance',
    description: 'Cumulative completed OJT hours up to the selected end date.',
    defaultWidth: 0.15,
    defaultHeight: 0.028,
  },
  {
    key: 'attendance.morningTask',
    label: 'Morning Task Accomplished',
    category: 'attendance',
    description: 'Saved task description for the Morning session.',
    defaultWidth: 0.3,
    defaultHeight: 0.028,
    supportsRowIndex: true,
  },
  {
    key: 'attendance.afternoonTask',
    label: 'Afternoon Task Accomplished',
    category: 'attendance',
    description: 'Saved task description for the Afternoon session.',
    defaultWidth: 0.3,
    defaultHeight: 0.028,
    supportsRowIndex: true,
  },
];

export function getDttrFieldDefinition(key: DttrFieldKey): DttrFieldDefinition {
  const found = DTTR_FIELD_DEFINITIONS.find((def) => def.key === key);
  if (!found) {
    throw new Error(`Unknown DTTR field key: ${key}`);
  }
  return found;
}

export interface DttrDailyRowData {
  date: string;
  morningTimeIn: string;
  morningTimeOut: string;
  afternoonTimeIn: string;
  afternoonTimeOut: string;
  morningTask: string;
  afternoonTask: string;
  dailyCompletedSeconds: number;
  dailyTotalHours: string;
}

export interface DttrRangeSummary {
  rows: DttrDailyRowData[];
  totalRenderedSeconds: number;
  totalRenderedHours: number;
  cumulativeOjtSeconds: number;
  cumulativeOjtHours: number;
  recordsIncluded: number;
}

/**
 * Calculates daily attendance rows and completed OJT hours for a given date range.
 * Incomplete sessions (missing Time Out) are NEVER counted toward completed OJT hours.
 */
export function calculateDttrRangeSummary(
  allRecords: AttendanceRecord[],
  dateFrom: string,
  dateTo: string,
): DttrRangeSummary {
  const sortedAll = [...allRecords].sort((a, b) => a.date.localeCompare(b.date));

  let cumulativeOjtSeconds = 0;
  let totalRenderedSeconds = 0;
  const rows: DttrDailyRowData[] = [];

  for (const rec of sortedAll) {
    const { morning, afternoon } = getNormalizedSessions(rec);
    const morningCompleted =
      morning.timeInAt && morning.timeOutAt ? Math.max(0, morning.workingDurationSeconds) : 0;
    const afternoonCompleted =
      afternoon.timeInAt && afternoon.timeOutAt ? Math.max(0, afternoon.workingDurationSeconds) : 0;
    const dailyCompletedSeconds = morningCompleted + afternoonCompleted;

    if (!dateTo || rec.date <= dateTo) {
      cumulativeOjtSeconds += dailyCompletedSeconds;
    }

    const inFrom = !dateFrom || rec.date >= dateFrom;
    const inTo = !dateTo || rec.date <= dateTo;
    if (inFrom && inTo) {
      totalRenderedSeconds += dailyCompletedSeconds;
      rows.push({
        date: rec.date,
        morningTimeIn: morning.timeInAt ? formatLocalTime(morning.timeInAt) : '',
        morningTimeOut: morning.timeOutAt ? formatLocalTime(morning.timeOutAt) : '',
        afternoonTimeIn: afternoon.timeInAt ? formatLocalTime(afternoon.timeInAt) : '',
        afternoonTimeOut: afternoon.timeOutAt ? formatLocalTime(afternoon.timeOutAt) : '',
        morningTask: morning.taskAccomplished.trim(),
        afternoonTask: afternoon.taskAccomplished.trim(),
        dailyCompletedSeconds,
        dailyTotalHours:
          dailyCompletedSeconds > 0
            ? formatHours(secondsToDisplayHours(dailyCompletedSeconds))
            : '',
      });
    }
  }

  return {
    rows,
    totalRenderedSeconds,
    totalRenderedHours: secondsToDisplayHours(totalRenderedSeconds),
    cumulativeOjtSeconds,
    cumulativeOjtHours: secondsToDisplayHours(cumulativeOjtSeconds),
    recordsIncluded: rows.length,
  };
}

export interface DttrDataContext {
  profile: OjtProfileRecord | null;
  studentName?: string;
  allRecords: AttendanceRecord[];
  dateFrom: string;
  dateTo: string;
}

/**
 * Resolves a single DTTR field key to its formatted string value.
 * Never invents missing information — returns '' when data is unavailable.
 */
export function resolveDttrFieldValue(
  fieldKey: DttrFieldKey,
  context: DttrDataContext,
  summary: DttrRangeSummary,
  attendanceRowIndex: number = 0,
): string {
  const { profile, studentName = '' } = context;

  switch (fieldKey) {
    case 'student.name':
      return studentName.trim() || profile?.academic.studentFullName?.trim() || '';
    case 'student.id':
      return profile?.academic.studentId?.trim() ?? '';
    case 'student.school':
      return profile?.academic.schoolName?.trim() ?? '';
    case 'student.department':
      return profile?.academic.collegeOrDepartment?.trim() ?? '';
    case 'student.program':
      return profile?.academic.courseProgram?.trim() ?? '';
    case 'student.yearLevel':
      return profile?.academic.yearLevel?.trim() ?? '';
    case 'company.name':
      return profile?.company.companyName?.trim() ?? '';
    case 'company.department':
      return profile?.company.department?.trim() ?? '';
    case 'company.position':
      return profile?.company.internshipRole?.trim() ?? '';
    case 'company.supervisor':
      return profile?.company.supervisorName?.trim() ?? '';
    case 'company.placementDates': {
      const start = profile?.company.placementStartDate?.trim() ?? '';
      const end = profile?.company.placementEndDate?.trim() ?? '';
      if (start && end) return `${start} to ${end}`;
      return start || end || '';
    }
    case 'attendance.cumulativeHours':
      return formatHours(summary.cumulativeOjtHours);
    case 'attendance.date':
      return summary.rows[attendanceRowIndex]?.date ?? '';
    case 'attendance.morningTimeIn':
      return summary.rows[attendanceRowIndex]?.morningTimeIn ?? '';
    case 'attendance.morningTimeOut':
      return summary.rows[attendanceRowIndex]?.morningTimeOut ?? '';
    case 'attendance.afternoonTimeIn':
      return summary.rows[attendanceRowIndex]?.afternoonTimeIn ?? '';
    case 'attendance.afternoonTimeOut':
      return summary.rows[attendanceRowIndex]?.afternoonTimeOut ?? '';
    case 'attendance.dailyTotalHours':
      return summary.rows[attendanceRowIndex]?.dailyTotalHours ?? '';
    case 'attendance.morningTask':
      return summary.rows[attendanceRowIndex]?.morningTask ?? '';
    case 'attendance.afternoonTask':
      return summary.rows[attendanceRowIndex]?.afternoonTask ?? '';
    default:
      return '';
  }
}

function detectRowIndex(fieldName: string): number {
  const match = /(?:row|day|line|[_\-[])(\d{1,2})\]?$/i.exec(fieldName.trim());
  if (!match) return 0;
  const num = Number(match[1]);
  return num >= 1 && num <= 60 ? num - 1 : 0;
}

/**
 * Automatically maps recognizable AcroForm field names from an uploaded PDF
 * to Tempus Student, Company, and Attendance data fields.
 * Never invents values or guesses ambiguous fields.
 */
export function autoMapAcroFormFields(
  formFieldNames: string[],
): import('../types/dttr').DttrFieldMapping[] {
  const mappings: import('../types/dttr').DttrFieldMapping[] = [];

  for (const rawName of formFieldNames) {
    const normalized = rawName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    let matchedKey: DttrFieldKey | null = null;

    if (/\b(student|trainee)\s*(id|no|num|number)\b/.test(normalized)) {
      matchedKey = 'student.id';
    } else if (/\b(student|trainee)?\s*name\b/.test(normalized) && !/\b(company|agency|supervisor|school|org)\b/.test(normalized)) {
      matchedKey = 'student.name';
    } else if (/\b(school|university|college|institution)\b/.test(normalized)) {
      matchedKey = 'student.school';
    } else if (/\b(program|course|degree)\b/.test(normalized)) {
      matchedKey = 'student.program';
    } else if (/\byear\s*level\b/.test(normalized)) {
      matchedKey = 'student.yearLevel';
    } else if (/\bsupervisor\b/.test(normalized)) {
      matchedKey = 'company.supervisor';
    } else if (/\b(company|agency|host|organization|hte)\b/.test(normalized)) {
      matchedKey = 'company.name';
    } else if (/\b(position|role|designation)\b/.test(normalized)) {
      matchedKey = 'company.position';
    } else if (/\b(am|morning)\b.*\b(in|arrival)\b/.test(normalized)) {
      matchedKey = 'attendance.morningTimeIn';
    } else if (/\b(am|morning)\b.*\b(out|departure|depart)\b/.test(normalized)) {
      matchedKey = 'attendance.morningTimeOut';
    } else if (/\b(pm|afternoon)\b.*\b(in|arrival)\b/.test(normalized)) {
      matchedKey = 'attendance.afternoonTimeIn';
    } else if (/\b(pm|afternoon)\b.*\b(out|departure|depart)\b/.test(normalized)) {
      matchedKey = 'attendance.afternoonTimeOut';
    } else if (/\b(am|morning)\b.*\b(task|activity|accomplished)\b/.test(normalized)) {
      matchedKey = 'attendance.morningTask';
    } else if (/\b(pm|afternoon)\b.*\b(task|activity|accomplished)\b/.test(normalized)) {
      matchedKey = 'attendance.afternoonTask';
    } else if (/\b(cumulative|overall)\b.*\b(hours?|hrs?)\b/.test(normalized)) {
      matchedKey = 'attendance.cumulativeHours';
    } else if (/\b(total|daily|no\s*of)\b.*\b(hours?|hrs?)\b/.test(normalized)) {
      matchedKey = 'attendance.dailyTotalHours';
    } else if (/\b(date|day)\b/.test(normalized) && !/\bplacement\b/.test(normalized)) {
      matchedKey = 'attendance.date';
    }

    if (!matchedKey) continue;
    const def = getDttrFieldDefinition(matchedKey);
    const offset = mappings.length * 0.03;

    mappings.push({
      id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `auto-${Date.now()}-${mappings.length}`,
      fieldKey: def.key,
      label: def.label,
      pageIndex: 0,
      kind: 'formField',
      formFieldName: rawName,
      x: 0.1,
      y: Math.min(0.85, 0.1 + offset),
      width: def.defaultWidth,
      height: def.defaultHeight,
      fontSize: 10,
      align: 'left',
      ...(def.supportsRowIndex ? { attendanceRowIndex: detectRowIndex(rawName) } : {}),
    });
  }

  return mappings;
}

export interface PdfTextItemBounds {
  text: string;
  pageIndex: number;
  /** Normalized 0..1 x position from page left */
  x: number;
  /** Normalized 0..1 y position from page top */
  y: number;
  /** Normalized 0..1 width relative to page width */
  width: number;
  /** Normalized 0..1 height relative to page height */
  height: number;
}

/**
 * Detects recognizable Student, Company, and Attendance column labels
 * from a flat (non-fillable) PDF's text layer and creates suggested overlay mappings.
 * Never guesses ambiguous labels or invents values.
 */
export function detectMappingsFromTextItems(
  items: PdfTextItemBounds[],
): import('../types/dttr').DttrFieldMapping[] {
  const mappings: import('../types/dttr').DttrFieldMapping[] = [];
  const seenKeys = new Set<string>();

  const makeId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `txt-${Date.now()}-${mappings.length}`;

  const addIfNew = (
    key: DttrFieldKey,
    pageIndex: number,
    x: number,
    y: number,
    width: number,
    height: number,
    attendanceRowIndex?: number,
  ) => {
    const dedupeKey = `${pageIndex}:${key}:${attendanceRowIndex ?? 'static'}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const def = getDttrFieldDefinition(key);
    mappings.push({
      id: makeId(),
      fieldKey: def.key,
      label: def.label,
      pageIndex,
      kind: 'overlay',
      x: Math.max(0.01, Math.min(0.95 - Math.min(0.4, width), x)),
      y: Math.max(0.01, Math.min(0.96, y)),
      width: Math.max(0.08, Math.min(0.5, width)),
      height: Math.max(0.02, Math.min(0.045, height)),
      fontSize: 9,
      align: 'left',
      ...(def.supportsRowIndex ? { attendanceRowIndex: attendanceRowIndex ?? 0 } : {}),
    });
  };

  for (const item of items) {
    const raw = item.text.trim();
    if (!raw || raw.length < 2) continue;
    const norm = raw.toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

    // Place static header values immediately to the right of the label
    const besideX = item.x + item.width + 0.012;
    const belowY = item.y + item.height + 0.008;

    if (/^(student\s*name|trainee\s*name|full\s*name|name)\b/.test(norm) && !/supervisor|company|agency|school/.test(norm)) {
      addIfNew('student.name', item.pageIndex, besideX < 0.72 ? besideX : item.x, besideX < 0.72 ? item.y : belowY, 0.28, 0.026);
    } else if (/^(student\s*id|id\s*no|id\s*number)\b/.test(norm)) {
      addIfNew('student.id', item.pageIndex, besideX < 0.76 ? besideX : item.x, besideX < 0.76 ? item.y : belowY, 0.2, 0.026);
    } else if (/^(school|university|college|institution)\b/.test(norm)) {
      addIfNew('student.school', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.34, 0.026);
    } else if (/^(course|program|degree)\b/.test(norm)) {
      addIfNew('student.program', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.28, 0.026);
    } else if (/^year\s*level\b/.test(norm)) {
      addIfNew('student.yearLevel', item.pageIndex, besideX < 0.78 ? besideX : item.x, besideX < 0.78 ? item.y : belowY, 0.14, 0.026);
    } else if (/^(supervisor|hte\s*supervisor)\b/.test(norm)) {
      addIfNew('company.supervisor', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.26, 0.026);
    } else if (/^(company|agency|host|organization|hte)\b/.test(norm) && !/supervisor/.test(norm)) {
      addIfNew('company.name', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.32, 0.026);
    } else if (/^department\b/.test(norm)) {
      addIfNew('company.department', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.24, 0.026);
    } else if (/^(position|role|designation)\b/.test(norm)) {
      addIfNew('company.position', item.pageIndex, besideX < 0.7 ? besideX : item.x, besideX < 0.7 ? item.y : belowY, 0.24, 0.026);
    } else if (/^(morning\s*in|am\s*in|am\s*time\s*in|morning\s*arrival)$/.test(norm)) {
      addIfNew('attendance.morningTimeIn', item.pageIndex, item.x, belowY, 0.1, 0.022, 0);
    } else if (/^(morning\s*out|am\s*out|am\s*time\s*out|morning\s*departure)$/.test(norm)) {
      addIfNew('attendance.morningTimeOut', item.pageIndex, item.x, belowY, 0.1, 0.022, 0);
    } else if (/^(afternoon\s*in|pm\s*in|pm\s*time\s*in|afternoon\s*arrival)$/.test(norm)) {
      addIfNew('attendance.afternoonTimeIn', item.pageIndex, item.x, belowY, 0.1, 0.022, 0);
    } else if (/^(afternoon\s*out|pm\s*out|pm\s*time\s*out|afternoon\s*departure)$/.test(norm)) {
      addIfNew('attendance.afternoonTimeOut', item.pageIndex, item.x, belowY, 0.1, 0.022, 0);
    } else if (/^(total\s*hours?|no\s*of\s*hrs?|no\s*hours?|hours?)$/.test(norm)) {
      addIfNew('attendance.dailyTotalHours', item.pageIndex, item.x, belowY, 0.1, 0.022, 0);
    } else if (/^(tasks?|activities|work\s*performed|tasks\s*accomplished|tasks\s*assignments\s*performed)$/.test(norm)) {
      addIfNew('attendance.morningTask', item.pageIndex, item.x, belowY, 0.28, 0.022, 0);
    } else if (/^(date|day)$/.test(norm)) {
      addIfNew('attendance.date', item.pageIndex, item.x, belowY, 0.12, 0.022, 0);
    }
  }

  return mappings;
}

/**
 * Identifies static Student/Company fields that are currently blank so the UI
 * can clearly inform the user instead of inventing values.
 */
export function getUnavailableDttrFields(
  profile: OjtProfileRecord | null,
  studentName?: string,
): DttrFieldKey[] {
  const missing: DttrFieldKey[] = [];
  const check = (key: DttrFieldKey, value: string | undefined) => {
    if (!value || !value.trim()) missing.push(key);
  };

  check('student.name', studentName?.trim() || profile?.academic.studentFullName);
  check('student.id', profile?.academic.studentId);
  check('student.school', profile?.academic.schoolName);
  check('student.department', profile?.academic.collegeOrDepartment);
  check('student.program', profile?.academic.courseProgram);
  check('student.yearLevel', profile?.academic.yearLevel);
  check('company.name', profile?.company.companyName);
  check('company.department', profile?.company.department);
  check('company.position', profile?.company.internshipRole);
  check('company.supervisor', profile?.company.supervisorName);
  check('company.placementDates', profile?.company.placementStartDate);

  return missing;
}
