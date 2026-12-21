import type { AttendanceRecord } from '../types/attendance';
import type { CalendarHolidayRecord } from '../types/calendar';
import type { JournalEntryRecord } from '../types/journal';
import type { WorkingScheduleData } from '../types/onboarding';
import type { ReminderSettingsRecord, ReminderType } from '../types/reminders';
import { formatLocalIsoDate, getDayOfWeekKey } from './calendarCalculations';
import { getEffectiveDaySchedule, parseTimeToMinutes } from './scheduleCalculations';

export interface DueReminderCandidate {
  type: ReminderType;
  dedupeKey: string;
  title: string;
  description: string;
  route: string;
  scheduledFor: string;
}

export interface EvaluateRemindersInput {
  now: Date;
  settings: ReminderSettingsRecord;
  schedule: WorkingScheduleData | null;
  holidays: CalendarHolidayRecord[];
  todayAttendance: AttendanceRecord | null;
  todayJournal: JournalEntryRecord | null;
  existingDedupeKeys: Set<string>;
}

const HH_MM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseClockMinutes(timeStr: string): number | null {
  if (!HH_MM_RE.test(timeStr)) return null;
  return parseTimeToMinutes(timeStr);
}

function buildLocalIsoForMinute(now: Date, minutesOfDay: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, minutesOfDay));
  const dt = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Math.floor(clamped / 60),
    clamped % 60,
    0,
    0,
  );
  return dt.toISOString();
}

export function isConfirmedHoliday(holidays: CalendarHolidayRecord[], dateIso: string): boolean {
  return holidays.some((h) => h.isConfirmed && h.date === dateIso);
}

/**
 * Pure, timezone-safe evaluator that returns ONLY currently due reminders for `now`'s local date
 * that have not already been emitted (dedupeKey) and respect schedule, holidays, attendance, and journal state.
 */
export function evaluateDueReminders(input: EvaluateRemindersInput): DueReminderCandidate[] {
  const { now, settings, schedule, holidays, todayAttendance, todayJournal, existingDedupeKeys } =
    input;

  if (!settings.enabled) return [];

  const todayIso = formatLocalIsoDate(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const isHoliday = isConfirmedHoliday(holidays, todayIso);
  const due: DueReminderCandidate[] = [];

  const hasTimedIn = Boolean(
    todayAttendance?.timeInAt ||
      todayAttendance?.morning?.timeInAt ||
      todayAttendance?.afternoon?.timeInAt,
  );
  const hasCompletedShiftOut = Boolean(
    todayAttendance?.timeOutAt ||
      todayAttendance?.afternoon?.timeOutAt ||
      (todayAttendance?.morning?.timeInAt &&
        todayAttendance?.morning?.timeOutAt &&
        !todayAttendance?.afternoon?.timeInAt),
  );

  // A & B. Time In / Time Out (fixed scheduled working days only, excluding holidays/days off)
  if (schedule && schedule.scheduleType === 'fixed' && !isHoliday) {
    const dayKey = getDayOfWeekKey(todayIso);
    const dayCfg = getEffectiveDaySchedule(schedule, dayKey);

    if (dayCfg.enabled) {
      const startMin = parseTimeToMinutes(dayCfg.timeIn);
      const endMin = parseTimeToMinutes(dayCfg.timeOut);

      // A. Time In Reminder
      if (settings.timeInEnabled && startMin !== null && !hasTimedIn) {
        const triggerMin = Math.max(0, startMin - Math.max(0, settings.timeInMinutesBefore));
        const dedupeKey = `time_in:${todayIso}`;
        if (currentMinutes >= triggerMin && !existingDedupeKeys.has(dedupeKey)) {
          due.push({
            type: 'time_in',
            dedupeKey,
            title: 'Time In Reminder',
            description:
              settings.timeInMinutesBefore > 0
                ? `Your scheduled shift starts at ${dayCfg.timeIn} (${settings.timeInMinutesBefore} min reminder). Remember to log your Time In.`
                : `Your scheduled shift starts at ${dayCfg.timeIn}. Remember to log your Time In.`,
            route: '/app/time-logs',
            scheduledFor: buildLocalIsoForMinute(now, triggerMin),
          });
        }
      }

      // B. Time Out Reminder
      if (settings.timeOutEnabled && endMin !== null && !hasCompletedShiftOut) {
        const triggerMin = Math.max(0, Math.min(23 * 60 + 59, endMin + settings.timeOutMinutesOffset));
        const dedupeKey = `time_out:${todayIso}`;
        if (currentMinutes >= triggerMin && !existingDedupeKeys.has(dedupeKey)) {
          due.push({
            type: 'time_out',
            dedupeKey,
            title: 'Time Out Reminder',
            description: `Your scheduled shift ends at ${dayCfg.timeOut}. Don't forget to log your Time Out and tasks accomplished.`,
            route: '/app/time-logs',
            scheduledFor: buildLocalIsoForMinute(now, triggerMin),
          });
        }
      }
    }
  }

  // C. Daily Journal Reminder (default 18:00 local time, skipped if already completed today)
  if (settings.dailyJournalEnabled && todayJournal?.status !== 'completed') {
    const triggerMin = parseClockMinutes(settings.dailyJournalTime);
    const dedupeKey = `daily_journal:${todayIso}`;
    if (
      triggerMin !== null &&
      currentMinutes >= triggerMin &&
      !existingDedupeKeys.has(dedupeKey)
    ) {
      due.push({
        type: 'daily_journal',
        dedupeKey,
        title: 'Daily Journal Reminder',
        description:
          'Take a moment to record today’s tasks accomplished, learnings, and reflections in your Daily Journal.',
        route: `/app/journal?date=${todayIso}`,
        scheduledFor: buildLocalIsoForMinute(now, triggerMin),
      });
    }
  }

  // D. OJT Progress Reminder (default Sunday at 18:00 local time)
  if (
    settings.ojtProgressEnabled &&
    now.getDay() === settings.ojtProgressDayOfWeek
  ) {
    const triggerMin = parseClockMinutes(settings.ojtProgressTime);
    const dedupeKey = `ojt_progress:${todayIso}`;
    if (
      triggerMin !== null &&
      currentMinutes >= triggerMin &&
      !existingDedupeKeys.has(dedupeKey)
    ) {
      due.push({
        type: 'ojt_progress',
        dedupeKey,
        title: 'Weekly OJT Progress Check',
        description:
          'Review your completed OJT hours, remaining target, and weekly attendance progress.',
        route: '/app/dashboard',
        scheduledFor: buildLocalIsoForMinute(now, triggerMin),
      });
    }
  }

  return due;
}
