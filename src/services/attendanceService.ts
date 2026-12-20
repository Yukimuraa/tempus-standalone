import { db, type TempusDatabase } from '../db/database';
import type {
  AttendanceAuditRecord,
  AttendanceAuditSnapshot,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  BreakInterval,
  SessionPeriod,
} from '../types/attendance';
import type { WorkingScheduleData } from '../types/onboarding';
import {
  aggregateSessions,
  calculateRecordDurations,
  createEmptySession,
  deriveCompletedAttendanceStatus,
  getActiveBreak,
  getActiveSessionOnRecord,
  getNormalizedSessions,
  isoToLocalDateString,
  toLocalDateString,
} from './attendanceCalculations';
import { isValidIsoDate } from './onboardingService';
import { generateWorkspaceId } from './workspaceKey';
import { isValidWorkspace, WorkspaceNotFoundError } from './workspaceService';

export const MIN_CORRECTION_REASON_LENGTH = 3;

export class AttendanceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttendanceValidationError';
  }
}

export class AttendanceConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttendanceConflictError';
  }
}

export class AttendanceNotFoundError extends Error {
  constructor(message: string = 'Attendance record not found.') {
    super(message);
    this.name = 'AttendanceNotFoundError';
  }
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function isValidAttendanceStatus(value: unknown): value is AttendanceStatus {
  return (
    value === 'present' ||
    value === 'late' ||
    value === 'incomplete' ||
    value === 'absent' ||
    value === 'rest_day'
  );
}

export function createAuditSnapshot(record: AttendanceRecord): AttendanceAuditSnapshot {
  const { morning, afternoon } = getNormalizedSessions(record);
  return {
    date: record.date,
    timeInAt: record.timeInAt,
    timeOutAt: record.timeOutAt,
    breaks: record.breaks.map((b) => ({ ...b })),
    totalBreakSeconds: record.totalBreakSeconds,
    workingDurationSeconds: record.workingDurationSeconds,
    status: record.status,
    source: record.source,
    notes: record.notes,
    morning: { ...morning, breaks: morning.breaks.map((b) => ({ ...b })) },
    afternoon: { ...afternoon, breaks: afternoon.breaks.map((b) => ({ ...b })) },
  };
}

/**
 * Validates break intervals for valid timestamps, ordering, containment inside the shift,
 * and non-overlapping ranges.
 */
export function validateBreakIntervals(
  breaks: BreakInterval[],
  timeInAt: string | null,
  timeOutAt: string | null,
): BreakInterval[] {
  if (!Array.isArray(breaks)) {
    throw new AttendanceValidationError('Break intervals must be a valid list.');
  }

  if (breaks.length === 0) return [];

  if (!timeInAt) {
    throw new AttendanceValidationError('Cannot record breaks without a Time In timestamp.');
  }

  const timeInMs = Date.parse(timeInAt);
  const timeOutMs = timeOutAt ? Date.parse(timeOutAt) : null;

  const normalized = breaks.map((interval) => {
    if (!isValidIsoTimestamp(interval.startAt)) {
      throw new AttendanceValidationError('Every break must have a valid start timestamp.');
    }
    const startMs = Date.parse(interval.startAt);
    if (startMs < timeInMs) {
      throw new AttendanceValidationError('Break start time cannot be earlier than Time In.');
    }

    let endAt: string | null = null;
    if (interval.endAt !== null) {
      if (!isValidIsoTimestamp(interval.endAt)) {
        throw new AttendanceValidationError('Break end timestamp is invalid.');
      }
      const endMs = Date.parse(interval.endAt);
      if (endMs <= startMs) {
        throw new AttendanceValidationError('Break end time must be later than break start time.');
      }
      if (timeOutMs !== null && endMs > timeOutMs) {
        throw new AttendanceValidationError('Break end time cannot be later than Time Out.');
      }
      endAt = interval.endAt;
    } else if (timeOutMs !== null) {
      throw new AttendanceValidationError('End all active breaks before recording Time Out.');
    }

    return {
      id: interval.id && interval.id.trim().length > 0 ? interval.id : generateWorkspaceId(),
      startAt: interval.startAt,
      endAt,
    };
  });

  normalized.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));

  for (let i = 1; i < normalized.length; i += 1) {
    const prev = normalized[i - 1];
    const curr = normalized[i];
    if (prev.endAt === null) {
      throw new AttendanceValidationError(
        'Cannot start a new break while another break is still active.',
      );
    }
    if (Date.parse(curr.startAt) < Date.parse(prev.endAt)) {
      throw new AttendanceValidationError('Break intervals cannot overlap.');
    }
  }

  return normalized;
}

function validateReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_CORRECTION_REASON_LENGTH) {
    throw new AttendanceValidationError(
      `Please provide a reason (at least ${MIN_CORRECTION_REASON_LENGTH} characters).`,
    );
  }
  return trimmed;
}

function buildRecordWithSessions(
  base: AttendanceRecord,
  morning: AttendanceSession,
  afternoon: AttendanceSession,
  schedule: WorkingScheduleData | null,
  statusOverride?: AttendanceStatus,
): AttendanceRecord {
  const agg = aggregateSessions(morning, afternoon);

  let status: AttendanceStatus;
  if (statusOverride === 'absent' || statusOverride === 'rest_day') {
    status = statusOverride;
  } else if (agg.hasActiveSession) {
    status = 'incomplete';
  } else if (!agg.timeInAt) {
    status = statusOverride ?? base.status;
  } else if (statusOverride === 'present' || statusOverride === 'late') {
    status = statusOverride;
  } else {
    status = deriveCompletedAttendanceStatus(base.date, agg.timeInAt, schedule);
  }

  return {
    ...base,
    morning: agg.morning,
    afternoon: agg.afternoon,
    timeInAt: agg.timeInAt,
    timeOutAt: agg.timeOutAt,
    breaks: agg.breaks,
    totalBreakSeconds: agg.totalBreakSeconds,
    rawDurationSeconds: agg.rawDurationSeconds,
    workingDurationSeconds: agg.workingDurationSeconds,
    status,
    notes: agg.notes,
    updatedAt: new Date().toISOString(),
  };
}

export async function getAttendanceRecords(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<AttendanceRecord[]> {
  const records = await database.attendanceRecords
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();

  records.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });

  return records;
}

export async function getAttendanceAuditLogs(
  workspaceId: string,
  attendanceId?: string,
  database: TempusDatabase = db,
): Promise<AttendanceAuditRecord[]> {
  let logs: AttendanceAuditRecord[];
  if (attendanceId) {
    logs = await database.attendanceAuditLogs
      .where('attendanceId')
      .equals(attendanceId)
      .toArray();
    logs = logs.filter((log) => log.workspaceId === workspaceId);
  } else {
    logs = await database.attendanceAuditLogs
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();
  }

  logs.sort((a, b) => (Date.parse(b.changedAt) || 0) - (Date.parse(a.changedAt) || 0));
  return logs;
}

export async function getActiveAttendanceSession(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<AttendanceRecord | null> {
  const records = await database.attendanceRecords
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();

  const active = records.filter((record) => Boolean(getActiveSessionOnRecord(record)));
  if (active.length === 0) return null;

  active.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  return active[0];
}

export async function getAttendanceByDate(
  workspaceId: string,
  date: string,
  database: TempusDatabase = db,
): Promise<AttendanceRecord | null> {
  const record = await database.attendanceRecords
    .where('[workspaceId+date]')
    .equals([workspaceId, date])
    .first();
  return record ?? null;
}

export interface SessionTimeInOptions {
  timestamp?: string;
  date?: string;
  taskAccomplished?: string;
}

/**
 * Automatically starts a Morning or Afternoon session using the current timestamp
 * (or provided ISO timestamp). Maintains one attendance record per date per workspace
 * and prevents starting a second active session simultaneously.
 */
export async function sessionTimeIn(
  workspaceId: string,
  period: SessionPeriod,
  options: SessionTimeInOptions = {},
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const timestamp = options.timestamp ?? new Date().toISOString();
  if (!isValidIsoTimestamp(timestamp)) {
    throw new AttendanceValidationError('Time In timestamp is invalid.');
  }

  const date = options.date ?? isoToLocalDateString(timestamp) ?? toLocalDateString();
  if (!isValidIsoDate(date)) {
    throw new AttendanceValidationError('Attendance date is invalid.');
  }

  return database.transaction('rw', database.workspaces, database.attendanceRecords, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Active workspace could not be found.');
    }

    const existingRecords = await database.attendanceRecords
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();

    for (const rec of existingRecords) {
      const openInfo = getActiveSessionOnRecord(rec);
      if (openInfo) {
        const label = openInfo.period === 'morning' ? 'Morning' : 'Afternoon';
        throw new AttendanceConflictError(
          `Your ${label} session from ${rec.date} is still active. Please Time Out first.`,
        );
      }
    }

    const existingDay = existingRecords.find((record) => record.date === date);
    const now = new Date().toISOString();

    if (existingDay) {
      const { morning, afternoon } = getNormalizedSessions(existingDay);
      const target = period === 'morning' ? morning : afternoon;

      if (target.timeInAt && !target.timeOutAt) {
        throw new AttendanceConflictError(
          `${period === 'morning' ? 'Morning' : 'Afternoon'} session is already active.`,
        );
      }
      if (target.timeInAt && target.timeOutAt) {
        throw new AttendanceConflictError(
          `${period === 'morning' ? 'Morning' : 'Afternoon'} session for ${date} is already completed. Use Edit Record in Time Logs to adjust it.`,
        );
      }
      if (existingDay.status === 'absent' || existingDay.status === 'rest_day') {
        throw new AttendanceConflictError(
          `This date is marked as ${existingDay.status === 'absent' ? 'Absent' : 'Rest Day'}. Edit it in Time Logs before timing in.`,
        );
      }

      const updatedTarget: AttendanceSession = {
        ...target,
        period,
        timeInAt: timestamp,
        timeOutAt: null,
        taskAccomplished:
          options.taskAccomplished !== undefined
            ? options.taskAccomplished.trim()
            : target.taskAccomplished,
      };

      const nextMorning = period === 'morning' ? updatedTarget : morning;
      const nextAfternoon = period === 'afternoon' ? updatedTarget : afternoon;
      const updated = buildRecordWithSessions(existingDay, nextMorning, nextAfternoon, null);

      await database.attendanceRecords.put(updated);
      return updated;
    }

    const morning = createEmptySession('morning');
    const afternoon = createEmptySession('afternoon');
    const activeTarget: AttendanceSession = {
      period,
      timeInAt: timestamp,
      timeOutAt: null,
      breaks: [],
      totalBreakSeconds: 0,
      rawDurationSeconds: 0,
      workingDurationSeconds: 0,
      taskAccomplished: (options.taskAccomplished ?? '').trim(),
    };

    const nextMorning = period === 'morning' ? activeTarget : morning;
    const nextAfternoon = period === 'afternoon' ? activeTarget : afternoon;

    const base: AttendanceRecord = {
      id: generateWorkspaceId(),
      workspaceId,
      date,
      timeInAt: null,
      timeOutAt: null,
      breaks: [],
      totalBreakSeconds: 0,
      rawDurationSeconds: 0,
      workingDurationSeconds: 0,
      status: 'incomplete',
      source: 'timer',
      notes: '',
      morning: nextMorning,
      afternoon: nextAfternoon,
      createdAt: now,
      updatedAt: now,
    };

    const created = buildRecordWithSessions(base, nextMorning, nextAfternoon, null);
    await database.attendanceRecords.add(created);
    return created;
  });
}

export interface SessionTimeOutOptions {
  timestamp?: string;
  taskAccomplished?: string;
}

/**
 * Automatically completes an active Morning or Afternoon session with the current timestamp.
 * Blocks Time Out while an actual break is still active in that session.
 */
export async function sessionTimeOut(
  workspaceId: string,
  attendanceId: string,
  period: SessionPeriod,
  options: SessionTimeOutOptions = {},
  schedule: WorkingScheduleData | null = null,
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const timestamp = options.timestamp ?? new Date().toISOString();
  if (!isValidIsoTimestamp(timestamp)) {
    throw new AttendanceValidationError('Time Out timestamp is invalid.');
  }

  return database.transaction('rw', database.attendanceRecords, async () => {
    const record = await database.attendanceRecords.get(attendanceId);
    if (!record || record.workspaceId !== workspaceId) {
      throw new AttendanceNotFoundError();
    }

    const { morning, afternoon } = getNormalizedSessions(record);
    const target = period === 'morning' ? morning : afternoon;

    if (!target.timeInAt) {
      throw new AttendanceConflictError(
        `Cannot Time Out of ${period} session without a recorded Time In.`,
      );
    }
    if (target.timeOutAt !== null) {
      throw new AttendanceConflictError(
        `This ${period} session is already completed.`,
      );
    }
    if (getActiveBreak(target.breaks)) {
      throw new AttendanceConflictError(
        'A break is still active. Please end your break before timing out.',
      );
    }
    if (Date.parse(timestamp) <= Date.parse(target.timeInAt)) {
      throw new AttendanceValidationError('Time Out must be later than Time In.');
    }

    const validatedBreaks = validateBreakIntervals(target.breaks, target.timeInAt, timestamp);
    const updatedTarget: AttendanceSession = {
      ...target,
      timeOutAt: timestamp,
      breaks: validatedBreaks,
      taskAccomplished:
        options.taskAccomplished !== undefined
          ? options.taskAccomplished.trim()
          : target.taskAccomplished,
    };

    const nextMorning = period === 'morning' ? updatedTarget : morning;
    const nextAfternoon = period === 'afternoon' ? updatedTarget : afternoon;
    const updated = buildRecordWithSessions(record, nextMorning, nextAfternoon, schedule);

    await database.attendanceRecords.put(updated);
    return updated;
  });
}

/**
 * Starts a break interval inside an active Morning or Afternoon session.
 */
export async function sessionStartBreak(
  workspaceId: string,
  attendanceId: string,
  period: SessionPeriod,
  timestamp: string = new Date().toISOString(),
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  if (!isValidIsoTimestamp(timestamp)) {
    throw new AttendanceValidationError('Break start timestamp is invalid.');
  }

  return database.transaction('rw', database.attendanceRecords, async () => {
    const record = await database.attendanceRecords.get(attendanceId);
    if (!record || record.workspaceId !== workspaceId) {
      throw new AttendanceNotFoundError();
    }

    const { morning, afternoon } = getNormalizedSessions(record);
    const target = period === 'morning' ? morning : afternoon;

    if (!target.timeInAt || target.timeOutAt !== null) {
      throw new AttendanceConflictError('Breaks can only be started during an active session.');
    }
    if (getActiveBreak(target.breaks)) {
      throw new AttendanceConflictError('A break is already active. End it before starting another.');
    }

    const startMs = Date.parse(timestamp);
    if (startMs < Date.parse(target.timeInAt)) {
      throw new AttendanceValidationError('Break start time cannot be earlier than Time In.');
    }

    const lastEnded = target.breaks
      .filter((b) => b.endAt !== null)
      .sort((a, b) => Date.parse(b.endAt!) - Date.parse(a.endAt!))[0];

    if (lastEnded && startMs < Date.parse(lastEnded.endAt!)) {
      throw new AttendanceValidationError('New break cannot overlap a previous break interval.');
    }

    const nextBreak: BreakInterval = {
      id: generateWorkspaceId(),
      startAt: timestamp,
      endAt: null,
    };

    const updatedTarget: AttendanceSession = {
      ...target,
      breaks: [...target.breaks, nextBreak],
    };

    const nextMorning = period === 'morning' ? updatedTarget : morning;
    const nextAfternoon = period === 'afternoon' ? updatedTarget : afternoon;
    const updated = buildRecordWithSessions(record, nextMorning, nextAfternoon, null);

    await database.attendanceRecords.put(updated);
    return updated;
  });
}

/**
 * Ends the currently active break inside the specified session.
 */
export async function sessionEndBreak(
  workspaceId: string,
  attendanceId: string,
  period: SessionPeriod,
  timestamp: string = new Date().toISOString(),
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  if (!isValidIsoTimestamp(timestamp)) {
    throw new AttendanceValidationError('Break end timestamp is invalid.');
  }

  return database.transaction('rw', database.attendanceRecords, async () => {
    const record = await database.attendanceRecords.get(attendanceId);
    if (!record || record.workspaceId !== workspaceId) {
      throw new AttendanceNotFoundError();
    }

    const { morning, afternoon } = getNormalizedSessions(record);
    const target = period === 'morning' ? morning : afternoon;

    const activeBreak = getActiveBreak(target.breaks);
    if (!activeBreak) {
      throw new AttendanceConflictError('No active break to end.');
    }
    if (Date.parse(timestamp) < Date.parse(activeBreak.startAt)) {
      throw new AttendanceValidationError('Break end time cannot be earlier than break start time.');
    }

    const updatedBreaks = target.breaks.map((b) =>
      b.id === activeBreak.id ? { ...b, endAt: timestamp } : b,
    );

    const updatedTarget: AttendanceSession = {
      ...target,
      breaks: updatedBreaks,
    };

    const nextMorning = period === 'morning' ? updatedTarget : morning;
    const nextAfternoon = period === 'afternoon' ? updatedTarget : afternoon;
    const updated = buildRecordWithSessions(record, nextMorning, nextAfternoon, null);

    await database.attendanceRecords.put(updated);
    return updated;
  });
}

/**
 * Persists the Task Accomplished description for a Morning or Afternoon session.
 * Creates the date's attendance record cleanly if a user writes a task before clocking in.
 */
export async function updateSessionTask(
  workspaceId: string,
  date: string,
  period: SessionPeriod,
  taskAccomplished: string,
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  if (!isValidIsoDate(date)) {
    throw new AttendanceValidationError('Attendance date is invalid.');
  }

  return database.transaction('rw', database.workspaces, database.attendanceRecords, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Active workspace could not be found.');
    }

    const existing = await database.attendanceRecords
      .where('[workspaceId+date]')
      .equals([workspaceId, date])
      .first();

    const cleaned = taskAccomplished.trim();
    const now = new Date().toISOString();

    if (existing) {
      const { morning, afternoon } = getNormalizedSessions(existing);
      const nextMorning =
        period === 'morning' ? { ...morning, taskAccomplished: cleaned } : morning;
      const nextAfternoon =
        period === 'afternoon' ? { ...afternoon, taskAccomplished: cleaned } : afternoon;

      const updated = buildRecordWithSessions(
        existing,
        nextMorning,
        nextAfternoon,
        null,
        existing.status,
      );
      await database.attendanceRecords.put(updated);
      return updated;
    }

    const morning = createEmptySession('morning');
    const afternoon = createEmptySession('afternoon');
    if (period === 'morning') {
      morning.taskAccomplished = cleaned;
    } else {
      afternoon.taskAccomplished = cleaned;
    }

    const created: AttendanceRecord = {
      id: generateWorkspaceId(),
      workspaceId,
      date,
      timeInAt: null,
      timeOutAt: null,
      breaks: [],
      totalBreakSeconds: 0,
      rawDurationSeconds: 0,
      workingDurationSeconds: 0,
      status: 'incomplete',
      source: 'timer',
      notes: cleaned,
      morning,
      afternoon,
      createdAt: now,
      updatedAt: now,
    };

    const normalized = buildRecordWithSessions(created, morning, afternoon, null, 'incomplete');
    await database.attendanceRecords.add(normalized);
    return normalized;
  });
}

// ---------------------------------------------------------------------------
// Backward-compatible wrappers (used by existing Phase 4 callers and tests)
// ---------------------------------------------------------------------------

export interface TimeInOptions {
  timestamp?: string;
  date?: string;
  notes?: string;
  period?: SessionPeriod;
}

export async function timeIn(
  workspaceId: string,
  options: TimeInOptions = {},
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const ts = options.timestamp ?? new Date().toISOString();
  const inferredPeriod: SessionPeriod =
    options.period ?? (new Date(ts).getHours() >= 12 ? 'afternoon' : 'morning');
  return sessionTimeIn(
    workspaceId,
    inferredPeriod,
    {
      timestamp: options.timestamp,
      date: options.date,
      taskAccomplished: options.notes,
    },
    database,
  );
}

export async function startBreak(
  workspaceId: string,
  attendanceId: string,
  timestamp: string = new Date().toISOString(),
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const record = await database.attendanceRecords.get(attendanceId);
  if (!record || record.workspaceId !== workspaceId) {
    throw new AttendanceNotFoundError();
  }
  const active = getActiveSessionOnRecord(record);
  if (!active) {
    throw new AttendanceConflictError('Breaks can only be started during an active session.');
  }
  return sessionStartBreak(workspaceId, attendanceId, active.period, timestamp, database);
}

export async function endBreak(
  workspaceId: string,
  attendanceId: string,
  timestamp: string = new Date().toISOString(),
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const record = await database.attendanceRecords.get(attendanceId);
  if (!record || record.workspaceId !== workspaceId) {
    throw new AttendanceNotFoundError();
  }
  const active = getActiveSessionOnRecord(record);
  if (!active) {
    throw new AttendanceConflictError('No active break to end.');
  }
  return sessionEndBreak(workspaceId, attendanceId, active.period, timestamp, database);
}

export interface TimeOutOptions {
  timestamp?: string;
  notes?: string;
}

export async function timeOut(
  workspaceId: string,
  attendanceId: string,
  options: TimeOutOptions = {},
  schedule: WorkingScheduleData | null = null,
  database: TempusDatabase = db,
): Promise<AttendanceRecord> {
  const record = await database.attendanceRecords.get(attendanceId);
  if (!record || record.workspaceId !== workspaceId) {
    throw new AttendanceNotFoundError();
  }
  const active = getActiveSessionOnRecord(record);
  if (!active) {
    throw new AttendanceConflictError('Cannot Time Out without an active session.');
  }
  return sessionTimeOut(
    workspaceId,
    attendanceId,
    active.period,
    {
      timestamp: options.timestamp,
      taskAccomplished: options.notes,
    },
    schedule,
    database,
  );
}

// ---------------------------------------------------------------------------
// Manual creation, correction & audit trail
// ---------------------------------------------------------------------------

export interface ManualSessionInput {
  timeInAt: string | null;
  timeOutAt: string | null;
  breaks: BreakInterval[];
  taskAccomplished: string;
}

export interface ManualAttendanceInput {
  date: string;
  timeInAt?: string | null;
  timeOutAt?: string | null;
  breaks?: BreakInterval[];
  status?: AttendanceStatus;
  notes?: string;
  morning?: ManualSessionInput;
  afternoon?: ManualSessionInput;
  reason: string;
}

function validateAndNormalizeManualSession(
  period: SessionPeriod,
  input: ManualSessionInput | undefined,
): AttendanceSession {
  if (!input || !input.timeInAt) {
    return {
      ...createEmptySession(period),
      taskAccomplished: (input?.taskAccomplished ?? '').trim(),
    };
  }

  if (!isValidIsoTimestamp(input.timeInAt)) {
    throw new AttendanceValidationError(
      `Please provide a valid Time In for the ${period} session.`,
    );
  }
  if (input.timeOutAt !== null) {
    if (!isValidIsoTimestamp(input.timeOutAt)) {
      throw new AttendanceValidationError(
        `Please provide a valid Time Out for the ${period} session.`,
      );
    }
    if (Date.parse(input.timeOutAt) <= Date.parse(input.timeInAt)) {
      throw new AttendanceValidationError(
        `${period === 'morning' ? 'Morning' : 'Afternoon'} Time Out must be later than Time In.`,
      );
    }
  }

  const breaks = validateBreakIntervals(input.breaks ?? [], input.timeInAt, input.timeOutAt);
  const durations = calculateRecordDurations(input.timeInAt, input.timeOutAt, breaks);

  return {
    period,
    timeInAt: input.timeInAt,
    timeOutAt: input.timeOutAt,
    breaks,
    totalBreakSeconds: durations.totalBreakSeconds,
    rawDurationSeconds: durations.rawDurationSeconds,
    workingDurationSeconds: durations.workingDurationSeconds,
    taskAccomplished: (input.taskAccomplished ?? '').trim(),
  };
}

function resolveManualSessions(input: ManualAttendanceInput): {
  morning: AttendanceSession;
  afternoon: AttendanceSession;
} {
  const isNonTimed = input.status === 'absent' || input.status === 'rest_day';
  if (isNonTimed) {
    return {
      morning: {
        ...createEmptySession('morning'),
        taskAccomplished: (input.morning?.taskAccomplished ?? input.notes ?? '').trim(),
      },
      afternoon: {
        ...createEmptySession('afternoon'),
        taskAccomplished: (input.afternoon?.taskAccomplished ?? '').trim(),
      },
    };
  }

  if (input.morning || input.afternoon) {
    const morning = validateAndNormalizeManualSession('morning', input.morning);
    const afternoon = validateAndNormalizeManualSession('afternoon', input.afternoon);
    if (!morning.timeInAt && !afternoon.timeInAt) {
      throw new AttendanceValidationError(
        'Please provide Time In for at least the Morning or Afternoon session.',
      );
    }
    return { morning, afternoon };
  }

  // Legacy single-session caller fallback
  const timeInAt = input.timeInAt ?? null;
  const timeOutAt = input.timeOutAt ?? null;
  if (!timeInAt || !isValidIsoTimestamp(timeInAt)) {
    throw new AttendanceValidationError('Please provide a valid Time In timestamp.');
  }
  if (timeOutAt !== null) {
    if (!isValidIsoTimestamp(timeOutAt)) {
      throw new AttendanceValidationError('Please provide a valid Time Out timestamp.');
    }
    if (Date.parse(timeOutAt) <= Date.parse(timeInAt)) {
      throw new AttendanceValidationError('Time Out must be later than Time In.');
    }
  }
  const breaks = validateBreakIntervals(input.breaks ?? [], timeInAt, timeOutAt);
  const durations = calculateRecordDurations(timeInAt, timeOutAt, breaks);
  const isAfternoon = new Date(timeInAt).getHours() >= 12;

  const populated: AttendanceSession = {
    period: isAfternoon ? 'afternoon' : 'morning',
    timeInAt,
    timeOutAt,
    breaks,
    totalBreakSeconds: durations.totalBreakSeconds,
    rawDurationSeconds: durations.rawDurationSeconds,
    workingDurationSeconds: durations.workingDurationSeconds,
    taskAccomplished: (input.notes ?? '').trim(),
  };

  return isAfternoon
    ? { morning: createEmptySession('morning'), afternoon: populated }
    : { morning: populated, afternoon: createEmptySession('afternoon') };
}

/**
 * Creates a manually entered attendance record and logs a corresponding audit record atomically.
 */
export async function createManualAttendanceRecord(
  workspaceId: string,
  input: ManualAttendanceInput,
  schedule: WorkingScheduleData | null = null,
  database: TempusDatabase = db,
): Promise<{ record: AttendanceRecord; audit: AttendanceAuditRecord }> {
  if (!isValidIsoDate(input.date)) {
    throw new AttendanceValidationError('Please enter a valid attendance date.');
  }
  const reason = validateReason(input.reason);

  if (input.status !== undefined && !isValidAttendanceStatus(input.status)) {
    throw new AttendanceValidationError('Invalid attendance status.');
  }

  const { morning, afternoon } = resolveManualSessions(input);
  const now = new Date().toISOString();

  const base: AttendanceRecord = {
    id: generateWorkspaceId(),
    workspaceId,
    date: input.date,
    timeInAt: null,
    timeOutAt: null,
    breaks: [],
    totalBreakSeconds: 0,
    rawDurationSeconds: 0,
    workingDurationSeconds: 0,
    status: input.status ?? 'present',
    source: 'manual',
    notes: '',
    morning,
    afternoon,
    createdAt: now,
    updatedAt: now,
  };

  const record = buildRecordWithSessions(base, morning, afternoon, schedule, input.status);

  return database.transaction(
    'rw',
    database.workspaces,
    database.attendanceRecords,
    database.attendanceAuditLogs,
    async () => {
      const workspace = await database.workspaces.get(workspaceId);
      if (!workspace || !isValidWorkspace(workspace)) {
        throw new WorkspaceNotFoundError('Active workspace could not be found.');
      }

      const existing = await database.attendanceRecords
        .where('[workspaceId+date]')
        .equals([workspaceId, input.date])
        .first();
      if (existing) {
        throw new AttendanceConflictError(
          `An attendance record already exists for ${input.date}. Edit the existing record instead.`,
        );
      }

      if (record.status === 'incomplete' && getActiveSessionOnRecord(record)) {
        const all = await database.attendanceRecords
          .where('workspaceId')
          .equals(workspaceId)
          .toArray();
        const otherActive = all.find((r) => Boolean(getActiveSessionOnRecord(r)));
        if (otherActive) {
          throw new AttendanceConflictError(
            `An incomplete session from ${otherActive.date} already exists. Complete it first.`,
          );
        }
      }

      const audit: AttendanceAuditRecord = {
        id: generateWorkspaceId(),
        workspaceId,
        attendanceId: record.id,
        action: 'created_manual',
        reason,
        previousValues: null,
        newValues: createAuditSnapshot(record),
        changedAt: now,
      };

      await database.attendanceRecords.add(record);
      await database.attendanceAuditLogs.add(audit);
      return { record, audit };
    },
  );
}

/**
 * Updates an existing attendance record with a required correction reason
 * and appends a snapshot of previous & new values to the audit log atomically.
 */
export async function correctAttendanceRecord(
  workspaceId: string,
  attendanceId: string,
  input: ManualAttendanceInput,
  schedule: WorkingScheduleData | null = null,
  database: TempusDatabase = db,
): Promise<{ record: AttendanceRecord; audit: AttendanceAuditRecord }> {
  if (!isValidIsoDate(input.date)) {
    throw new AttendanceValidationError('Please enter a valid attendance date.');
  }
  const reason = validateReason(input.reason);

  if (input.status !== undefined && !isValidAttendanceStatus(input.status)) {
    throw new AttendanceValidationError('Invalid attendance status.');
  }

  const { morning, afternoon } = resolveManualSessions(input);

  return database.transaction(
    'rw',
    database.attendanceRecords,
    database.attendanceAuditLogs,
    async () => {
      const existing = await database.attendanceRecords.get(attendanceId);
      if (!existing || existing.workspaceId !== workspaceId) {
        throw new AttendanceNotFoundError();
      }

      if (existing.date !== input.date) {
        const conflict = await database.attendanceRecords
          .where('[workspaceId+date]')
          .equals([workspaceId, input.date])
          .first();
        if (conflict && conflict.id !== attendanceId) {
          throw new AttendanceConflictError(
            `Another attendance record already exists for ${input.date}.`,
          );
        }
      }

      const previousValues = createAuditSnapshot(existing);
      const updated = buildRecordWithSessions(
        { ...existing, date: input.date },
        morning,
        afternoon,
        schedule,
        input.status,
      );

      const audit: AttendanceAuditRecord = {
        id: generateWorkspaceId(),
        workspaceId,
        attendanceId: existing.id,
        action: 'corrected',
        reason,
        previousValues,
        newValues: createAuditSnapshot(updated),
        changedAt: updated.updatedAt,
      };

      await database.attendanceRecords.put(updated);
      await database.attendanceAuditLogs.add(audit);
      return { record: updated, audit };
    },
  );
}

/**
 * Deletes an attendance record and its associated audit history atomically.
 */
export async function deleteAttendanceRecord(
  workspaceId: string,
  attendanceId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    database.attendanceRecords,
    database.attendanceAuditLogs,
    async () => {
      const existing = await database.attendanceRecords.get(attendanceId);
      if (!existing || existing.workspaceId !== workspaceId) {
        throw new AttendanceNotFoundError();
      }
      await database.attendanceRecords.delete(attendanceId);
      const logs = await database.attendanceAuditLogs
        .where('attendanceId')
        .equals(attendanceId)
        .toArray();
      for (const log of logs) {
        if (log.workspaceId === workspaceId) {
          await database.attendanceAuditLogs.delete(log.id);
        }
      }
    },
  );
}
