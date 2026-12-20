export type AttendanceStatus = 'present' | 'late' | 'incomplete' | 'absent' | 'rest_day';

export type AttendanceSource = 'timer' | 'manual';

export type SessionPeriod = 'morning' | 'afternoon';

export interface BreakInterval {
  id: string;
  startAt: string; // UTC ISO timestamp
  endAt: string | null; // UTC ISO timestamp, or null while break is active
}

export interface AttendanceSession {
  period: SessionPeriod;
  timeInAt: string | null;
  timeOutAt: string | null;
  breaks: BreakInterval[];
  totalBreakSeconds: number;
  rawDurationSeconds: number;
  workingDurationSeconds: number;
  taskAccomplished: string;
}

export interface AttendanceRecord {
  id: string;
  workspaceId: string;
  date: string; // YYYY-MM-DD in local timezone
  timeInAt: string | null; // Derived earliest Time In across sessions
  timeOutAt: string | null; // Derived latest Time Out when no session is open, else null
  breaks: BreakInterval[]; // Derived combined breaks across sessions
  totalBreakSeconds: number;
  rawDurationSeconds: number;
  workingDurationSeconds: number;
  status: AttendanceStatus;
  source: AttendanceSource;
  notes: string; // Legacy compatibility field mirroring combined Task Accomplished
  morning?: AttendanceSession;
  afternoon?: AttendanceSession;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceAuditAction = 'created_manual' | 'corrected';

export interface AttendanceAuditSnapshot {
  date: string;
  timeInAt: string | null;
  timeOutAt: string | null;
  breaks: BreakInterval[];
  totalBreakSeconds: number;
  workingDurationSeconds: number;
  status: AttendanceStatus;
  source: AttendanceSource;
  notes: string;
  morning?: AttendanceSession;
  afternoon?: AttendanceSession;
}

export interface AttendanceAuditRecord {
  id: string;
  workspaceId: string;
  attendanceId: string;
  action: AttendanceAuditAction;
  reason: string;
  previousValues: AttendanceAuditSnapshot | null;
  newValues: AttendanceAuditSnapshot;
  changedAt: string;
}

export interface TempusBackupAttendance {
  records: AttendanceRecord[];
  auditHistory: AttendanceAuditRecord[];
}
