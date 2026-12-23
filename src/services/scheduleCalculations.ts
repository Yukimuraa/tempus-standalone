import {
  DAYS_OF_WEEK,
  type DayOfWeek,
  type DayScheduleConfig,
  type WorkingScheduleData,
} from '../types/onboarding';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(time: string): number | null {
  if (typeof time !== 'string') return null;
  const trimmed = time.trim();
  const match = TIME_PATTERN.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

export function getEffectiveDaySchedule(
  schedule: WorkingScheduleData,
  day: DayOfWeek,
): DayScheduleConfig {
  const dayConfig = schedule.days[day];
  if (schedule.useCustomDailySchedules) {
    return dayConfig;
  }

  return {
    day,
    enabled: dayConfig.enabled,
    timeIn: schedule.defaultTimeIn,
    timeOut: schedule.defaultTimeOut,
    breakDurationMinutes: schedule.defaultBreakMinutes,
    deductBreak: schedule.deductBreak,
  };
}

export interface DayShiftEvaluation {
  shiftMinutes: number;
  breakDeductionMinutes: number;
  netMinutes: number;
  isValid: boolean;
  error?: string;
}

export function evaluateDayShift(config: {
  enabled: boolean;
  timeIn: string;
  timeOut: string;
  breakDurationMinutes: number;
  deductBreak: boolean;
}): DayShiftEvaluation {
  if (!config.enabled) {
    return {
      shiftMinutes: 0,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: true,
    };
  }

  const breakMins = config.breakDurationMinutes;
  if (!Number.isFinite(breakMins) || breakMins < 0) {
    return {
      shiftMinutes: 0,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: false,
      error: 'Break duration cannot be negative.',
    };
  }

  if (breakMins > 720) {
    return {
      shiftMinutes: 0,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: false,
      error: 'Break duration must be 720 minutes or less.',
    };
  }

  const startMinutes = parseTimeToMinutes(config.timeIn);
  const endMinutes = parseTimeToMinutes(config.timeOut);

  if (startMinutes === null) {
    return {
      shiftMinutes: 0,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: false,
      error: 'Enter a valid time-in (HH:MM).',
    };
  }

  if (endMinutes === null) {
    return {
      shiftMinutes: 0,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: false,
      error: 'Enter a valid time-out (HH:MM).',
    };
  }

  const shiftMinutes = endMinutes - startMinutes;
  if (shiftMinutes <= 0) {
    return {
      shiftMinutes,
      breakDeductionMinutes: 0,
      netMinutes: 0,
      isValid: false,
      error: 'Time-out must be later than time-in.',
    };
  }

  const breakDeductionMinutes = config.deductBreak ? breakMins : 0;
  const netMinutes = shiftMinutes - breakDeductionMinutes;

  if (netMinutes <= 0) {
    return {
      shiftMinutes,
      breakDeductionMinutes,
      netMinutes,
      isValid: false,
      error: 'Working hours must be greater than 0 after break deduction.',
    };
  }

  return {
    shiftMinutes,
    breakDeductionMinutes,
    netMinutes,
    isValid: true,
  };
}

export function calculateShiftNetMinutes(config: {
  enabled: boolean;
  timeIn: string;
  timeOut: string;
  breakDurationMinutes: number;
  deductBreak: boolean;
}): number {
  const result = evaluateDayShift(config);
  return result.isValid ? result.netMinutes : 0;
}

export interface ScheduleSummary {
  enabledDays: DayOfWeek[];
  workingDaysCount: number;
  perDayNetMinutes: Record<DayOfWeek, number>;
  weeklyWorkingMinutes: number | null;
  weeklyWorkingHours: number | null;
  averageDailyHours: number | null;
}

export function calculateScheduleSummary(schedule: WorkingScheduleData): ScheduleSummary {
  const enabledDays: DayOfWeek[] = [];
  const perDayNetMinutes: Record<DayOfWeek, number> = {
    monday: 0,
    tuesday: 0,
    wednesday: 0,
    thursday: 0,
    friday: 0,
    saturday: 0,
    sunday: 0,
  };

  let totalMinutes = 0;

  for (const { key } of DAYS_OF_WEEK) {
    const effective = getEffectiveDaySchedule(schedule, key);
    if (!effective.enabled) {
      perDayNetMinutes[key] = 0;
      continue;
    }

    enabledDays.push(key);

    if (schedule.scheduleType === 'flexible') {
      perDayNetMinutes[key] = 0;
      continue;
    }

    const net = calculateShiftNetMinutes(effective);
    perDayNetMinutes[key] = net;
    totalMinutes += net;
  }

  if (schedule.scheduleType === 'flexible') {
    return {
      enabledDays,
      workingDaysCount: enabledDays.length,
      perDayNetMinutes,
      weeklyWorkingMinutes: null,
      weeklyWorkingHours: null,
      averageDailyHours: null,
    };
  }

  const weeklyWorkingHours = Number((totalMinutes / 60).toFixed(2));
  const averageDailyHours =
    enabledDays.length > 0 ? Number((totalMinutes / 60 / enabledDays.length).toFixed(2)) : 0;

  return {
    enabledDays,
    workingDaysCount: enabledDays.length,
    perDayNetMinutes,
    weeklyWorkingMinutes: totalMinutes,
    weeklyWorkingHours,
    averageDailyHours,
  };
}

export function formatHours(hours: number): string {
  const rounded = Number(hours.toFixed(2));
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(rounded * 10 % 1 === 0 ? 1 : 2)} ${
    rounded === 1 ? 'hr' : 'hrs'
  }`;
}

export function formatTime12Hour(time: string): string {
  const mins = parseTimeToMinutes(time);
  if (mins === null) return time;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const JS_DAY_TO_KEY: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];
const MAX_PROJECTION_CALENDAR_DAYS = 3650; // 10-year safety cap

export type TimelineEstimateStatus =
  | 'ready'
  | 'missing-input'
  | 'flexible-schedule'
  | 'no-working-days'
  | 'invalid-schedule'
  | 'exceeds-range';

export interface OjtTimelineEstimate {
  status: TimelineEstimateStatus;
  startingDateIso: string | null;
  startingDateLabel: string | null;
  totalTrainingDays: number | null;
  durationWeeks: number | null;
  remainingDays: number | null;
  durationLabel: string | null;
  estimatedCompletionDateIso: string | null;
  estimatedCompletionLabel: string | null;
  note: string | null;
}

export function formatDisplayDate(isoDate: string): string | null {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatIsoUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDurationLabel(totalTrainingDays: number): {
  weeks: number;
  remainingDays: number;
  label: string;
} {
  const weeks = Math.floor(totalTrainingDays / 5);
  const remainingDays = totalTrainingDays % 5;

  if (weeks === 0) {
    return {
      weeks: 0,
      remainingDays,
      label: `${totalTrainingDays} ${totalTrainingDays === 1 ? 'day' : 'days'}`,
    };
  }
  if (remainingDays === 0) {
    return {
      weeks,
      remainingDays: 0,
      label: `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`,
    };
  }
  return {
    weeks,
    remainingDays,
    label: `${weeks} ${weeks === 1 ? 'week' : 'weeks'}, ${remainingDays} ${
      remainingDays === 1 ? 'day' : 'days'
    }`,
  };
}

/**
 * Projects the OJT completion date day-by-day from `startDateIso` using the
 * configured `WorkingScheduleData` (respecting enabled/disabled training days,
 * per-day custom schedules, and break deductions).
 *
 * Returns a provisional/missing-info status instead of inventing a date whenever
 * required inputs or fixed daily hours are unavailable.
 */
export function estimateOjtTimeline(
  requiredHours: number,
  startDateIso: string,
  schedule?: WorkingScheduleData | null,
): OjtTimelineEstimate {
  const startLabel = formatDisplayDate(startDateIso);

  if (!Number.isFinite(requiredHours) || requiredHours <= 0 || !startLabel) {
    return {
      status: 'missing-input',
      startingDateIso: startLabel ? startDateIso.trim() : null,
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Enter valid Required OJT Hours and an OJT Start Date to calculate your estimated timeline.',
    };
  }

  if (!schedule) {
    return {
      status: 'invalid-schedule',
      startingDateIso: startDateIso.trim(),
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Complete your Working Schedule in Step 2 to generate an estimated completion date.',
    };
  }

  const summary = calculateScheduleSummary(schedule);

  if (summary.workingDaysCount === 0) {
    return {
      status: 'no-working-days',
      startingDateIso: startDateIso.trim(),
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Provisional: select at least one training day in your Working Schedule to estimate completion.',
    };
  }

  if (schedule.scheduleType === 'flexible') {
    return {
      status: 'flexible-schedule',
      startingDateIso: startDateIso.trim(),
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Provisional: your schedule is set to Flexible, so an exact completion date cannot be calculated until daily hours are known.',
    };
  }

  if (!summary.weeklyWorkingMinutes || summary.weeklyWorkingMinutes <= 0) {
    return {
      status: 'invalid-schedule',
      startingDateIso: startDateIso.trim(),
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Provisional: check your daily shift hours in Working Schedule to generate an accurate estimate.',
    };
  }

  const match = ISO_DATE_RE.exec(startDateIso.trim())!;
  const cursor = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const targetMinutes = Math.round(requiredHours * 60);

  let accumulatedMinutes = 0;
  let trainingDays = 0;
  let calendarDaysChecked = 0;

  while (accumulatedMinutes < targetMinutes && calendarDaysChecked < MAX_PROJECTION_CALENDAR_DAYS) {
    const dayKey = JS_DAY_TO_KEY[cursor.getUTCDay()];
    const dayMinutes = summary.perDayNetMinutes[dayKey];

    if (dayMinutes > 0) {
      trainingDays += 1;
      accumulatedMinutes += dayMinutes;
      if (accumulatedMinutes >= targetMinutes) {
        break;
      }
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
    calendarDaysChecked += 1;
  }

  if (accumulatedMinutes < targetMinutes) {
    return {
      status: 'exceeds-range',
      startingDateIso: startDateIso.trim(),
      startingDateLabel: startLabel,
      totalTrainingDays: null,
      durationWeeks: null,
      remainingDays: null,
      durationLabel: null,
      estimatedCompletionDateIso: null,
      estimatedCompletionLabel: null,
      note: 'Provisional: target exceeds a 10-year projection with the current schedule.',
    };
  }

  const completionIso = formatIsoUtc(cursor);
  const completionLabel = formatDisplayDate(completionIso);
  const weeksFloat = Math.ceil((calendarDaysChecked + 1) / 7);
  const durationParts = formatDurationLabel(trainingDays);
  const durationLabel =
    summary.workingDaysCount === 5
      ? durationParts.label
      : `${weeksFloat} ${weeksFloat === 1 ? 'week' : 'weeks'}`;

  return {
    status: 'ready',
    startingDateIso: startDateIso.trim(),
    startingDateLabel: startLabel,
    totalTrainingDays: trainingDays,
    durationWeeks: summary.workingDaysCount === 5 ? durationParts.weeks : weeksFloat,
    remainingDays: summary.workingDaysCount === 5 ? durationParts.remainingDays : 0,
    durationLabel,
    estimatedCompletionDateIso: completionIso,
    estimatedCompletionLabel: completionLabel,
    note: 'Estimate excludes unscheduled rest days. Actual completion may shift for holidays or absences.',
  };
}
