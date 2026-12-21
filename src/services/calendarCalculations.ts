import type { AttendanceRecord } from '../types/attendance';
import type { CalendarDayStatus, CalendarHolidayRecord } from '../types/calendar';
import type { DayOfWeek, WorkingScheduleData } from '../types/onboarding';
import { getNormalizedSessions, secondsToDisplayHours } from './attendanceCalculations';
import { evaluateDayShift, formatTime12Hour } from './scheduleCalculations';

const JS_DAY_TO_KEY: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayLocalIso(): string {
  return formatLocalIsoDate(new Date());
}

/**
 * Parses YYYY-MM-DD strictly in local time (never UTC) to avoid timezone day-shift bugs.
 */
export function parseLocalIsoDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return new Date();
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function getDayOfWeekKey(dateStr: string): DayOfWeek {
  const dt = parseLocalIsoDate(dateStr);
  return JS_DAY_TO_KEY[dt.getDay()];
}

export function getMonthHeading(year: number, month: number): string {
  const dt = new Date(year, month, 1);
  return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const dt = new Date(year, month + delta, 1);
  return { year: dt.getFullYear(), month: dt.getMonth() };
}

export interface CalendarGridCell {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Builds a Monday-first monthly calendar grid (complete 7-day rows Mon..Sun).
 * Properly handles leap years, varying month start days, and Dec/Jan boundaries.
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
  todayIso: string = getTodayLocalIso(),
): CalendarGridCell[] {
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Convert JS Sun=0..Sat=6 into Monday-first offset Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(year, month, 1 - startOffset + i);
    const date = formatLocalIsoDate(dt);
    cells.push({
      date,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === month && dt.getFullYear() === year,
      isToday: date === todayIso,
    });
  }

  return cells;
}

export interface DateScheduleInfo {
  hasScheduleConfig: boolean;
  isScheduled: boolean;
  scheduleType: 'fixed' | 'flexible' | null;
  expectedHours: number | null;
  shiftLabel: string;
}

/**
 * Evaluates a single date against the saved onboarding working schedule.
 * Supports fixed, flexible, custom daily schedules, and working weekends.
 * Never hardcodes Monday-Friday.
 */
export function getScheduleForDate(
  schedule: WorkingScheduleData | null | undefined,
  dateStr: string,
): DateScheduleInfo {
  if (!schedule) {
    return {
      hasScheduleConfig: false,
      isScheduled: false,
      scheduleType: null,
      expectedHours: null,
      shiftLabel: 'No schedule configured',
    };
  }

  const dayKey = getDayOfWeekKey(dateStr);
  const dayConfig = schedule.days[dayKey];
  const isEnabled = Boolean(dayConfig?.enabled);

  if (!isEnabled) {
    return {
      hasScheduleConfig: true,
      isScheduled: false,
      scheduleType: schedule.scheduleType,
      expectedHours: null,
      shiftLabel: 'Non-working day',
    };
  }

  if (schedule.scheduleType === 'flexible') {
    return {
      hasScheduleConfig: true,
      isScheduled: true,
      scheduleType: 'flexible',
      expectedHours: null,
      shiftLabel: 'Scheduled (Flexible)',
    };
  }

  const activeConfig = schedule.useCustomDailySchedules
    ? dayConfig
    : {
        enabled: true,
        timeIn: schedule.defaultTimeIn,
        timeOut: schedule.defaultTimeOut,
        breakDurationMinutes: schedule.defaultBreakMinutes,
        deductBreak: schedule.deductBreak,
      };

  const evaluated = evaluateDayShift(activeConfig);
  const label = `${formatTime12Hour(activeConfig.timeIn)} – ${formatTime12Hour(activeConfig.timeOut)}`;

  return {
    hasScheduleConfig: true,
    isScheduled: true,
    scheduleType: 'fixed',
    expectedHours: evaluated.isValid ? Number((evaluated.netMinutes / 60).toFixed(2)) : null,
    shiftLabel: label,
  };
}

export interface DayAttendanceSummary {
  hasRecord: boolean;
  isIncomplete: boolean;
  isCompleted: boolean;
  completedSeconds: number;
  completedHours: number;
}

export function evaluateDayAttendance(record: AttendanceRecord | undefined): DayAttendanceSummary {
  if (!record) {
    return {
      hasRecord: false,
      isIncomplete: false,
      isCompleted: false,
      completedSeconds: 0,
      completedHours: 0,
    };
  }

  const { morning, afternoon } = getNormalizedSessions(record);
  const morningStarted = Boolean(morning.timeInAt);
  const morningComplete = Boolean(morning.timeInAt && morning.timeOutAt);
  const afternoonStarted = Boolean(afternoon.timeInAt);
  const afternoonComplete = Boolean(afternoon.timeInAt && afternoon.timeOutAt);

  const isIncomplete =
    (morningStarted && !morningComplete) || (afternoonStarted && !afternoonComplete);
  const hasAnyCompleted = morningComplete || afternoonComplete;

  const completedSeconds =
    (morningComplete ? Math.max(0, morning.workingDurationSeconds) : 0) +
    (afternoonComplete ? Math.max(0, afternoon.workingDurationSeconds) : 0);

  return {
    hasRecord: true,
    isIncomplete,
    isCompleted: hasAnyCompleted && !isIncomplete,
    completedSeconds,
    completedHours: secondsToDisplayHours(completedSeconds),
  };
}

function isPersonalDayOff(h: CalendarHolidayRecord): boolean {
  return h.category === 'personal_day_off' || h.category === 'other';
}

export function classifyCalendarDay(
  scheduleInfo: DateScheduleInfo,
  attendanceInfo: DayAttendanceSummary,
  confirmedHolidays: CalendarHolidayRecord[],
): CalendarDayStatus {
  // Actual attendance always takes primary display status (holiday badge renders alongside it!)
  if (attendanceInfo.isIncomplete) return 'incomplete';
  if (attendanceInfo.isCompleted) return 'logged';

  if (confirmedHolidays.length > 0) {
    const onlyDayOff = confirmedHolidays.every(isPersonalDayOff);
    return onlyDayOff ? 'day_off' : 'holiday';
  }

  if (scheduleInfo.isScheduled) return 'scheduled';
  return 'no_activity';
}

export interface MonthlyCalendarSummary {
  daysAttended: number;
  completedHours: number;
  scheduledDays: number;
  incompleteDays: number;
  holidaysCount: number;
}

/**
 * Computes monthly summary KPIs from real attendance records, onboarding schedule,
 * and confirmed workspace holidays/days off.
 */
export function calculateMonthlyCalendarSummary(
  year: number,
  month: number,
  schedule: WorkingScheduleData | null | undefined,
  records: AttendanceRecord[],
  holidays: CalendarHolidayRecord[],
): MonthlyCalendarSummary {
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const recordsByDate = new Map<string, AttendanceRecord>();
  for (const rec of records) {
    if (rec.date.startsWith(monthPrefix) && !recordsByDate.has(rec.date)) {
      recordsByDate.set(rec.date, rec);
    }
  }

  const holidayDates = new Set<string>();
  for (const h of holidays) {
    if (h.isConfirmed && h.date.startsWith(monthPrefix)) {
      holidayDates.add(h.date);
    }
  }

  let daysAttended = 0;
  let totalCompletedSeconds = 0;
  let scheduledDays = 0;
  let incompleteDays = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${monthPrefix}${String(day).padStart(2, '0')}`;
    const sched = getScheduleForDate(schedule, dateStr);
    const att = evaluateDayAttendance(recordsByDate.get(dateStr));
    const isHoliday = holidayDates.has(dateStr);

    if (sched.isScheduled && !isHoliday) {
      scheduledDays += 1;
    }

    if (att.hasRecord) {
      daysAttended += 1;
      totalCompletedSeconds += att.completedSeconds;
      if (att.isIncomplete && sched.isScheduled) {
        incompleteDays += 1;
      }
    }
  }

  return {
    daysAttended,
    completedHours: secondsToDisplayHours(totalCompletedSeconds),
    scheduledDays,
    incompleteDays,
    holidaysCount: holidayDates.size,
  };
}
