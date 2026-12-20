import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import {
  calculateAttendanceSummary,
  formatTimeParts12Hour,
  getActiveSessionOnRecord,
  getNormalizedSessions,
} from '../services/attendanceCalculations';
import {
  AttendanceConflictError,
  getActiveAttendanceSession,
  getAttendanceAuditLogs,
  getAttendanceByDate,
  getAttendanceRecords,
  sessionEndBreak,
  sessionStartBreak,
  sessionTimeIn,
  sessionTimeOut,
  updateSessionTask,
} from '../services/attendanceService';
import {
  exportWorkspaceBackup,
  parseBackupJson,
  restoreWorkspaceBackup,
} from '../services/backupService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace, initializeDatabase } from '../services/workspaceService';

let testDb: TempusDatabase;
let dbName: string;

beforeEach(async () => {
  dbName = `TempusSessionsTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  testDb = new TempusDatabase(dbName);
  await initializeDatabase(testDb);
});

afterEach(async () => {
  if (testDb.isOpen()) {
    testDb.close();
  }
  await Dexie.delete(dbName);
});

describe('Morning & Afternoon sessions + Task Accomplished', () => {
  it('supports independent Morning and Afternoon sessions on a single date record', async () => {
    const { workspace } = await createWorkspace({ name: 'Dual Session WS' }, testDb);
    const schedule = createDefaultOnboardingFormData('2026-12-21').schedule;

    // Morning session
    const amIn = await sessionTimeIn(
      workspace.id,
      'morning',
      {
        date: '2026-12-21',
        timestamp: new Date(2026, 11, 21, 8, 0, 0).toISOString(),
      },
      testDb,
    );
    expect(getActiveSessionOnRecord(amIn)?.period).toBe('morning');

    // Cannot start Afternoon while Morning is still active
    await expect(
      sessionTimeIn(
        workspace.id,
        'afternoon',
        {
          date: '2026-12-21',
          timestamp: new Date(2026, 11, 21, 13, 0, 0).toISOString(),
        },
        testDb,
      ),
    ).rejects.toThrow(AttendanceConflictError);

    // Morning break (15m)
    await sessionStartBreak(
      workspace.id,
      amIn.id,
      'morning',
      new Date(2026, 11, 21, 10, 0, 0).toISOString(),
      testDb,
    );
    await expect(
      sessionTimeOut(
        workspace.id,
        amIn.id,
        'morning',
        { timestamp: new Date(2026, 11, 21, 12, 0, 0).toISOString() },
        schedule,
        testDb,
      ),
    ).rejects.toThrow(AttendanceConflictError);

    await sessionEndBreak(
      workspace.id,
      amIn.id,
      'morning',
      new Date(2026, 11, 21, 10, 15, 0).toISOString(),
      testDb,
    );

    const amOut = await sessionTimeOut(
      workspace.id,
      amIn.id,
      'morning',
      {
        timestamp: new Date(2026, 11, 21, 12, 0, 0).toISOString(),
        taskAccomplished: 'Implemented login UI mockup',
      },
      schedule,
      testDb,
    );
    expect(amOut.morning?.workingDurationSeconds).toBe(3.75 * 3600);
    expect(amOut.morning?.taskAccomplished).toBe('Implemented login UI mockup');

    // Afternoon session on the exact same date record
    const pmIn = await sessionTimeIn(
      workspace.id,
      'afternoon',
      {
        date: '2026-12-21',
        timestamp: new Date(2026, 11, 21, 13, 0, 0).toISOString(),
      },
      testDb,
    );
    expect(pmIn.id).toBe(amIn.id); // Same record per date!

    // Restore state check
    const active = await getActiveAttendanceSession(workspace.id, testDb);
    expect(active && getActiveSessionOnRecord(active)?.period).toBe('afternoon');

    const pmOut = await sessionTimeOut(
      workspace.id,
      pmIn.id,
      'afternoon',
      {
        timestamp: new Date(2026, 11, 21, 17, 0, 0).toISOString(),
        taskAccomplished: 'Reviewed pull requests and tests',
      },
      schedule,
      testDb,
    );

    expect(pmOut.afternoon?.workingDurationSeconds).toBe(4 * 3600);
    expect(pmOut.workingDurationSeconds).toBe(7.75 * 3600); // 3h45m + 4h
    expect(pmOut.status).toBe('present');

    // Only one record exists for 2026-12-21
    const all = await getAttendanceRecords(workspace.id, testDb);
    expect(all).toHaveLength(1);

    const summary = calculateAttendanceSummary(all, 100, '2026-12-21');
    expect(summary.totalCompletedHours).toBe(7.75);
    expect(summary.remainingHours).toBe(92.25);
  });

  it('persists Task Accomplished separately for Morning and Afternoon even before Time In', async () => {
    const { workspace } = await createWorkspace({ name: 'Task WS' }, testDb);

    await updateSessionTask(
      workspace.id,
      '2026-12-21',
      'morning',
      'Prepared documentation',
      testDb,
    );
    await updateSessionTask(
      workspace.id,
      '2026-12-21',
      'afternoon',
      'Deployed staging build',
      testDb,
    );

    const saved = await getAttendanceByDate(workspace.id, '2026-12-21', testDb);
    expect(saved).not.toBeNull();
    const sessions = getNormalizedSessions(saved!);
    expect(sessions.morning.taskAccomplished).toBe('Prepared documentation');
    expect(sessions.afternoon.taskAccomplished).toBe('Deployed staging build');
  });

  it('upgrades legacy v7 single-session records to v8 preserving notes as taskAccomplished', async () => {
    const legacyName = `TempusV7ToV8_${Date.now()}`;
    const v7Db = new Dexie(legacyName);
    v7Db.version(7).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
      ojtProfiles: 'id, &workspaceId, updatedAt',
      workingSchedules: 'id, &workspaceId, updatedAt',
      onboardingStates: 'id, &workspaceId, updatedAt',
      attendanceRecords: 'id, workspaceId, &[workspaceId+date], date, status, updatedAt',
      attendanceAuditLogs: 'id, workspaceId, attendanceId, changedAt',
    });
    await v7Db.open();
    await v7Db.table('attendanceRecords').add({
      id: 'legacy-att-1',
      workspaceId: 'ws-legacy',
      date: '2026-12-10',
      timeInAt: new Date(2026, 11, 10, 8, 30, 0).toISOString(),
      timeOutAt: new Date(2026, 11, 10, 12, 0, 0).toISOString(),
      breaks: [],
      totalBreakSeconds: 0,
      rawDurationSeconds: 12600,
      workingDurationSeconds: 12600,
      status: 'present',
      source: 'timer',
      notes: 'Legacy morning task',
      createdAt: '2026-12-10T00:30:00.000Z',
      updatedAt: '2026-12-10T04:00:00.000Z',
    });
    v7Db.close();

    const upgraded = new TempusDatabase(legacyName);
    await initializeDatabase(upgraded);

    const rec = await upgraded.attendanceRecords.get('legacy-att-1');
    expect(rec?.morning?.taskAccomplished).toBe('Legacy morning task');
    expect(rec?.morning?.workingDurationSeconds).toBe(12600);
    expect(rec?.afternoon?.timeInAt).toBeNull();

    upgraded.close();
    await Dexie.delete(legacyName);
  });

  it('exports and restores Morning/Afternoon sessions and Task Accomplished intact', async () => {
    const { workspace } = await createWorkspace({ name: 'Session Backup WS' }, testDb);
    const rec = await sessionTimeIn(
      workspace.id,
      'morning',
      {
        date: '2026-12-21',
        timestamp: new Date(2026, 11, 21, 8, 0, 0).toISOString(),
        taskAccomplished: 'Morning sprint planning',
      },
      testDb,
    );
    await sessionTimeOut(
      workspace.id,
      rec.id,
      'morning',
      { timestamp: new Date(2026, 11, 21, 12, 0, 0).toISOString() },
      null,
      testDb,
    );

    const exported = await exportWorkspaceBackup(workspace.id, testDb);
    const parsed = parseBackupJson(exported.json);

    const freshName = `TempusSessRestore_${Date.now()}`;
    const freshDb = new TempusDatabase(freshName);
    await initializeDatabase(freshDb);

    await restoreWorkspaceBackup(parsed, { allowReplaceExisting: false }, freshDb);
    const restored = await getAttendanceByDate(workspace.id, '2026-12-21', freshDb);
    expect(restored?.morning?.taskAccomplished).toBe('Morning sprint planning');
    expect(restored?.morning?.workingDurationSeconds).toBe(4 * 3600);

    const logs = await getAttendanceAuditLogs(workspace.id, undefined, freshDb);
    expect(logs).toHaveLength(0);

    freshDb.close();
    await Dexie.delete(freshName);
  });

  it('formats 12-hour parts with AM/PM cleanly for iOS time display', () => {
    const am = formatTimeParts12Hour(new Date(2026, 11, 21, 8, 5, 0).toISOString());
    expect(am).toEqual({ hour: '08', minute: '05', period: 'AM' });

    const pm = formatTimeParts12Hour(new Date(2026, 11, 21, 17, 30, 0).toISOString());
    expect(pm).toEqual({ hour: '05', minute: '30', period: 'PM' });

    expect(formatTimeParts12Hour(null)).toBeNull();
  });
});
