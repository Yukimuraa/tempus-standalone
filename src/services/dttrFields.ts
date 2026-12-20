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
      return studentName.trim();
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
    default:
      return '';
  }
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

  check('student.name', studentName);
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
