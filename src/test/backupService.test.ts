import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TempusDatabase } from '../db/database';
import {
  BACKUP_APP_ID,
  BackupValidationError,
  createBackupFilename,
  CURRENT_BACKUP_FORMAT_VERSION,
  ExistingWorkspaceConflictError,
  exportWorkspaceBackup,
  parseBackupJson,
  restoreWorkspaceBackup,
} from '../services/backupService';
import {
  createManualAttendanceRecord,
  getAttendanceAuditLogs,
  getAttendanceRecords,
} from '../services/attendanceService';
import {
  completeOnboarding,
  createDefaultOnboardingFormData,
  getWorkspaceOnboardingBundle,
} from '../services/onboardingService';
import {
  createWorkspace,
  getActiveWorkspace,
  getAllWorkspaces,
  getWorkspacePreferences,
  initializeDatabase,
} from '../services/workspaceService';
import type { TempusBackupPayload } from '../types/workspace';

let testDb: TempusDatabase;
let dbName: string;

beforeEach(async () => {
  dbName = `TempusBackupTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  testDb = new TempusDatabase(dbName);
  await initializeDatabase(testDb);
});

afterEach(async () => {
  if (testDb.isOpen()) {
    testDb.close();
  }
  await Dexie.delete(dbName);
});

function buildValidPayload(overrides?: Partial<TempusBackupPayload>): TempusBackupPayload {
  return {
    app: BACKUP_APP_ID,
    backupFormatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    exportedAt: '2026-12-20T08:00:00.000Z',
    workspace: {
      id: '11111111-2222-4333-8444-555555555555',
      workspaceKey: 'TMP-AB23-CD45',
      name: 'Backed Up Workspace',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-19T08:00:00.000Z',
      schemaVersion: 2,
    },
    preferences: {
      themePreference: 'dark',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-19T08:00:00.000Z',
    },
    extensions: {},
    ...overrides,
  };
}

describe('backupService', () => {
  it('formats backup filenames as tempus-backup-YYYY-MM-DD.json', () => {
    const filename = createBackupFilename(new Date(2026, 11, 5));
    expect(filename).toBe('tempus-backup-2026-12-05.json');
  });

  it('exports a validated JSON backup with workspace and preferences', async () => {
    const { workspace } = await createWorkspace(
      { name: 'Export Me', themePreference: 'dark' },
      testDb,
    );

    const exported = await exportWorkspaceBackup(workspace.id, testDb);
    expect(exported.filename).toMatch(/^tempus-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const parsed = parseBackupJson(exported.json);
    expect(parsed.app).toBe(BACKUP_APP_ID);
    expect(parsed.backupFormatVersion).toBe(CURRENT_BACKUP_FORMAT_VERSION);
    expect(parsed.workspace.id).toBe(workspace.id);
    expect(parsed.workspace.workspaceKey).toBe(workspace.workspaceKey);
    expect(parsed.workspace.name).toBe('Export Me');
    expect(parsed.preferences.themePreference).toBe('dark');
  });

  it('rejects malformed or invalid backup files', () => {
    expect(() => parseBackupJson('{not valid json')).toThrow(BackupValidationError);
    expect(() => parseBackupJson(JSON.stringify({ app: 'other-app' }))).toThrow(
      BackupValidationError,
    );
    expect(() =>
      parseBackupJson(
        JSON.stringify({
          ...buildValidPayload(),
          backupFormatVersion: 99,
        }),
      ),
    ).toThrow(BackupValidationError);

    expect(() =>
      parseBackupJson(
        JSON.stringify({
          ...buildValidPayload(),
          workspace: { ...buildValidPayload().workspace, workspaceKey: 'BAD-KEY' },
        }),
      ),
    ).toThrow(BackupValidationError);

    expect(() =>
      parseBackupJson(
        JSON.stringify({
          ...buildValidPayload(),
          preferences: { ...buildValidPayload().preferences, themePreference: 'neon' },
        }),
      ),
    ).toThrow(BackupValidationError);
  });

  it('restores a valid backup cleanly on an empty database', async () => {
    const payload = buildValidPayload();
    const result = await restoreWorkspaceBackup(
      payload,
      { allowReplaceExisting: false },
      testDb,
    );

    expect(result.replacedExisting).toBe(false);
    expect(result.workspace.id).toBe(payload.workspace.id);
    expect(result.workspace.name).toBe('Backed Up Workspace');
    expect(result.workspace.isActive).toBe(true);
    expect(result.preferences.themePreference).toBe('dark');

    const active = await getActiveWorkspace(testDb);
    expect(active?.id).toBe(payload.workspace.id);
    const prefs = await getWorkspacePreferences(payload.workspace.id, testDb);
    expect(prefs?.themePreference).toBe('dark');
  });

  it('protects an existing active workspace unless replacement is explicitly confirmed', async () => {
    const { workspace: existing } = await createWorkspace({ name: 'Current Workspace' }, testDb);
    const incoming = buildValidPayload();

    await expect(
      restoreWorkspaceBackup(incoming, { allowReplaceExisting: false }, testDb),
    ).rejects.toThrow(ExistingWorkspaceConflictError);

    // Existing workspace remains active and untouched
    const stillActive = await getActiveWorkspace(testDb);
    expect(stillActive?.id).toBe(existing.id);

    // Confirm replacement: previous workspace is archived, restored becomes sole active
    const restored = await restoreWorkspaceBackup(
      incoming,
      { allowReplaceExisting: true },
      testDb,
    );
    expect(restored.replacedExisting).toBe(true);
    expect(restored.workspace.id).toBe(incoming.workspace.id);

    const all = await getAllWorkspaces(testDb);
    expect(all).toHaveLength(2);
    const activeOnes = all.filter((w) => w.isActive);
    expect(activeOnes).toHaveLength(1);
    expect(activeOnes[0].id).toBe(incoming.workspace.id);
    const archivedOld = all.find((w) => w.id === existing.id);
    expect(archivedOld?.isActive).toBe(false);
  });

  it('rolls back restore transaction cleanly if a write fails mid-restore', async () => {
    const { workspace: existing } = await createWorkspace({ name: 'Safe Existing' }, testDb);
    const incoming = buildValidPayload();

    const putSpy = vi
      .spyOn(testDb.appPreferences, 'put')
      .mockRejectedValueOnce(new Error('Simulated restore write failure'));

    await expect(
      restoreWorkspaceBackup(incoming, { allowReplaceExisting: true }, testDb),
    ).rejects.toThrow('Simulated restore write failure');

    putSpy.mockRestore();

    const active = await getActiveWorkspace(testDb);
    expect(active?.id).toBe(existing.id);
    expect(active?.isActive).toBe(true);
    const all = await getAllWorkspaces(testDb);
    expect(all).toHaveLength(1);
  });

  it('restores an older Phase 2 backup without onboarding data cleanly', async () => {
    const phase2Payload = buildValidPayload({ extensions: {} });
    const restored = await restoreWorkspaceBackup(
      phase2Payload,
      { allowReplaceExisting: false },
      testDb,
    );

    expect(restored.workspace.id).toBe(phase2Payload.workspace.id);
    expect(restored.onboarding.state).toBeNull();
    expect(restored.onboarding.profile).toBeNull();
    expect(restored.onboarding.schedule).toBeNull();
  });

  it('exports and restores a workspace containing completed onboarding data', async () => {
    const { workspace } = await createWorkspace(
      { name: 'Onboarded Workspace', themePreference: 'dark' },
      testDb,
    );
    const onboarding = createDefaultOnboardingFormData('2026-12-20');
    onboarding.requirements.requiredHours = 480;
    onboarding.requirements.expectedCompletionDate = '2027-04-01';
    onboarding.academic.schoolName = 'Tech University';
    onboarding.academic.collegeOrDepartment = 'CCS';
    onboarding.academic.courseProgram = 'BSIT';
    onboarding.company.companyName = 'Orbital Labs';
    onboarding.company.department = 'R&D';
    onboarding.company.companyAddress = '42 Orbit Rd';
    onboarding.company.internshipRole = 'QA Intern';
    onboarding.company.supervisorName = 'Alex Santos';
    onboarding.company.supervisorPosition = 'QA Manager';

    await completeOnboarding(workspace.id, onboarding, testDb);

    const exported = await exportWorkspaceBackup(workspace.id, testDb);
    expect(exported.payload.extensions?.onboarding?.status).toBe('completed');

    // Restore into a fresh database
    const freshName = `TempusRestoreFresh_${Date.now()}`;
    const freshDb = new TempusDatabase(freshName);
    await initializeDatabase(freshDb);

    const parsed = parseBackupJson(exported.json);
    const restored = await restoreWorkspaceBackup(parsed, { allowReplaceExisting: false }, freshDb);
    expect(restored.onboarding.state?.status).toBe('completed');

    const bundle = await getWorkspaceOnboardingBundle(workspace.id, freshDb);
    expect(bundle.state?.status).toBe('completed');
    expect(bundle.profile?.requirements.requiredHours).toBe(480);
    expect(bundle.profile?.company.companyName).toBe('Orbital Labs');
    expect(bundle.schedule?.schedule.scheduleType).toBe('fixed');

    freshDb.close();
    await Dexie.delete(freshName);
  });

  it('rejects corrupted extensions.onboarding payloads', () => {
    const invalid = {
      ...buildValidPayload(),
      extensions: {
        onboarding: {
          status: 'unknown-status',
          currentStep: 99,
          completedAt: null,
          profile: null,
          schedule: null,
        },
      },
    };

    expect(() => parseBackupJson(JSON.stringify(invalid))).toThrow(BackupValidationError);
  });

  it('exports and restores attendance records and audit history without duplicates', async () => {
    const { workspace } = await createWorkspace({ name: 'Attendance Backup WS' }, testDb);
    await createManualAttendanceRecord(
      workspace.id,
      {
        date: '2026-12-21',
        timeInAt: '2026-12-21T00:00:00.000Z',
        timeOutAt: '2026-12-21T08:00:00.000Z',
        breaks: [
          {
            id: 'brk-1',
            startAt: '2026-12-21T04:00:00.000Z',
            endAt: '2026-12-21T04:30:00.000Z',
          },
        ],
        notes: 'Logged for backup test',
        reason: 'Manual entry test',
      },
      null,
      testDb,
    );

    const exported = await exportWorkspaceBackup(workspace.id, testDb);
    expect(exported.payload.extensions?.attendance?.records).toHaveLength(1);
    expect(exported.payload.extensions?.attendance?.auditHistory).toHaveLength(1);

    const freshName = `TempusAttRestore_${Date.now()}`;
    const freshDb = new TempusDatabase(freshName);
    await initializeDatabase(freshDb);

    const parsed = parseBackupJson(exported.json);
    await restoreWorkspaceBackup(parsed, { allowReplaceExisting: false }, freshDb);

    const restoredRecords = await getAttendanceRecords(workspace.id, freshDb);
    const restoredLogs = await getAttendanceAuditLogs(workspace.id, undefined, freshDb);
    expect(restoredRecords).toHaveLength(1);
    expect(restoredRecords[0].totalBreakSeconds).toBe(1800);
    expect(restoredLogs).toHaveLength(1);
    expect(restoredLogs[0].reason).toBe('Manual entry test');

    freshDb.close();
    await Dexie.delete(freshName);
  });
});
