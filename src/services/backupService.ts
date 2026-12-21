import { CURRENT_WORKSPACE_SCHEMA_VERSION, db, type TempusDatabase } from '../db/database';
import type {
  AttendanceAuditRecord,
  AttendanceAuditSnapshot,
  AttendanceRecord,
  AttendanceSession,
  AttendanceSource,
  AttendanceStatus,
  BreakInterval,
  SessionPeriod,
  TempusBackupAttendance,
} from '../types/attendance';
import type {
  CalendarHolidayRecord,
  HolidayCategory,
  HolidaySource,
  TempusBackupCalendar,
  TempusBackupCalendarHoliday,
} from '../types/calendar';
import type {
  DttrDocumentRecord,
  DttrFieldMapping,
  DttrRecognitionStatus,
  DttrTemplateRecord,
  TempusBackupDttr,
  TempusBackupDttrDocument,
  TempusBackupDttrTemplate,
} from '../types/dttr';
import type {
  JournalEntryRecord,
  JournalStatus,
  TempusBackupJournal,
  TempusBackupJournalEntry,
} from '../types/journal';
import type {
  NotificationRecord,
  ReminderSettingsRecord,
  ReminderType,
  TempusBackupNotification,
  TempusBackupReminderSettings,
  TempusBackupReminders,
} from '../types/reminders';
import {
  DAYS_OF_WEEK,
  type AcademicInfoData,
  type CompanyPlacementData,
  type DayOfWeek,
  type DayScheduleConfig,
  type OjtProfileRecord,
  type OjtRequirementsData,
  type OnboardingCompletionStatus,
  type OnboardingFormData,
  type OnboardingStateRecord,
  type TempusBackupOnboarding,
  type WorkingScheduleData,
  type WorkingScheduleRecord,
  type WorkspaceOnboardingBundle,
} from '../types/onboarding';
import type { ThemePreference } from '../types/theme';
import type {
  AppPreferencesRecord,
  TempusBackupExtensions,
  TempusBackupPayload,
  WorkspaceRecord,
} from '../types/workspace';
import { isValidAvatarDataUrl } from './avatarService';
import { arrayBufferToBase64, base64ToArrayBuffer } from './dttrPdfService';
import {
  createDefaultOnboardingFormData,
  normalizeOnboardingFormData,
  TOTAL_ONBOARDING_STEPS,
} from './onboardingService';
import { generateWorkspaceId, isValidWorkspaceKey, normalizeWorkspaceKey } from './workspaceKey';
import {
  isValidPreferences,
  isValidWorkspace,
  validateWorkspaceName,
  WorkspaceNotFoundError,
} from './workspaceService';

export const BACKUP_APP_ID = 'tempus-standalone';
export const CURRENT_BACKUP_FORMAT_VERSION = 1;

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

export class ExistingWorkspaceConflictError extends Error {
  existingWorkspace: WorkspaceRecord;

  constructor(existingWorkspace: WorkspaceRecord) {
    super(
      `An active workspace ("${existingWorkspace.name}") already exists on this device. Explicit confirmation is required before replacing it.`,
    );
    this.name = 'ExistingWorkspaceConflictError';
    this.existingWorkspace = existingWorkspace;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDateString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

function isOnboardingStatus(value: unknown): value is OnboardingCompletionStatus {
  return value === 'not_started' || value === 'in_progress' || value === 'completed';
}

function validateRequirementsObject(raw: unknown): OjtRequirementsData {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding requirements section is invalid.');
  }
  if (typeof raw.requiredHours !== 'number' || !Number.isFinite(raw.requiredHours)) {
    throw new BackupValidationError('Backup onboarding requiredHours must be a valid number.');
  }
  if (
    typeof raw.startDate !== 'string' ||
    typeof raw.expectedCompletionDate !== 'string' ||
    typeof raw.additionalRequirements !== 'string'
  ) {
    throw new BackupValidationError('Backup onboarding requirements fields are invalid.');
  }

  return {
    requiredHours: raw.requiredHours,
    startDate: raw.startDate,
    expectedCompletionDate: raw.expectedCompletionDate,
    additionalRequirements: raw.additionalRequirements,
  };
}

function validateAcademicObject(raw: unknown): AcademicInfoData {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding academic section is invalid.');
  }
  const stringKeys: Array<keyof AcademicInfoData> = [
    'schoolName',
    'collegeOrDepartment',
    'courseProgram',
    'yearLevel',
    'academicYear',
    'semester',
    'studentId',
    'coordinatorName',
  ];
  for (const key of stringKeys) {
    if (typeof raw[key] !== 'string') {
      throw new BackupValidationError(`Backup academic field "${key}" must be a string.`);
    }
  }
  if (raw.studentFullName !== undefined && typeof raw.studentFullName !== 'string') {
    throw new BackupValidationError('Backup academic field "studentFullName" must be a string.');
  }
  return {
    ...(typeof raw.studentFullName === 'string' ? { studentFullName: raw.studentFullName } : {}),
    schoolName: raw.schoolName as string,
    collegeOrDepartment: raw.collegeOrDepartment as string,
    courseProgram: raw.courseProgram as string,
    yearLevel: raw.yearLevel as string,
    academicYear: raw.academicYear as string,
    semester: raw.semester as string,
    studentId: raw.studentId as string,
    coordinatorName: raw.coordinatorName as string,
  };
}

function validateCompanyObject(raw: unknown): CompanyPlacementData {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding company section is invalid.');
  }
  const stringKeys: Array<keyof CompanyPlacementData> = [
    'companyName',
    'department',
    'companyAddress',
    'internshipRole',
    'supervisorName',
    'supervisorPosition',
    'supervisorContact',
    'placementStartDate',
    'placementEndDate',
  ];
  for (const key of stringKeys) {
    if (typeof raw[key] !== 'string') {
      throw new BackupValidationError(`Backup company field "${key}" must be a string.`);
    }
  }
  return {
    companyName: raw.companyName as string,
    department: raw.department as string,
    companyAddress: raw.companyAddress as string,
    internshipRole: raw.internshipRole as string,
    supervisorName: raw.supervisorName as string,
    supervisorPosition: raw.supervisorPosition as string,
    supervisorContact: raw.supervisorContact as string,
    placementStartDate: raw.placementStartDate as string,
    placementEndDate: raw.placementEndDate as string,
  };
}

function validateScheduleObject(raw: unknown): WorkingScheduleData {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding working schedule section is invalid.');
  }
  if (raw.scheduleType !== 'fixed' && raw.scheduleType !== 'flexible') {
    throw new BackupValidationError('Backup scheduleType must be "fixed" or "flexible".');
  }
  if (
    typeof raw.defaultTimeIn !== 'string' ||
    typeof raw.defaultTimeOut !== 'string' ||
    typeof raw.defaultBreakMinutes !== 'number' ||
    !Number.isFinite(raw.defaultBreakMinutes) ||
    typeof raw.deductBreak !== 'boolean' ||
    typeof raw.useCustomDailySchedules !== 'boolean' ||
    !isPlainObject(raw.days)
  ) {
    throw new BackupValidationError('Backup working schedule contains invalid fields.');
  }

  const days = {} as Record<DayOfWeek, DayScheduleConfig>;
  for (const { key } of DAYS_OF_WEEK) {
    const entry = raw.days[key];
    if (
      !isPlainObject(entry) ||
      typeof entry.enabled !== 'boolean' ||
      typeof entry.timeIn !== 'string' ||
      typeof entry.timeOut !== 'string' ||
      typeof entry.breakDurationMinutes !== 'number' ||
      !Number.isFinite(entry.breakDurationMinutes) ||
      typeof entry.deductBreak !== 'boolean'
    ) {
      throw new BackupValidationError(`Backup schedule configuration for "${key}" is invalid.`);
    }
    days[key] = {
      day: key,
      enabled: entry.enabled,
      timeIn: entry.timeIn,
      timeOut: entry.timeOut,
      breakDurationMinutes: entry.breakDurationMinutes,
      deductBreak: entry.deductBreak,
    };
  }

  return {
    scheduleType: raw.scheduleType,
    defaultTimeIn: raw.defaultTimeIn,
    defaultTimeOut: raw.defaultTimeOut,
    defaultBreakMinutes: raw.defaultBreakMinutes,
    deductBreak: raw.deductBreak,
    useCustomDailySchedules: raw.useCustomDailySchedules,
    days,
  };
}

function validateOnboardingFormObject(raw: unknown): OnboardingFormData {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding draft data must be a JSON object.');
  }
  return normalizeOnboardingFormData({
    requirements: validateRequirementsObject(raw.requirements),
    schedule: validateScheduleObject(raw.schedule),
    academic: validateAcademicObject(raw.academic),
    company: validateCompanyObject(raw.company),
  });
}

function validateBackupOnboarding(raw: unknown): TempusBackupOnboarding {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup onboarding section must be a JSON object.');
  }
  if (!isOnboardingStatus(raw.status)) {
    throw new BackupValidationError('Backup onboarding status is invalid.');
  }
  if (
    typeof raw.currentStep !== 'number' ||
    !Number.isInteger(raw.currentStep) ||
    raw.currentStep < 0 ||
    raw.currentStep >= TOTAL_ONBOARDING_STEPS
  ) {
    throw new BackupValidationError('Backup onboarding currentStep is invalid.');
  }
  if (raw.completedAt !== null && !isIsoDateString(raw.completedAt)) {
    throw new BackupValidationError('Backup onboarding completedAt timestamp is invalid.');
  }

  let profile: TempusBackupOnboarding['profile'] = null;
  if (raw.profile !== null && raw.profile !== undefined) {
    if (!isPlainObject(raw.profile)) {
      throw new BackupValidationError('Backup onboarding profile must be an object or null.');
    }
    if (!isIsoDateString(raw.profile.createdAt) || !isIsoDateString(raw.profile.updatedAt)) {
      throw new BackupValidationError('Backup onboarding profile timestamps are invalid.');
    }
    profile = {
      requirements: validateRequirementsObject(raw.profile.requirements),
      academic: validateAcademicObject(raw.profile.academic),
      company: validateCompanyObject(raw.profile.company),
      createdAt: raw.profile.createdAt,
      updatedAt: raw.profile.updatedAt,
    };
  }

  let schedule: TempusBackupOnboarding['schedule'] = null;
  if (raw.schedule !== null && raw.schedule !== undefined) {
    if (!isPlainObject(raw.schedule)) {
      throw new BackupValidationError('Backup onboarding schedule must be an object or null.');
    }
    if (!isIsoDateString(raw.schedule.createdAt) || !isIsoDateString(raw.schedule.updatedAt)) {
      throw new BackupValidationError('Backup onboarding schedule timestamps are invalid.');
    }
    schedule = {
      schedule: validateScheduleObject(raw.schedule.schedule),
      createdAt: raw.schedule.createdAt,
      updatedAt: raw.schedule.updatedAt,
    };
  }

  let draft: OnboardingFormData | undefined;
  if (raw.draft !== undefined) {
    draft = validateOnboardingFormObject(raw.draft);
  }

  return {
    status: raw.status,
    currentStep: raw.currentStep,
    completedAt: raw.completedAt,
    profile,
    schedule,
    ...(draft ? { draft } : {}),
  };
}

function isAttendanceStatusValue(value: unknown): value is AttendanceStatus {
  return (
    value === 'present' ||
    value === 'late' ||
    value === 'incomplete' ||
    value === 'absent' ||
    value === 'rest_day'
  );
}

function isAttendanceSourceValue(value: unknown): value is AttendanceSource {
  return value === 'timer' || value === 'manual';
}

function validateBreakArray(raw: unknown): BreakInterval[] {
  if (!Array.isArray(raw)) {
    throw new BackupValidationError('Backup attendance breaks must be an array.');
  }
  return raw.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup break entry must be an object.');
    }
    if (typeof item.id !== 'string' || item.id.trim().length === 0) {
      throw new BackupValidationError('Backup break entry is missing a valid ID.');
    }
    if (!isIsoDateString(item.startAt)) {
      throw new BackupValidationError('Backup break entry has an invalid startAt timestamp.');
    }
    if (item.endAt !== null && !isIsoDateString(item.endAt)) {
      throw new BackupValidationError('Backup break entry has an invalid endAt timestamp.');
    }
    return {
      id: item.id,
      startAt: item.startAt,
      endAt: item.endAt,
    };
  });
}

function validateSessionObject(raw: unknown, expectedPeriod: SessionPeriod): AttendanceSession {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError(`Backup ${expectedPeriod} session must be an object.`);
  }
  if (
    (raw.timeInAt !== null && !isIsoDateString(raw.timeInAt)) ||
    (raw.timeOutAt !== null && !isIsoDateString(raw.timeOutAt)) ||
    typeof raw.totalBreakSeconds !== 'number' ||
    !Number.isFinite(raw.totalBreakSeconds) ||
    typeof raw.rawDurationSeconds !== 'number' ||
    !Number.isFinite(raw.rawDurationSeconds) ||
    typeof raw.workingDurationSeconds !== 'number' ||
    !Number.isFinite(raw.workingDurationSeconds) ||
    typeof raw.taskAccomplished !== 'string'
  ) {
    throw new BackupValidationError(`Backup ${expectedPeriod} session contains invalid fields.`);
  }
  return {
    period: expectedPeriod,
    timeInAt: raw.timeInAt,
    timeOutAt: raw.timeOutAt,
    breaks: validateBreakArray(raw.breaks),
    totalBreakSeconds: Math.max(0, raw.totalBreakSeconds),
    rawDurationSeconds: Math.max(0, raw.rawDurationSeconds),
    workingDurationSeconds: Math.max(0, raw.workingDurationSeconds),
    taskAccomplished: raw.taskAccomplished,
  };
}

function validateAuditSnapshotObject(raw: unknown): AttendanceAuditSnapshot {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup audit snapshot must be an object.');
  }
  if (
    typeof raw.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(raw.date) ||
    (raw.timeInAt !== null && !isIsoDateString(raw.timeInAt)) ||
    (raw.timeOutAt !== null && !isIsoDateString(raw.timeOutAt)) ||
    !isAttendanceStatusValue(raw.status) ||
    !isAttendanceSourceValue(raw.source) ||
    typeof raw.notes !== 'string' ||
    typeof raw.totalBreakSeconds !== 'number' ||
    !Number.isFinite(raw.totalBreakSeconds) ||
    typeof raw.workingDurationSeconds !== 'number' ||
    !Number.isFinite(raw.workingDurationSeconds)
  ) {
    throw new BackupValidationError('Backup audit snapshot contains invalid fields.');
  }
  return {
    date: raw.date,
    timeInAt: raw.timeInAt,
    timeOutAt: raw.timeOutAt,
    breaks: validateBreakArray(raw.breaks),
    totalBreakSeconds: Math.max(0, raw.totalBreakSeconds),
    workingDurationSeconds: Math.max(0, raw.workingDurationSeconds),
    status: raw.status,
    source: raw.source,
    notes: raw.notes,
    ...(raw.morning !== undefined ? { morning: validateSessionObject(raw.morning, 'morning') } : {}),
    ...(raw.afternoon !== undefined
      ? { afternoon: validateSessionObject(raw.afternoon, 'afternoon') }
      : {}),
  };
}

function validateBackupAttendance(raw: unknown): TempusBackupAttendance {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup attendance section must be a JSON object.');
  }
  if (!Array.isArray(raw.records) || !Array.isArray(raw.auditHistory)) {
    throw new BackupValidationError(
      'Backup attendance section must contain records and auditHistory arrays.',
    );
  }

  const records: AttendanceRecord[] = raw.records.map((entry) => {
    if (!isPlainObject(entry)) {
      throw new BackupValidationError('Backup attendance record must be an object.');
    }
    if (
      typeof entry.id !== 'string' ||
      entry.id.trim().length === 0 ||
      typeof entry.workspaceId !== 'string' ||
      typeof entry.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
      (entry.timeInAt !== null && !isIsoDateString(entry.timeInAt)) ||
      (entry.timeOutAt !== null && !isIsoDateString(entry.timeOutAt)) ||
      !isAttendanceStatusValue(entry.status) ||
      !isAttendanceSourceValue(entry.source) ||
      typeof entry.notes !== 'string' ||
      typeof entry.totalBreakSeconds !== 'number' ||
      !Number.isFinite(entry.totalBreakSeconds) ||
      typeof entry.rawDurationSeconds !== 'number' ||
      !Number.isFinite(entry.rawDurationSeconds) ||
      typeof entry.workingDurationSeconds !== 'number' ||
      !Number.isFinite(entry.workingDurationSeconds) ||
      !isIsoDateString(entry.createdAt) ||
      !isIsoDateString(entry.updatedAt)
    ) {
      throw new BackupValidationError('Backup attendance record contains invalid fields.');
    }
    return {
      id: entry.id,
      workspaceId: entry.workspaceId,
      date: entry.date,
      timeInAt: entry.timeInAt,
      timeOutAt: entry.timeOutAt,
      breaks: validateBreakArray(entry.breaks),
      totalBreakSeconds: Math.max(0, entry.totalBreakSeconds),
      rawDurationSeconds: Math.max(0, entry.rawDurationSeconds),
      workingDurationSeconds: Math.max(0, entry.workingDurationSeconds),
      status: entry.status,
      source: entry.source,
      notes: entry.notes,
      ...(entry.morning !== undefined
        ? { morning: validateSessionObject(entry.morning, 'morning') }
        : {}),
      ...(entry.afternoon !== undefined
        ? { afternoon: validateSessionObject(entry.afternoon, 'afternoon') }
        : {}),
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
  });

  const auditHistory: AttendanceAuditRecord[] = raw.auditHistory.map((entry) => {
    if (!isPlainObject(entry)) {
      throw new BackupValidationError('Backup attendance audit entry must be an object.');
    }
    if (
      typeof entry.id !== 'string' ||
      entry.id.trim().length === 0 ||
      typeof entry.workspaceId !== 'string' ||
      typeof entry.attendanceId !== 'string' ||
      (entry.action !== 'created_manual' && entry.action !== 'corrected') ||
      typeof entry.reason !== 'string' ||
      !isIsoDateString(entry.changedAt)
    ) {
      throw new BackupValidationError('Backup attendance audit entry contains invalid fields.');
    }
    return {
      id: entry.id,
      workspaceId: entry.workspaceId,
      attendanceId: entry.attendanceId,
      action: entry.action,
      reason: entry.reason,
      previousValues:
        entry.previousValues === null ? null : validateAuditSnapshotObject(entry.previousValues),
      newValues: validateAuditSnapshotObject(entry.newValues),
      changedAt: entry.changedAt,
    };
  });

  return { records, auditHistory };
}

export function validateBackupPayload(raw: unknown): TempusBackupPayload {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup file must contain a valid JSON object.');
  }

  if (raw.app !== BACKUP_APP_ID) {
    throw new BackupValidationError(
      'This file is not a recognized Tempus Standalone backup.',
    );
  }

  if (raw.backupFormatVersion !== CURRENT_BACKUP_FORMAT_VERSION) {
    throw new BackupValidationError(
      `Unsupported backup format version (${String(raw.backupFormatVersion)}). Expected version ${CURRENT_BACKUP_FORMAT_VERSION}.`,
    );
  }

  if (!isIsoDateString(raw.exportedAt)) {
    throw new BackupValidationError('Backup is missing a valid export timestamp.');
  }

  if (!isPlainObject(raw.workspace)) {
    throw new BackupValidationError('Backup is missing workspace information.');
  }

  const ws = raw.workspace;
  if (typeof ws.id !== 'string' || ws.id.trim().length === 0) {
    throw new BackupValidationError('Backup workspace is missing a valid ID.');
  }

  if (!isValidWorkspaceKey(ws.workspaceKey)) {
    throw new BackupValidationError('Backup workspace key has an invalid format.');
  }

  if (typeof ws.name !== 'string') {
    throw new BackupValidationError('Backup workspace is missing a valid name.');
  }

  let validatedName: string;
  try {
    validatedName = validateWorkspaceName(ws.name);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid workspace name.';
    throw new BackupValidationError(`Backup workspace name is invalid: ${message}`);
  }

  if (!isIsoDateString(ws.createdAt) || !isIsoDateString(ws.updatedAt)) {
    throw new BackupValidationError('Backup workspace has invalid creation or update dates.');
  }

  if (
    typeof ws.schemaVersion !== 'number' ||
    !Number.isInteger(ws.schemaVersion) ||
    ws.schemaVersion < 1
  ) {
    throw new BackupValidationError('Backup workspace has an invalid schema version.');
  }

  if (
    ws.avatarDataUrl !== undefined &&
    ws.avatarDataUrl !== null &&
    !isValidAvatarDataUrl(ws.avatarDataUrl)
  ) {
    throw new BackupValidationError('Backup workspace profile picture data is invalid.');
  }

  if (!isPlainObject(raw.preferences)) {
    throw new BackupValidationError('Backup is missing workspace preferences.');
  }

  const prefs = raw.preferences;
  if (!isThemePreference(prefs.themePreference)) {
    throw new BackupValidationError('Backup contains an unsupported theme preference.');
  }

  if (!isIsoDateString(prefs.createdAt) || !isIsoDateString(prefs.updatedAt)) {
    throw new BackupValidationError('Backup preferences contain invalid timestamps.');
  }

  let extensions: TempusBackupExtensions | undefined;
  if (raw.extensions !== undefined) {
    if (!isPlainObject(raw.extensions)) {
      throw new BackupValidationError('Backup extensions section must be a JSON object.');
    }
    extensions = { ...raw.extensions };
    if (raw.extensions.onboarding !== undefined) {
      extensions.onboarding = validateBackupOnboarding(raw.extensions.onboarding);
    }
    if (raw.extensions.attendance !== undefined) {
      extensions.attendance = validateBackupAttendance(raw.extensions.attendance);
    }
    if (raw.extensions.dttr !== undefined) {
      extensions.dttr = validateBackupDttr(raw.extensions.dttr);
    }
    if (raw.extensions.calendar !== undefined) {
      extensions.calendar = validateBackupCalendar(raw.extensions.calendar);
    }
    if (raw.extensions.journal !== undefined) {
      extensions.journal = validateBackupJournal(raw.extensions.journal);
    }
    if (raw.extensions.reminders !== undefined) {
      extensions.reminders = validateBackupReminders(raw.extensions.reminders);
    }
  }

  return {
    app: BACKUP_APP_ID,
    backupFormatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    exportedAt: raw.exportedAt,
    workspace: {
      id: ws.id.trim(),
      workspaceKey: normalizeWorkspaceKey(ws.workspaceKey),
      name: validatedName,
      ...(ws.avatarDataUrl !== undefined ? { avatarDataUrl: ws.avatarDataUrl } : {}),
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
      schemaVersion: ws.schemaVersion,
    },
    preferences: {
      themePreference: prefs.themePreference,
      ...(typeof prefs.timePickerSoundEnabled === 'boolean'
        ? { timePickerSoundEnabled: prefs.timePickerSoundEnabled }
        : {}),
      createdAt: prefs.createdAt,
      updatedAt: prefs.updatedAt,
    },
    ...(extensions ? { extensions } : {}),
  };
}

function validateBackupDttr(raw: unknown): TempusBackupDttr {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup DTTR section must be a JSON object.');
  }
  const templatesRaw = Array.isArray(raw.templates) ? raw.templates : [];
  const documentsRaw = Array.isArray(raw.documents) ? raw.documents : [];

  const templates: TempusBackupDttrTemplate[] = templatesRaw.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup DTTR template entry is invalid.');
    }
    if (
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.fileName !== 'string' ||
      typeof item.pdfBase64 !== 'string' ||
      typeof item.pageCount !== 'number'
    ) {
      throw new BackupValidationError('Backup DTTR template is missing required fields.');
    }
    const mappings: DttrFieldMapping[] = Array.isArray(item.mappings)
      ? (item.mappings as DttrFieldMapping[])
      : [];
    const validStatuses: DttrRecognitionStatus[] = ['recognized', 'partial', 'unrecognized', 'manual'];
    const recognitionStatus =
      typeof item.recognitionStatus === 'string' &&
      validStatuses.includes(item.recognitionStatus as DttrRecognitionStatus)
        ? (item.recognitionStatus as DttrRecognitionStatus)
        : undefined;

    return {
      id: item.id,
      name: item.name,
      fileName: item.fileName,
      fileSize: typeof item.fileSize === 'number' ? item.fileSize : 0,
      pageCount: item.pageCount,
      pdfBase64: item.pdfBase64,
      hasFormFields: Boolean(item.hasFormFields),
      formFieldNames: Array.isArray(item.formFieldNames)
        ? item.formFieldNames.filter((n): n is string => typeof n === 'string')
        : [],
      mappings,
      ...(typeof item.isDefault === 'boolean' ? { isDefault: item.isDefault } : {}),
      ...(recognitionStatus ? { recognitionStatus } : {}),
      ...(Array.isArray(item.recognitionWarnings)
        ? {
            recognitionWarnings: item.recognitionWarnings.filter(
              (w): w is string => typeof w === 'string',
            ),
          }
        : {}),
      ...(Array.isArray(item.recognizedFields)
        ? {
            recognizedFields: item.recognizedFields.filter(
              (f): f is string => typeof f === 'string',
            ),
          }
        : {}),
      ...(typeof item.lastRecognizedAt === 'string'
        ? { lastRecognizedAt: item.lastRecognizedAt }
        : {}),
      createdAt: isIsoDateString(item.createdAt) ? item.createdAt : new Date().toISOString(),
      updatedAt: isIsoDateString(item.updatedAt) ? item.updatedAt : new Date().toISOString(),
    };
  });

  const documents: TempusBackupDttrDocument[] = documentsRaw.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup DTTR document entry is invalid.');
    }
    if (
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.pdfBase64 !== 'string' ||
      typeof item.pageCount !== 'number'
    ) {
      throw new BackupValidationError('Backup DTTR document is missing required fields.');
    }
    return {
      id: item.id,
      templateId: typeof item.templateId === 'string' ? item.templateId : null,
      templateName: typeof item.templateName === 'string' ? item.templateName : '',
      name: item.name,
      dateFrom: typeof item.dateFrom === 'string' ? item.dateFrom : '',
      dateTo: typeof item.dateTo === 'string' ? item.dateTo : '',
      fileSize: typeof item.fileSize === 'number' ? item.fileSize : 0,
      pageCount: item.pageCount,
      pdfBase64: item.pdfBase64,
      totalRenderedHours: typeof item.totalRenderedHours === 'number' ? item.totalRenderedHours : 0,
      cumulativeOjtHours: typeof item.cumulativeOjtHours === 'number' ? item.cumulativeOjtHours : 0,
      recordsIncluded: typeof item.recordsIncluded === 'number' ? item.recordsIncluded : 0,
      createdAt: isIsoDateString(item.createdAt) ? item.createdAt : new Date().toISOString(),
    };
  });

  return { templates, documents };
}

function validateBackupCalendar(raw: unknown): TempusBackupCalendar {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup calendar section must be a JSON object.');
  }
  const rawList = Array.isArray(raw.holidays) ? raw.holidays : [];
  const validCategories: HolidayCategory[] = [
    'regular_holiday',
    'special_non_working',
    'company_holiday',
    'school_holiday',
    'personal_day_off',
    'other',
  ];
  const validSources: HolidaySource[] = ['ph_suggestion', 'custom'];

  const holidays: TempusBackupCalendarHoliday[] = rawList.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup calendar holiday entry is invalid.');
    }
    if (
      typeof item.id !== 'string' ||
      typeof item.date !== 'string' ||
      typeof item.name !== 'string' ||
      !validCategories.includes(item.category as HolidayCategory)
    ) {
      throw new BackupValidationError('Backup calendar holiday is missing required fields.');
    }
    const source: HolidaySource = validSources.includes(item.source as HolidaySource)
      ? (item.source as HolidaySource)
      : 'custom';

    return {
      id: item.id,
      date: item.date,
      name: item.name,
      category: item.category as HolidayCategory,
      source,
      isConfirmed: typeof item.isConfirmed === 'boolean' ? item.isConfirmed : true,
      ...(typeof item.notes === 'string' ? { notes: item.notes } : {}),
      createdAt: isIsoDateString(item.createdAt) ? item.createdAt : new Date().toISOString(),
      updatedAt: isIsoDateString(item.updatedAt) ? item.updatedAt : new Date().toISOString(),
    };
  });

  return { holidays };
}

function validateBackupJournal(raw: unknown): TempusBackupJournal {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup journal section must be a JSON object.');
  }
  const rawList = Array.isArray(raw.entries) ? raw.entries : [];
  const entries: TempusBackupJournalEntry[] = rawList.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup journal entry is invalid.');
    }
    if (
      typeof item.id !== 'string' ||
      typeof item.date !== 'string' ||
      typeof item.tasksPerformed !== 'string'
    ) {
      throw new BackupValidationError('Backup journal entry is missing required fields.');
    }
    const status: JournalStatus =
      item.status === 'completed' || item.status === 'draft' ? item.status : 'draft';
    const nowFallback = new Date().toISOString();

    return {
      id: item.id,
      date: item.date,
      tasksPerformed: item.tasksPerformed,
      learnings: typeof item.learnings === 'string' ? item.learnings : '',
      challenges: typeof item.challenges === 'string' ? item.challenges : '',
      dailyReflection: typeof item.dailyReflection === 'string' ? item.dailyReflection : '',
      additionalNotes: typeof item.additionalNotes === 'string' ? item.additionalNotes : '',
      status,
      createdAt: isIsoDateString(item.createdAt) ? item.createdAt : nowFallback,
      updatedAt: isIsoDateString(item.updatedAt) ? item.updatedAt : nowFallback,
      completedAt:
        typeof item.completedAt === 'string' && isIsoDateString(item.completedAt)
          ? item.completedAt
          : null,
      editedAt:
        typeof item.editedAt === 'string' && isIsoDateString(item.editedAt)
          ? item.editedAt
          : null,
    };
  });

  return { entries };
}

function validateBackupReminders(raw: unknown): TempusBackupReminders {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup reminders section must be a JSON object.');
  }
  const nowFallback = new Date().toISOString();
  const validTypes: ReminderType[] = ['time_in', 'time_out', 'daily_journal', 'ojt_progress'];

  let settings: TempusBackupReminderSettings | null = null;
  if (raw.settings !== null && raw.settings !== undefined) {
    if (!isPlainObject(raw.settings)) {
      throw new BackupValidationError('Backup reminder settings must be an object or null.');
    }
    const s = raw.settings;
    settings = {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
      timeInEnabled: typeof s.timeInEnabled === 'boolean' ? s.timeInEnabled : true,
      timeInMinutesBefore:
        typeof s.timeInMinutesBefore === 'number' && Number.isFinite(s.timeInMinutesBefore)
          ? Math.max(0, Math.min(120, s.timeInMinutesBefore))
          : 15,
      timeOutEnabled: typeof s.timeOutEnabled === 'boolean' ? s.timeOutEnabled : true,
      timeOutMinutesOffset:
        typeof s.timeOutMinutesOffset === 'number' && Number.isFinite(s.timeOutMinutesOffset)
          ? s.timeOutMinutesOffset
          : 0,
      dailyJournalEnabled:
        typeof s.dailyJournalEnabled === 'boolean' ? s.dailyJournalEnabled : true,
      dailyJournalTime: typeof s.dailyJournalTime === 'string' ? s.dailyJournalTime : '18:00',
      ojtProgressEnabled: typeof s.ojtProgressEnabled === 'boolean' ? s.ojtProgressEnabled : true,
      ojtProgressDayOfWeek:
        typeof s.ojtProgressDayOfWeek === 'number' &&
        s.ojtProgressDayOfWeek >= 0 &&
        s.ojtProgressDayOfWeek <= 6
          ? Math.floor(s.ojtProgressDayOfWeek)
          : 0,
      ojtProgressTime: typeof s.ojtProgressTime === 'string' ? s.ojtProgressTime : '18:00',
      createdAt: isIsoDateString(s.createdAt) ? s.createdAt : nowFallback,
      updatedAt: isIsoDateString(s.updatedAt) ? s.updatedAt : nowFallback,
    };
  }

  const rawNotifs = Array.isArray(raw.notifications) ? raw.notifications : [];
  const notifications: TempusBackupNotification[] = rawNotifs.map((item) => {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('Backup notification record is invalid.');
    }
    if (
      typeof item.id !== 'string' ||
      typeof item.dedupeKey !== 'string' ||
      typeof item.title !== 'string' ||
      !validTypes.includes(item.type as ReminderType)
    ) {
      throw new BackupValidationError('Backup notification is missing required fields.');
    }
    return {
      id: item.id,
      type: item.type as ReminderType,
      dedupeKey: item.dedupeKey,
      title: item.title,
      description: typeof item.description === 'string' ? item.description : '',
      route: typeof item.route === 'string' ? item.route : '/app/dashboard',
      scheduledFor: isIsoDateString(item.scheduledFor) ? item.scheduledFor : nowFallback,
      isRead: typeof item.isRead === 'boolean' ? item.isRead : false,
      readAt:
        typeof item.readAt === 'string' && isIsoDateString(item.readAt) ? item.readAt : null,
      createdAt: isIsoDateString(item.createdAt) ? item.createdAt : nowFallback,
    };
  });

  return { settings, notifications };
}

export function parseBackupJson(jsonText: string): TempusBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new BackupValidationError(
      'Unable to read backup file. Please select a valid, uncorrupted JSON backup file.',
    );
  }
  return validateBackupPayload(parsed);
}

export function createBackupFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `tempus-backup-${year}-${month}-${day}.json`;
}

export interface ExportBackupResult {
  payload: TempusBackupPayload;
  json: string;
  filename: string;
}

export async function exportWorkspaceBackup(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<ExportBackupResult> {
  const result = await database.transaction(
    'r',
    [
      database.workspaces,
      database.appPreferences,
      database.ojtProfiles,
      database.workingSchedules,
      database.onboardingStates,
      database.attendanceRecords,
      database.attendanceAuditLogs,
      database.dttrTemplates,
      database.dttrDocuments,
      database.calendarHolidays,
      database.journalEntries,
      database.reminderSettings,
      database.notifications,
    ],
    async () => {
      const workspace = await database.workspaces.get(workspaceId);
      if (!workspace || !isValidWorkspace(workspace)) {
        throw new WorkspaceNotFoundError('Active workspace could not be found to export.');
      }

      const [
        prefs,
        ojtProfile,
        workingSchedule,
        onboardingState,
        attendanceRecords,
        attendanceAuditLogs,
        dttrTemplates,
        dttrDocuments,
        calendarHolidays,
        journalEntries,
      ] = await Promise.all([
        database.appPreferences.where('workspaceId').equals(workspaceId).first(),
        database.ojtProfiles.where('workspaceId').equals(workspaceId).first(),
        database.workingSchedules.where('workspaceId').equals(workspaceId).first(),
        database.onboardingStates.where('workspaceId').equals(workspaceId).first(),
        database.attendanceRecords.where('workspaceId').equals(workspaceId).toArray(),
        database.attendanceAuditLogs.where('workspaceId').equals(workspaceId).toArray(),
        database.dttrTemplates.where('workspaceId').equals(workspaceId).toArray(),
        database.dttrDocuments.where('workspaceId').equals(workspaceId).toArray(),
        database.calendarHolidays.where('workspaceId').equals(workspaceId).toArray(),
        database.journalEntries.where('workspaceId').equals(workspaceId).toArray(),
      ]);

      const validPrefs = isValidPreferences(prefs) ? prefs : null;
      const now = new Date().toISOString();
      const extensions: TempusBackupExtensions = {};

      if (onboardingState || ojtProfile || workingSchedule) {
        const onboardingExport: TempusBackupOnboarding = {
          status: onboardingState?.status ?? (ojtProfile && workingSchedule ? 'completed' : 'in_progress'),
          currentStep: onboardingState?.currentStep ?? (ojtProfile && workingSchedule ? TOTAL_ONBOARDING_STEPS - 1 : 0),
          completedAt: onboardingState?.completedAt ?? null,
          profile: ojtProfile
            ? {
                requirements: ojtProfile.requirements,
                academic: ojtProfile.academic,
                company: ojtProfile.company,
                createdAt: ojtProfile.createdAt,
                updatedAt: ojtProfile.updatedAt,
              }
            : null,
          schedule: workingSchedule
            ? {
                schedule: workingSchedule.schedule,
                createdAt: workingSchedule.createdAt,
                updatedAt: workingSchedule.updatedAt,
              }
            : null,
          ...(onboardingState?.draft ? { draft: onboardingState.draft } : {}),
        };
        extensions.onboarding = onboardingExport;
      }

      if (attendanceRecords.length > 0 || attendanceAuditLogs.length > 0) {
        extensions.attendance = {
          records: attendanceRecords,
          auditHistory: attendanceAuditLogs,
        };
      }

      if (dttrTemplates.length > 0 || dttrDocuments.length > 0) {
        extensions.dttr = {
          templates: dttrTemplates.map((tpl) => ({
            id: tpl.id,
            name: tpl.name,
            fileName: tpl.fileName,
            fileSize: tpl.fileSize,
            pageCount: tpl.pageCount,
            pdfBase64: arrayBufferToBase64(tpl.pdfData),
            hasFormFields: tpl.hasFormFields,
            formFieldNames: tpl.formFieldNames,
            mappings: tpl.mappings,
            ...(typeof tpl.isDefault === 'boolean' ? { isDefault: tpl.isDefault } : {}),
            ...(tpl.recognitionStatus ? { recognitionStatus: tpl.recognitionStatus } : {}),
            ...(tpl.recognitionWarnings ? { recognitionWarnings: tpl.recognitionWarnings } : {}),
            ...(tpl.recognizedFields ? { recognizedFields: tpl.recognizedFields } : {}),
            ...(tpl.lastRecognizedAt ? { lastRecognizedAt: tpl.lastRecognizedAt } : {}),
            createdAt: tpl.createdAt,
            updatedAt: tpl.updatedAt,
          })),
          documents: dttrDocuments.map((doc) => ({
            id: doc.id,
            templateId: doc.templateId,
            templateName: doc.templateName,
            name: doc.name,
            dateFrom: doc.dateFrom,
            dateTo: doc.dateTo,
            fileSize: doc.fileSize,
            pageCount: doc.pageCount,
            pdfBase64: arrayBufferToBase64(doc.pdfData),
            totalRenderedHours: doc.totalRenderedHours,
            cumulativeOjtHours: doc.cumulativeOjtHours,
            recordsIncluded: doc.recordsIncluded,
            createdAt: doc.createdAt,
          })),
        };
      }

      if (calendarHolidays.length > 0) {
        extensions.calendar = {
          holidays: calendarHolidays.map((h) => ({
            id: h.id,
            date: h.date,
            name: h.name,
            category: h.category,
            source: h.source,
            isConfirmed: h.isConfirmed,
            ...(h.notes ? { notes: h.notes } : {}),
            createdAt: h.createdAt,
            updatedAt: h.updatedAt,
          })),
        };
      }

      if (journalEntries.length > 0) {
        extensions.journal = {
          entries: journalEntries.map((entry) => ({
            id: entry.id,
            date: entry.date,
            tasksPerformed: entry.tasksPerformed,
            learnings: entry.learnings,
            challenges: entry.challenges,
            dailyReflection: entry.dailyReflection,
            additionalNotes: entry.additionalNotes,
            status: entry.status,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
            completedAt: entry.completedAt,
            editedAt: entry.editedAt,
          })),
        };
      }

      const reminderSetting = await database.reminderSettings
        .where('workspaceId')
        .equals(workspaceId)
        .first();
      const notificationsList = await database.notifications
        .where('workspaceId')
        .equals(workspaceId)
        .toArray();
      if (reminderSetting || notificationsList.length > 0) {
        extensions.reminders = {
          settings: reminderSetting
            ? {
                enabled: reminderSetting.enabled,
                timeInEnabled: reminderSetting.timeInEnabled,
                timeInMinutesBefore: reminderSetting.timeInMinutesBefore,
                timeOutEnabled: reminderSetting.timeOutEnabled,
                timeOutMinutesOffset: reminderSetting.timeOutMinutesOffset,
                dailyJournalEnabled: reminderSetting.dailyJournalEnabled,
                dailyJournalTime: reminderSetting.dailyJournalTime,
                ojtProgressEnabled: reminderSetting.ojtProgressEnabled,
                ojtProgressDayOfWeek: reminderSetting.ojtProgressDayOfWeek,
                ojtProgressTime: reminderSetting.ojtProgressTime,
                createdAt: reminderSetting.createdAt,
                updatedAt: reminderSetting.updatedAt,
              }
            : null,
          notifications: notificationsList.map((n) => ({
            id: n.id,
            type: n.type,
            dedupeKey: n.dedupeKey,
            title: n.title,
            description: n.description,
            route: n.route,
            scheduledFor: n.scheduledFor,
            isRead: n.isRead,
            readAt: n.readAt,
            createdAt: n.createdAt,
          })),
        };
      }

      const payload: TempusBackupPayload = {
        app: BACKUP_APP_ID,
        backupFormatVersion: CURRENT_BACKUP_FORMAT_VERSION,
        exportedAt: now,
        workspace: {
          id: workspace.id,
          workspaceKey: workspace.workspaceKey,
          name: workspace.name,
          ...(workspace.avatarDataUrl !== undefined
            ? { avatarDataUrl: workspace.avatarDataUrl }
            : {}),
          createdAt: workspace.createdAt,
          updatedAt: workspace.updatedAt,
          schemaVersion: workspace.schemaVersion,
        },
        preferences: validPrefs
          ? {
              themePreference: validPrefs.themePreference,
              ...(typeof validPrefs.timePickerSoundEnabled === 'boolean'
                ? { timePickerSoundEnabled: validPrefs.timePickerSoundEnabled }
                : {}),
              createdAt: validPrefs.createdAt,
              updatedAt: validPrefs.updatedAt,
            }
          : {
              themePreference: 'system',
              createdAt: workspace.createdAt,
              updatedAt: now,
            },
        extensions,
      };

      return validateBackupPayload(payload);
    },
  );

  return {
    payload: result,
    json: JSON.stringify(result, null, 2),
    filename: createBackupFilename(),
  };
}

export function downloadBackupFile(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export interface RestoreBackupOptions {
  allowReplaceExisting: boolean;
}

export interface RestoreBackupResult {
  workspace: WorkspaceRecord;
  preferences: AppPreferencesRecord;
  onboarding: WorkspaceOnboardingBundle;
  replacedExisting: boolean;
}

/**
 * Restores a validated backup payload atomically inside an IndexedDB transaction.
 * Refuses to overwrite an existing active workspace unless explicitly confirmed.
 * Previous active workspaces are archived (isActive = false) rather than silently deleted.
 * Fully compatible with older Phase 2 backups lacking extensions.onboarding.
 */
export async function restoreWorkspaceBackup(
  payload: TempusBackupPayload,
  options: RestoreBackupOptions,
  database: TempusDatabase = db,
): Promise<RestoreBackupResult> {
  const validated = validateBackupPayload(payload);

  return database.transaction(
    'rw',
    [
      database.workspaces,
      database.appPreferences,
      database.ojtProfiles,
      database.workingSchedules,
      database.onboardingStates,
      database.attendanceRecords,
      database.attendanceAuditLogs,
      database.dttrTemplates,
      database.dttrDocuments,
      database.calendarHolidays,
      database.journalEntries,
      database.reminderSettings,
      database.notifications,
    ],
    async () => {
      const allWorkspaces = await database.workspaces.toArray();
      const activeWorkspaces = allWorkspaces.filter(
        (record) => isValidWorkspace(record) && record.isActive,
      );

      if (activeWorkspaces.length > 0 && !options.allowReplaceExisting) {
        throw new ExistingWorkspaceConflictError(activeWorkspaces[0]);
      }

      const now = new Date().toISOString();
      let replacedExisting = false;

      // Deactivate existing active workspaces (preserve them as archived unless replaced by same ID/key)
      for (const existing of activeWorkspaces) {
        replacedExisting = true;
        await database.workspaces.put({
          ...existing,
          isActive: false,
          updatedAt: now,
        });
      }

      // Handle unique workspaceKey conflict cleanly if an older archived workspace holds the same key
      const sameKeyRecord = await database.workspaces
        .where('workspaceKey')
        .equals(validated.workspace.workspaceKey)
        .first();

      const targetWorkspaceId = validated.workspace.id;
      if (sameKeyRecord && sameKeyRecord.id !== targetWorkspaceId) {
        if (!options.allowReplaceExisting) {
          throw new ExistingWorkspaceConflictError(sameKeyRecord);
        }
        await database.workspaces.delete(sameKeyRecord.id);
        await database.appPreferences.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.ojtProfiles.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.workingSchedules.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.onboardingStates.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.attendanceRecords.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.attendanceAuditLogs.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.dttrTemplates.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.dttrDocuments.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.calendarHolidays.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.journalEntries.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.reminderSettings.where('workspaceId').equals(sameKeyRecord.id).delete();
        await database.notifications.where('workspaceId').equals(sameKeyRecord.id).delete();
      }

      const restoredWorkspace: WorkspaceRecord = {
        id: targetWorkspaceId,
        workspaceKey: validated.workspace.workspaceKey,
        name: validated.workspace.name,
        ...(validated.workspace.avatarDataUrl !== undefined
          ? { avatarDataUrl: validated.workspace.avatarDataUrl }
          : {}),
        createdAt: validated.workspace.createdAt,
        updatedAt: now,
        schemaVersion: Math.max(
          validated.workspace.schemaVersion,
          CURRENT_WORKSPACE_SCHEMA_VERSION,
        ),
        isActive: true,
      };

      await database.workspaces.put(restoredWorkspace);

      const existingPref = await database.appPreferences
        .where('workspaceId')
        .equals(targetWorkspaceId)
        .first();

      const restoredPreferences: AppPreferencesRecord = {
        id: existingPref ? existingPref.id : generateWorkspaceId(),
        workspaceId: targetWorkspaceId,
        themePreference: validated.preferences.themePreference,
        ...(typeof validated.preferences.timePickerSoundEnabled === 'boolean'
          ? { timePickerSoundEnabled: validated.preferences.timePickerSoundEnabled }
          : existingPref?.timePickerSoundEnabled !== undefined
            ? { timePickerSoundEnabled: existingPref.timePickerSoundEnabled }
            : {}),
        createdAt: validated.preferences.createdAt,
        updatedAt: now,
      };

      await database.appPreferences.put(restoredPreferences);

      const onboardingBackup = validated.extensions?.onboarding;
      const onboarding: WorkspaceOnboardingBundle = {
        state: null,
        profile: null,
        schedule: null,
      };

      if (onboardingBackup) {
        const [existingProfile, existingSchedule, existingState] = await Promise.all([
          database.ojtProfiles.where('workspaceId').equals(targetWorkspaceId).first(),
          database.workingSchedules.where('workspaceId').equals(targetWorkspaceId).first(),
          database.onboardingStates.where('workspaceId').equals(targetWorkspaceId).first(),
        ]);

        if (onboardingBackup.profile) {
          const restoredProfile: OjtProfileRecord = {
            id: existingProfile ? existingProfile.id : generateWorkspaceId(),
            workspaceId: targetWorkspaceId,
            requirements: onboardingBackup.profile.requirements,
            academic: onboardingBackup.profile.academic,
            company: onboardingBackup.profile.company,
            createdAt: onboardingBackup.profile.createdAt,
            updatedAt: now,
          };
          await database.ojtProfiles.put(restoredProfile);
          onboarding.profile = restoredProfile;
        } else if (existingProfile) {
          await database.ojtProfiles.delete(existingProfile.id);
        }

        if (onboardingBackup.schedule) {
          const restoredSchedule: WorkingScheduleRecord = {
            id: existingSchedule ? existingSchedule.id : generateWorkspaceId(),
            workspaceId: targetWorkspaceId,
            schedule: onboardingBackup.schedule.schedule,
            createdAt: onboardingBackup.schedule.createdAt,
            updatedAt: now,
          };
          await database.workingSchedules.put(restoredSchedule);
          onboarding.schedule = restoredSchedule;
        } else if (existingSchedule) {
          await database.workingSchedules.delete(existingSchedule.id);
        }

        const resolvedDraft: OnboardingFormData =
          onboardingBackup.draft ??
          (onboardingBackup.profile && onboardingBackup.schedule
            ? {
                requirements: onboardingBackup.profile.requirements,
                schedule: onboardingBackup.schedule.schedule,
                academic: onboardingBackup.profile.academic,
                company: onboardingBackup.profile.company,
              }
            : createDefaultOnboardingFormData());

        const restoredState: OnboardingStateRecord = {
          id: existingState ? existingState.id : generateWorkspaceId(),
          workspaceId: targetWorkspaceId,
          status: onboardingBackup.status,
          currentStep: onboardingBackup.currentStep,
          draft: resolvedDraft,
          completedAt: onboardingBackup.completedAt,
          createdAt: existingState ? existingState.createdAt : validated.workspace.createdAt,
          updatedAt: now,
        };
        await database.onboardingStates.put(restoredState);
        onboarding.state = restoredState;
      } else {
        // Phase 2 backup without onboarding data: clear onboarding only for the exact restored workspace ID
        await database.ojtProfiles.where('workspaceId').equals(targetWorkspaceId).delete();
        await database.workingSchedules.where('workspaceId').equals(targetWorkspaceId).delete();
        await database.onboardingStates.where('workspaceId').equals(targetWorkspaceId).delete();
      }

      // Restore attendance records & audit history if present (avoid duplicates by id and [workspaceId+date])
      const attendanceBackup = validated.extensions?.attendance;
      if (attendanceBackup) {
        const seenDates = new Set<string>();
        const dedupedRecords: AttendanceRecord[] = [];
        for (const rec of attendanceBackup.records) {
          if (seenDates.has(rec.date)) continue;
          seenDates.add(rec.date);
          dedupedRecords.push({
            ...rec,
            workspaceId: targetWorkspaceId,
          });
        }

        await database.attendanceRecords.where('workspaceId').equals(targetWorkspaceId).delete();
        await database.attendanceAuditLogs.where('workspaceId').equals(targetWorkspaceId).delete();

        const validRecordIds = new Set<string>();
        for (const rec of dedupedRecords) {
          await database.attendanceRecords.put(rec);
          validRecordIds.add(rec.id);
        }

        const seenAuditIds = new Set<string>();
        for (const log of attendanceBackup.auditHistory) {
          if (seenAuditIds.has(log.id)) continue;
          if (!validRecordIds.has(log.attendanceId)) continue;
          seenAuditIds.add(log.id);
          await database.attendanceAuditLogs.put({
            ...log,
            workspaceId: targetWorkspaceId,
          });
        }
      }

      // Restore DTTR templates and generated documents if present (compatible with older backups)
      const dttrBackup = validated.extensions?.dttr;
      if (dttrBackup) {
        await database.dttrTemplates.where('workspaceId').equals(targetWorkspaceId).delete();
        await database.dttrDocuments.where('workspaceId').equals(targetWorkspaceId).delete();

        const seenTemplateIds = new Set<string>();
        let assignedDefault = false;
        for (const tpl of dttrBackup.templates) {
          if (seenTemplateIds.has(tpl.id)) continue;
          seenTemplateIds.add(tpl.id);
          const isDefault = Boolean(tpl.isDefault) && !assignedDefault;
          if (isDefault) assignedDefault = true;

          const restoredTpl: DttrTemplateRecord = {
            id: tpl.id,
            workspaceId: targetWorkspaceId,
            name: tpl.name,
            fileName: tpl.fileName,
            fileSize: tpl.fileSize,
            pageCount: tpl.pageCount,
            pdfData: base64ToArrayBuffer(tpl.pdfBase64),
            hasFormFields: tpl.hasFormFields,
            formFieldNames: tpl.formFieldNames,
            mappings: tpl.mappings,
            isDefault,
            ...(tpl.recognitionStatus ? { recognitionStatus: tpl.recognitionStatus } : {}),
            ...(tpl.recognitionWarnings ? { recognitionWarnings: tpl.recognitionWarnings } : {}),
            ...(tpl.recognizedFields ? { recognizedFields: tpl.recognizedFields } : {}),
            ...(tpl.lastRecognizedAt ? { lastRecognizedAt: tpl.lastRecognizedAt } : {}),
            createdAt: tpl.createdAt,
            updatedAt: tpl.updatedAt,
          };
          await database.dttrTemplates.put(restoredTpl);
        }

        const seenDocIds = new Set<string>();
        for (const doc of dttrBackup.documents) {
          if (seenDocIds.has(doc.id)) continue;
          seenDocIds.add(doc.id);
          const restoredDoc: DttrDocumentRecord = {
            id: doc.id,
            workspaceId: targetWorkspaceId,
            templateId: doc.templateId,
            templateName: doc.templateName,
            name: doc.name,
            dateFrom: doc.dateFrom,
            dateTo: doc.dateTo,
            fileSize: doc.fileSize,
            pageCount: doc.pageCount,
            pdfData: base64ToArrayBuffer(doc.pdfBase64),
            totalRenderedHours: doc.totalRenderedHours,
            cumulativeOjtHours: doc.cumulativeOjtHours,
            recordsIncluded: doc.recordsIncluded,
            createdAt: doc.createdAt,
          };
          await database.dttrDocuments.put(restoredDoc);
        }
      }

      // Restore confirmed/custom calendar holidays if present (backward compatible with older backups)
      const calendarBackup = validated.extensions?.calendar;
      if (calendarBackup) {
        await database.calendarHolidays.where('workspaceId').equals(targetWorkspaceId).delete();
        const seenHolidayKeys = new Set<string>();
        for (const h of calendarBackup.holidays) {
          const dedupeKey = `${h.date}:${h.category}`;
          if (seenHolidayKeys.has(dedupeKey)) continue;
          seenHolidayKeys.add(dedupeKey);
          const restoredHoliday: CalendarHolidayRecord = {
            id: h.id,
            workspaceId: targetWorkspaceId,
            date: h.date,
            name: h.name,
            category: h.category,
            source: h.source,
            isConfirmed: h.isConfirmed,
            ...(h.notes ? { notes: h.notes } : {}),
            createdAt: h.createdAt,
            updatedAt: h.updatedAt,
          };
          await database.calendarHolidays.put(restoredHoliday);
        }
      }

      // Restore daily journal entries if present (backward compatible with older backups)
      const journalBackup = validated.extensions?.journal;
      if (journalBackup) {
        await database.journalEntries.where('workspaceId').equals(targetWorkspaceId).delete();
        const seenDates = new Set<string>();
        const seenIds = new Set<string>();
        for (const entry of journalBackup.entries) {
          if (seenDates.has(entry.date) || seenIds.has(entry.id)) continue;
          seenDates.add(entry.date);
          seenIds.add(entry.id);
          const restoredEntry: JournalEntryRecord = {
            id: entry.id,
            workspaceId: targetWorkspaceId,
            date: entry.date,
            tasksPerformed: entry.tasksPerformed,
            learnings: entry.learnings,
            challenges: entry.challenges,
            dailyReflection: entry.dailyReflection,
            additionalNotes: entry.additionalNotes,
            status: entry.status,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
            completedAt: entry.completedAt,
            editedAt: entry.editedAt,
          };
          await database.journalEntries.put(restoredEntry);
        }
      }

      // Restore reminders & notification history if present (backward compatible with older backups)
      const remindersBackup = validated.extensions?.reminders;
      if (remindersBackup) {
        await database.reminderSettings.where('workspaceId').equals(targetWorkspaceId).delete();
        await database.notifications.where('workspaceId').equals(targetWorkspaceId).delete();

        if (remindersBackup.settings) {
          const s = remindersBackup.settings;
          const restoredSettings: ReminderSettingsRecord = {
            id: generateWorkspaceId(),
            workspaceId: targetWorkspaceId,
            enabled: s.enabled,
            timeInEnabled: s.timeInEnabled,
            timeInMinutesBefore: s.timeInMinutesBefore,
            timeOutEnabled: s.timeOutEnabled,
            timeOutMinutesOffset: s.timeOutMinutesOffset,
            dailyJournalEnabled: s.dailyJournalEnabled,
            dailyJournalTime: s.dailyJournalTime,
            ojtProgressEnabled: s.ojtProgressEnabled,
            ojtProgressDayOfWeek: s.ojtProgressDayOfWeek,
            ojtProgressTime: s.ojtProgressTime,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          };
          await database.reminderSettings.put(restoredSettings);
        }

        const seenKeys = new Set<string>();
        const seenNotifIds = new Set<string>();
        for (const n of remindersBackup.notifications) {
          if (seenKeys.has(n.dedupeKey) || seenNotifIds.has(n.id)) continue;
          seenKeys.add(n.dedupeKey);
          seenNotifIds.add(n.id);
          const restoredNotif: NotificationRecord = {
            id: n.id,
            workspaceId: targetWorkspaceId,
            type: n.type,
            dedupeKey: n.dedupeKey,
            title: n.title,
            description: n.description,
            route: n.route,
            scheduledFor: n.scheduledFor,
            isRead: n.isRead,
            readAt: n.readAt,
            createdAt: n.createdAt,
          };
          await database.notifications.put(restoredNotif);
        }
      }

      return {
        workspace: restoredWorkspace,
        preferences: restoredPreferences,
        onboarding,
        replacedExisting,
      };
    },
  );
}
