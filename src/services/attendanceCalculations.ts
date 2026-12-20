import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  BreakInterval,
  SessionPeriod,
} from '../types/attendance';
import type { DayOfWeek, WorkingScheduleData } from '../types/onboarding';
import { getEffectiveDaySchedule, parseTimeToMinutes } from './scheduleCalculations';

const WEEKDAY_INDEX_TO_DAY: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a Date into YYYY-MM-DD in the user's local timezone.
 */
export function toLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a UTC ISO timestamp to a local YYYY-MM-DD date string.
 */
export function isoToLocalDateString(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return toLocalDateString(dt);
}

/**
 * Converts a UTC ISO timestamp to local HH:MM (24-hour) string for time inputs.
 */
export function isoToLocalTimeInput(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

/**
 * Combines a local YYYY-MM-DD date and HH:MM time into a UTC ISO timestamp.
 */
export function combineLocalDateAndTime(dateStr: string, timeStr: string): string | null {
  if (!ISO_DATE_PATTERN.test(dateStr)) return null;
  const minutes = parseTimeToMinutes(timeStr);
  if (minutes === null) return null;

  const [y, m, d] = dateStr.split('-').map(Number);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const dt = new Date(y, m - 1, d, hours, mins, 0, 0);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt.toISOString();
}

/**
 * Returns the DayOfWeek for a YYYY-MM-DD date string evaluated in local time.
 */
export function getDayOfWeekFromDateString(dateStr: string): DayOfWeek | null {
  if (!ISO_DATE_PATTERN.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return WEEKDAY_INDEX_TO_DAY[dt.getDay()];
}

/**
 * Returns Mon–Sun YYYY-MM-DD bounds for the week containing `dateStr`.
 */
export function getLocalWeekBounds(dateStr: string): { start: string; end: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;

  const monday = new Date(y, m - 1, d + offsetToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return {
    start: toLocalDateString(monday),
    end: toLocalDateString(sunday),
  };
}

/**
 * Safely computes elapsed whole seconds between two ISO timestamps.
 * Never returns a negative value.
 */
export function computeElapsedSeconds(startIso: string, endIso: string): number {
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

/**
 * Computes total completed break seconds from recorded break intervals.
 * Active (unended) breaks are ignored unless `nowMs` is explicitly provided.
 */
export function computeBreakSeconds(
  breaks: BreakInterval[],
  nowMs?: number,
): number {
  let total = 0;
  for (const interval of breaks) {
    const startMs = Date.parse(interval.startAt);
    if (Number.isNaN(startMs)) continue;

    if (interval.endAt !== null) {
      const endMs = Date.parse(interval.endAt);
      if (!Number.isNaN(endMs) && endMs > startMs) {
        total += Math.floor((endMs - startMs) / 1000);
      }
    } else if (typeof nowMs === 'number' && nowMs > startMs) {
      total += Math.floor((nowMs - startMs) / 1000);
    }
  }
  return Math.max(0, total);
}

export function getActiveBreak(breaks: BreakInterval[]): BreakInterval | null {
  return breaks.find((b) => b.endAt === null) ?? null;
}

/**
 * Calculates raw, break, and net working seconds for a completed attendance record.
 * Incomplete or non-timed records yield 0 working seconds so they never inflate OJT totals.
 */
export function calculateRecordDurations(
  timeInAt: string | null,
  timeOutAt: string | null,
  breaks: BreakInterval[],
): {
  rawDurationSeconds: number;
  totalBreakSeconds: number;
  workingDurationSeconds: number;
} {
  const totalBreakSeconds = computeBreakSeconds(breaks);

  if (!timeInAt || !timeOutAt) {
    return {
      rawDurationSeconds: 0,
      totalBreakSeconds,
      workingDurationSeconds: 0,
    };
  }

  const rawDurationSeconds = computeElapsedSeconds(timeInAt, timeOutAt);
  const workingDurationSeconds = Math.max(0, rawDurationSeconds - totalBreakSeconds);

  return {
    rawDurationSeconds,
    totalBreakSeconds,
    workingDurationSeconds,
  };
}

export function createEmptySession(period: SessionPeriod): AttendanceSession {
  return {
    period,
    timeInAt: null,
    timeOutAt: null,
    breaks: [],
    totalBreakSeconds: 0,
    rawDurationSeconds: 0,
    workingDurationSeconds: 0,
    taskAccomplished: '',
  };
}

/**
 * Ensures any AttendanceRecord (including legacy single-session v7 backups)
 * exposes normalized Morning and Afternoon session objects.
 */
export function getNormalizedSessions(record: AttendanceRecord): {
  morning: AttendanceSession;
  afternoon: AttendanceSession;
} {
  if (record.morning && record.afternoon) {
    return {
      morning: {
        ...record.morning,
        period: 'morning',
        breaks: Array.isArray(record.morning.breaks) ? record.morning.breaks : [],
        taskAccomplished: record.morning.taskAccomplished ?? '',
      },
      afternoon: {
        ...record.afternoon,
        period: 'afternoon',
        breaks: Array.isArray(record.afternoon.breaks) ? record.afternoon.breaks : [],
        taskAccomplished: record.afternoon.taskAccomplished ?? '',
      },
    };
  }

  const morning = createEmptySession('morning');
  const afternoon = createEmptySession('afternoon');
  const isAfternoon = Boolean(record.timeInAt && new Date(record.timeInAt).getHours() >= 12);

  const populated: AttendanceSession = {
    period: isAfternoon ? 'afternoon' : 'morning',
    timeInAt: record.timeInAt,
    timeOutAt: record.timeOutAt,
    breaks: Array.isArray(record.breaks) ? record.breaks : [],
    totalBreakSeconds: record.totalBreakSeconds ?? 0,
    rawDurationSeconds: record.rawDurationSeconds ?? 0,
    workingDurationSeconds: record.workingDurationSeconds ?? 0,
    taskAccomplished: record.notes ?? '',
  };

  return isAfternoon
    ? { morning: record.morning ?? morning, afternoon: record.afternoon ?? populated }
    : { morning: record.morning ?? populated, afternoon: record.afternoon ?? afternoon };
}

/**
 * Computes combined Task Accomplished string (used to mirror legacy `notes` and aid search).
 */
export function combineTasksText(
  morningTask: string,
  afternoonTask: string,
): string {
  const m = morningTask.trim();
  const a = afternoonTask.trim();
  if (m && a) return `Morning: ${m}\nAfternoon: ${a}`;
  return m || a;
}

/**
 * Computes aggregate daily fields from Morning and Afternoon sessions.
 * Never silently deducts scheduled lunch when no break was recorded.
 */
export function aggregateSessions(
  morningInput: AttendanceSession,
  afternoonInput: AttendanceSession,
): {
  morning: AttendanceSession;
  afternoon: AttendanceSession;
  timeInAt: string | null;
  timeOutAt: string | null;
  breaks: BreakInterval[];
  totalBreakSeconds: number;
  rawDurationSeconds: number;
  workingDurationSeconds: number;
  hasActiveSession: boolean;
  notes: string;
} {
  const mDurations = calculateRecordDurations(
    morningInput.timeInAt,
    morningInput.timeOutAt,
    morningInput.breaks,
  );
  const aDurations = calculateRecordDurations(
    afternoonInput.timeInAt,
    afternoonInput.timeOutAt,
    afternoonInput.breaks,
  );

  const morning: AttendanceSession = {
    ...morningInput,
    period: 'morning',
    totalBreakSeconds: mDurations.totalBreakSeconds,
    rawDurationSeconds: mDurations.rawDurationSeconds,
    workingDurationSeconds: mDurations.workingDurationSeconds,
  };
  const afternoon: AttendanceSession = {
    ...afternoonInput,
    period: 'afternoon',
    totalBreakSeconds: aDurations.totalBreakSeconds,
    rawDurationSeconds: aDurations.rawDurationSeconds,
    workingDurationSeconds: aDurations.workingDurationSeconds,
  };

  const timeIns = [morning.timeInAt, afternoon.timeInAt].filter(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  timeIns.sort((x, y) => Date.parse(x) - Date.parse(y));
  const timeInAt = timeIns[0] ?? null;

  const morningOpen = Boolean(morning.timeInAt && !morning.timeOutAt);
  const afternoonOpen = Boolean(afternoon.timeInAt && !afternoon.timeOutAt);
  const hasActiveSession = morningOpen || afternoonOpen;

  let timeOutAt: string | null = null;
  if (!hasActiveSession) {
    const timeOuts = [morning.timeOutAt, afternoon.timeOutAt].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    timeOuts.sort((x, y) => Date.parse(y) - Date.parse(x));
    timeOutAt = timeOuts[0] ?? null;
  }

  const breaks = [...morning.breaks, ...afternoon.breaks].sort(
    (x, y) => Date.parse(x.startAt) - Date.parse(y.startAt),
  );

  return {
    morning,
    afternoon,
    timeInAt,
    timeOutAt,
    breaks,
    totalBreakSeconds: morning.totalBreakSeconds + afternoon.totalBreakSeconds,
    rawDurationSeconds: morning.rawDurationSeconds + afternoon.rawDurationSeconds,
    workingDurationSeconds: morning.workingDurationSeconds + afternoon.workingDurationSeconds,
    hasActiveSession,
    notes: combineTasksText(morning.taskAccomplished, afternoon.taskAccomplished),
  };
}

/**
 * Returns the currently active session (morning or afternoon) on a record, if any.
 */
export function getActiveSessionOnRecord(
  record: AttendanceRecord,
): { period: SessionPeriod; session: AttendanceSession } | null {
  const { morning, afternoon } = getNormalizedSessions(record);
  if (morning.timeInAt && !morning.timeOutAt) {
    return { period: 'morning', session: morning };
  }
  if (afternoon.timeInAt && !afternoon.timeOutAt) {
    return { period: 'afternoon', session: afternoon };
  }
  return null;
}

/**
 * Calculates live elapsed working seconds for an individual session from saved timestamps.
 */
export function calculateSessionLiveMetrics(
  session: AttendanceSession,
  nowMs: number = Date.now(),
): {
  rawElapsedSeconds: number;
  breakElapsedSeconds: number;
  workingElapsedSeconds: number;
  isOnBreak: boolean;
  activeBreakSeconds: number;
} {
  if (!session.timeInAt) {
    return {
      rawElapsedSeconds: 0,
      breakElapsedSeconds: 0,
      workingElapsedSeconds: 0,
      isOnBreak: false,
      activeBreakSeconds: 0,
    };
  }

  const startMs = Date.parse(session.timeInAt);
  const endMs = session.timeOutAt ? Date.parse(session.timeOutAt) : nowMs;
  const rawElapsedSeconds =
    Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs
      ? 0
      : Math.floor((endMs - startMs) / 1000);

  const activeBreak = getActiveBreak(session.breaks);
  const breakElapsedSeconds = computeBreakSeconds(
    session.breaks,
    session.timeOutAt ? undefined : nowMs,
  );
  const activeBreakSeconds =
    activeBreak && !session.timeOutAt
      ? Math.max(0, Math.floor((nowMs - Date.parse(activeBreak.startAt)) / 1000))
      : 0;

  return {
    rawElapsedSeconds,
    breakElapsedSeconds,
    workingElapsedSeconds: Math.max(0, rawElapsedSeconds - breakElapsedSeconds),
    isOnBreak: Boolean(activeBreak && !session.timeOutAt),
    activeBreakSeconds,
  };
}

/**
 * Calculates live elapsed working seconds during an active session from saved timestamps.
 * Never relies on an in-memory tick accumulator, preventing drift and double counting.
 */
export function calculateLiveSessionMetrics(
  record: AttendanceRecord,
  nowMs: number = Date.now(),
): {
  rawElapsedSeconds: number;
  breakElapsedSeconds: number;
  workingElapsedSeconds: number;
  isOnBreak: boolean;
  activeBreakSeconds: number;
} {
  const active = getActiveSessionOnRecord(record);
  if (active) {
    return calculateSessionLiveMetrics(active.session, nowMs);
  }
  const { morning, afternoon } = getNormalizedSessions(record);
  const m = calculateSessionLiveMetrics(morning, nowMs);
  const a = calculateSessionLiveMetrics(afternoon, nowMs);
  return {
    rawElapsedSeconds: m.rawElapsedSeconds + a.rawElapsedSeconds,
    breakElapsedSeconds: m.breakElapsedSeconds + a.breakElapsedSeconds,
    workingElapsedSeconds: m.workingElapsedSeconds + a.workingElapsedSeconds,
    isOnBreak: false,
    activeBreakSeconds: 0,
  };
}

/**
 * Derives Present vs. Late from the configured working schedule for completed sessions.
 * Flexible schedules and unselected working days always derive Present.
 */
export function deriveCompletedAttendanceStatus(
  dateStr: string,
  timeInAt: string,
  schedule: WorkingScheduleData | null,
): 'present' | 'late' {
  if (!schedule || schedule.scheduleType !== 'fixed') {
    return 'present';
  }

  const dayOfWeek = getDayOfWeekFromDateString(dateStr);
  if (!dayOfWeek) return 'present';

  const effective = getEffectiveDaySchedule(schedule, dayOfWeek);
  if (!effective.enabled) {
    return 'present';
  }

  const scheduledInMinutes = parseTimeToMinutes(effective.timeIn);
  const timeInDate = new Date(timeInAt);
  if (scheduledInMinutes === null || Number.isNaN(timeInDate.getTime())) {
    return 'present';
  }

  const actualMinutes = timeInDate.getHours() * 60 + timeInDate.getMinutes();
  return actualMinutes > scheduledInMinutes ? 'late' : 'present';
}

export function doesStatusCountTowardOjtHours(status: AttendanceStatus): boolean {
  return status === 'present' || status === 'late';
}

export interface AttendanceSummary {
  totalCompletedSeconds: number;
  totalCompletedHours: number;
  remainingSeconds: number;
  remainingHours: number;
  completionPercentage: number;
  weeklyCompletedSeconds: number;
  weeklyCompletedHours: number;
  attendanceDays: number;
  presentDays: number;
  lateDays: number;
  incompleteDays: number;
  absentDays: number;
  restDays: number;
}

/**
 * Aggregates attendance statistics from exact integer seconds across unique dates.
 * Incomplete, absent, and rest-day records never contribute to completed OJT hours.
 */
export function calculateAttendanceSummary(
  records: AttendanceRecord[],
  requiredHours: number,
  referenceDateStr: string = toLocalDateString(),
): AttendanceSummary {
  const safeTargetHours = Number.isFinite(requiredHours) && requiredHours > 0 ? requiredHours : 0;
  const targetSeconds = Math.round(safeTargetHours * 3600);
  const weekBounds = getLocalWeekBounds(referenceDateStr);

  // Deduplicate defensively by date (keeping the latest updatedAt record if a duplicate ever existed)
  const byDate = new Map<string, AttendanceRecord>();
  for (const record of records) {
    const existing = byDate.get(record.date);
    if (!existing) {
      byDate.set(record.date, record);
    } else if ((Date.parse(record.updatedAt) || 0) >= (Date.parse(existing.updatedAt) || 0)) {
      byDate.set(record.date, record);
    }
  }

  let totalCompletedSeconds = 0;
  let weeklyCompletedSeconds = 0;
  let presentDays = 0;
  let lateDays = 0;
  let incompleteDays = 0;
  let absentDays = 0;
  let restDays = 0;

  for (const record of byDate.values()) {
    switch (record.status) {
      case 'present':
        presentDays += 1;
        break;
      case 'late':
        lateDays += 1;
        break;
      case 'incomplete':
        incompleteDays += 1;
        break;
      case 'absent':
        absentDays += 1;
        break;
      case 'rest_day':
        restDays += 1;
        break;
    }

    // Count every valid completed session (morning & afternoon independently)
    // Open/incomplete sessions and non-timed legacy records contribute 0.
    let completedForDay = 0;
    if (record.morning && record.afternoon) {
      const m = record.morning.timeInAt && record.morning.timeOutAt
        ? calculateRecordDurations(
            record.morning.timeInAt,
            record.morning.timeOutAt,
            record.morning.breaks,
          ).workingDurationSeconds
        : 0;
      const a = record.afternoon.timeInAt && record.afternoon.timeOutAt
        ? calculateRecordDurations(
            record.afternoon.timeInAt,
            record.afternoon.timeOutAt,
            record.afternoon.breaks,
          ).workingDurationSeconds
        : 0;
      completedForDay = m + a;
    } else if (record.timeInAt && record.timeOutAt) {
      completedForDay = calculateRecordDurations(
        record.timeInAt,
        record.timeOutAt,
        record.breaks,
      ).workingDurationSeconds;
    }

    if (completedForDay <= 0) {
      continue;
    }

    totalCompletedSeconds += completedForDay;
    if (record.date >= weekBounds.start && record.date <= weekBounds.end) {
      weeklyCompletedSeconds += completedForDay;
    }
  }

  const remainingSeconds = Math.max(0, targetSeconds - totalCompletedSeconds);
  const totalCompletedHours = secondsToDisplayHours(totalCompletedSeconds);
  const remainingHours = secondsToDisplayHours(remainingSeconds);
  const weeklyCompletedHours = secondsToDisplayHours(weeklyCompletedSeconds);

  const rawPct =
    targetSeconds > 0 ? Math.min(100, (totalCompletedSeconds / targetSeconds) * 100) : 0;
  const completionPercentage = Number(rawPct.toFixed(1));

  return {
    totalCompletedSeconds,
    totalCompletedHours,
    remainingSeconds,
    remainingHours,
    completionPercentage,
    weeklyCompletedSeconds,
    weeklyCompletedHours,
    attendanceDays: presentDays + lateDays,
    presentDays,
    lateDays,
    incompleteDays,
    absentDays,
    restDays,
  };
}

/**
 * Converts integer seconds to decimal hours rounded to 2 decimal places (display policy).
 */
export function secondsToDisplayHours(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Number((seconds / 3600).toFixed(2));
}

export function formatDurationHms(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h === 0 && m === 0) return `${safe}s`;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatTimeParts12Hour(iso: string | null): {
  hour: string;
  minute: string;
  period: 'AM' | 'PM';
} | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const h = dt.getHours();
  const m = dt.getMinutes();
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return {
    hour: String(hour12).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
    period,
  };
}

export function formatLocalTime(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatAttendanceDate(dateStr: string): string {
  if (!ISO_DATE_PATTERN.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatStatusLabel(status: AttendanceStatus): string {
  switch (status) {
    case 'present':
      return 'Present';
    case 'late':
      return 'Late';
    case 'incomplete':
      return 'Incomplete';
    case 'absent':
      return 'Absent';
    case 'rest_day':
      return 'Rest Day';
  }
}
