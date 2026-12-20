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
