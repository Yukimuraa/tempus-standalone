import Dexie, { type EntityTable } from 'dexie';
import { generateWorkspaceId, generateWorkspaceKey } from '../services/workspaceKey';
import type {
  AttendanceAuditRecord,
  AttendanceRecord,
  AttendanceSession,
} from '../types/attendance';
import type { CalendarHolidayRecord } from '../types/calendar';
import type { DttrDocumentRecord, DttrTemplateRecord } from '../types/dttr';
import type { JournalEntryRecord } from '../types/journal';
import type {
  OjtProfileRecord,
  OnboardingStateRecord,
  WorkingScheduleRecord,
} from '../types/onboarding';
import type { NotificationRecord, ReminderSettingsRecord } from '../types/reminders';
import type { ThemePreference } from '../types/theme';
import type { AppPreferencesRecord, WorkspaceRecord } from '../types/workspace';

export const DATABASE_NAME = 'TempusStandaloneDB';
export const DATABASE_VERSION = 12;
export const CURRENT_WORKSPACE_SCHEMA_VERSION = 3;

interface LegacyV1WorkspaceRecord {
  id?: number;
  workspaceId?: string;
  name?: string;
  status?: 'active' | 'archived';
  schemaVersion?: number;
  createdAt?: string;
  updatedAt?: string;
}

function getDefaultThemePreference(): ThemePreference {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem('tempus-theme');
      if (raw === 'light' || raw === 'dark' || raw === 'system') {
        return raw;
      }
    }
  } catch {
    // Ignore storage read restrictions
  }
  return 'system';
}

export class TempusDatabase extends Dexie {
  workspaces!: EntityTable<WorkspaceRecord, 'id'>;
  appPreferences!: EntityTable<AppPreferencesRecord, 'id'>;
  ojtProfiles!: EntityTable<OjtProfileRecord, 'id'>;
  workingSchedules!: EntityTable<WorkingScheduleRecord, 'id'>;
  onboardingStates!: EntityTable<OnboardingStateRecord, 'id'>;
  attendanceRecords!: EntityTable<AttendanceRecord, 'id'>;
  attendanceAuditLogs!: EntityTable<AttendanceAuditRecord, 'id'>;
  dttrTemplates!: EntityTable<DttrTemplateRecord, 'id'>;
  dttrDocuments!: EntityTable<DttrDocumentRecord, 'id'>;
  calendarHolidays!: EntityTable<CalendarHolidayRecord, 'id'>;
  journalEntries!: EntityTable<JournalEntryRecord, 'id'>;
  reminderSettings!: EntityTable<ReminderSettingsRecord, 'id'>;
  notifications!: EntityTable<NotificationRecord, 'id'>;

  constructor(databaseName: string = DATABASE_NAME) {
    super(databaseName);

    // Phase 1 schema (kept intact for safe in-place upgrades)
    this.version(1).stores({
      workspaces: '++id, &workspaceId, status, updatedAt',
    });

    // Migrate legacy v1 records into temporary table + initialize appPreferences
    this.version(2)
      .stores({
        workspaces: '++id, &workspaceId, status, updatedAt',
        workspaces_tmp: 'id',
        appPreferences: 'id, &workspaceId, updatedAt',
      })
      .upgrade(async (tx) => {
        const legacyTable = tx.table('workspaces');
        const tmpTable = tx.table('workspaces_tmp');
        const prefsTable = tx.table('appPreferences');

        const legacyRecords = (await legacyTable.toArray()) as LegacyV1WorkspaceRecord[];
        const now = new Date().toISOString();
        const defaultTheme = getDefaultThemePreference();
        const usedKeys = new Set<string>();
        let assignedActive = false;

        // Sort newest updatedAt first so only the latest legacy active workspace stays active
        legacyRecords.sort((a, b) => {
          const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
          const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
          return timeB - timeA;
        });

        for (const legacy of legacyRecords) {
          const id =
            typeof legacy.workspaceId === 'string' && legacy.workspaceId.trim().length > 0
              ? legacy.workspaceId.trim()
              : generateWorkspaceId();

          let workspaceKey = generateWorkspaceKey();
          while (usedKeys.has(workspaceKey)) {
            workspaceKey = generateWorkspaceKey();
          }
          usedKeys.add(workspaceKey);

          const name =
            typeof legacy.name === 'string' && legacy.name.trim().length > 0
              ? legacy.name.trim()
              : 'My Tempus Workspace';

          const createdAt =
            typeof legacy.createdAt === 'string' && !Number.isNaN(Date.parse(legacy.createdAt))
              ? legacy.createdAt
              : now;
          const updatedAt =
            typeof legacy.updatedAt === 'string' && !Number.isNaN(Date.parse(legacy.updatedAt))
              ? legacy.updatedAt
              : createdAt;

          const wantsActive = legacy.status === 'active' && !assignedActive;
          if (wantsActive) {
            assignedActive = true;
          }

          const migrated: WorkspaceRecord = {
            id,
            workspaceKey,
            name,
            createdAt,
            updatedAt,
            schemaVersion: 2,
            isActive: wantsActive,
          };

          await tmpTable.put(migrated);

          const existingPref = await prefsTable.where('workspaceId').equals(id).first();
          if (!existingPref) {
            const pref: AppPreferencesRecord = {
              id: generateWorkspaceId(),
              workspaceId: id,
              themePreference: defaultTheme,
              createdAt,
              updatedAt,
            };
            await prefsTable.put(pref);
          }
        }
      });

    // Drop legacy ++id workspaces store so it can be recreated with UUID string primary key
    this.version(3).stores({
      workspaces: null,
      workspaces_tmp: 'id',
      appPreferences: 'id, &workspaceId, updatedAt',
    });

    // Recreate workspaces with Phase 2 schema and copy migrated records back
    // Note: boolean isActive is intentionally NOT indexed (invalid IndexedDB index key)
    this.version(4)
      .stores({
        workspaces: 'id, &workspaceKey, updatedAt, createdAt',
        workspaces_tmp: 'id',
        appPreferences: 'id, &workspaceId, updatedAt',
      })
      .upgrade(async (tx) => {
        const tmpTable = tx.table('workspaces_tmp');
        const newTable = tx.table('workspaces');
        const records = (await tmpTable.toArray()) as WorkspaceRecord[];
        for (const record of records) {
          await newTable.put(record);
        }
      });

    // Clean up temporary migration table (Phase 2 baseline)
    this.version(5).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      workspaces_tmp: null,
      appPreferences: 'id, &workspaceId, updatedAt',
    });

    // Phase 3: Add OJT onboarding stores while preserving all Phase 1 & Phase 2 data
    this.version(6).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
    });

    // Phase 4: Add attendance & audit log stores while preserving all existing data
    this.version(7).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
    });

    // Phase 4 Enhancement: Backfill Morning/Afternoon session objects onto existing attendance records
    this.version(8)
      .stores({
        workspaces: 'id, &workspaceKey, updatedAt, createdAt',
        appPreferences: 'id, &workspaceId, updatedAt',
        ojtProfiles: 'id, &workspaceId, updatedAt',
        workingSchedules: 'id, &workspaceId, updatedAt',
        onboardingStates: 'id, &workspaceId, updatedAt',
        attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
        attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
      })
      .upgrade(async (tx) => {
        const table = tx.table('attendanceRecords');
        const records = (await table.toArray()) as AttendanceRecord[];

        for (const rec of records) {
          if (rec.morning && rec.afternoon) continue;

          const emptyMorning: AttendanceSession = {
            period: 'morning',
            timeInAt: null,
            timeOutAt: null,
            breaks: [],
            totalBreakSeconds: 0,
            rawDurationSeconds: 0,
            workingDurationSeconds: 0,
            taskAccomplished: '',
          };
          const emptyAfternoon: AttendanceSession = {
            period: 'afternoon',
            timeInAt: null,
            timeOutAt: null,
            breaks: [],
            totalBreakSeconds: 0,
            rawDurationSeconds: 0,
            workingDurationSeconds: 0,
            taskAccomplished: '',
          };

          const legacyHour = rec.timeInAt ? new Date(rec.timeInAt).getHours() : 8;
          const legacyIsAfternoon = Boolean(rec.timeInAt && legacyHour >= 12);

          const populated: AttendanceSession = {
            period: legacyIsAfternoon ? 'afternoon' : 'morning',
            timeInAt: rec.timeInAt,
            timeOutAt: rec.timeOutAt,
            breaks: Array.isArray(rec.breaks) ? rec.breaks : [],
            totalBreakSeconds: rec.totalBreakSeconds ?? 0,
            rawDurationSeconds: rec.rawDurationSeconds ?? 0,
            workingDurationSeconds: rec.workingDurationSeconds ?? 0,
            taskAccomplished: rec.notes ?? '',
          };

          await table.put({
            ...rec,
            morning: rec.morning ?? (legacyIsAfternoon ? emptyMorning : populated),
            afternoon: rec.afternoon ?? (legacyIsAfternoon ? populated : emptyAfternoon),
          });
        }
      });

    // Phase 5: Add DTTR PDF template library and generated document stores
    this.version(9).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
      dttrTemplates: 'id, workspaceId, updatedAt, createdAt',
      dttrDocuments: 'id, workspaceId, templateId, createdAt',
    });

    // Phase 6A: Add confirmed/custom calendar holidays & days off store
    this.version(10).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
      dttrTemplates: 'id, workspaceId, updatedAt, createdAt',
      dttrDocuments: 'id, workspaceId, templateId, createdAt',
      calendarHolidays: 'id, workspaceId, date, category, updatedAt',
    });

    // Phase 6B: Add daily journal entries store with unique [workspaceId+date] compound index
    this.version(11).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
      dttrTemplates: 'id, workspaceId, updatedAt, createdAt',
      dttrDocuments: 'id, workspaceId, templateId, createdAt',
      calendarHolidays: 'id, workspaceId, date, category, updatedAt',
      journalEntries: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
    });

    // Phase 8: Add workspace-scoped reminder settings and notification history
    this.version(DATABASE_VERSION).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
      dttrTemplates: 'id, workspaceId, updatedAt, createdAt',
      dttrDocuments: 'id, workspaceId, templateId, createdAt',
      calendarHolidays: 'id, workspaceId, date, category, updatedAt',
      journalEntries: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      reminderSettings: 'id, &workspaceId, updatedAt',
      notifications: 'id, workspaceId, &[workspaceId+dedupeKey], scheduledFor, createdAt',
    });
  }
}

export const db = new TempusDatabase();
