import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import {
  AttendanceConflictError,
  AttendanceValidationError,
  correctAttendanceRecord,
  createManualAttendanceRecord,
  endBreak,
  getActiveAttendanceSession,
  getAttendanceAuditLogs,
  getAttendanceRecords,
  startBreak,
  timeIn,
  timeOut,
} from '../services/attendanceService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace, initializeDatabase } from '../services/workspaceService';

let testDb: TempusDatabase;
let dbName: string;

beforeEach(async () => {
  dbName = `TempusAttendanceTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  testDb = new TempusDatabase(dbName);
  await initializeDatabase(testDb);
});

afterEach(async () => {
  if (testDb.isOpen()) {
    testDb.close();
  }
  await Dexie.delete(dbName);
});

describe('attendanceService & audit history', () => {
  it('supports Time In, session restoration, multiple breaks, and Time Out', async () => {
    const { workspace } = await createWorkspace({ name: 'Shift Test' }, testDb);
    const schedule = createDefaultOnboardingFormData('2026-12-21').schedule;

    const started = await timeIn(
      workspace.id,
      {
        date: '2026-12-21',
        timestamp: new Date(2026, 11, 21, 8, 0, 0).toISOString(),
      },
      testDb,
    );
    expect(started.status).toBe('incomplete');
    expect(started.source).toBe('timer');

    // Simulate reload: restore active session
    const restored = await getActiveAttendanceSession(workspace.id, testDb);
    expect(restored?.id).toBe(started.id);

    // Break 1
    await startBreak(
      workspace.id,
      started.id,
      new Date(2026, 11, 21, 12, 0, 0).toISOString(),
      testDb,
    );
    // Cannot Time Out while break is active
    await expect(
      timeOut(
        workspace.id,
        started.id,
        { timestamp: new Date(2026, 11, 21, 17, 0, 0).toISOString() },
        schedule,
        testDb,
      ),
    ).rejects.toThrow(AttendanceConflictError);

    await endBreak(
      workspace.id,
      started.id,
      new Date(2026, 11, 21, 13, 0, 0).toISOString(),
      testDb,
    );

    // Break 2
    await startBreak(
      workspace.id,
      started.id,
      new Date(2026, 11, 21, 15, 0, 0).toISOString(),
      testDb,
    );
    await endBreak(
      workspace.id,
      started.id,
      new Date(2026, 11, 21, 15, 15, 0).toISOString(),
      testDb,
    );

    const finished = await timeOut(
      workspace.id,
      started.id,
      { timestamp: new Date(2026, 11, 21, 17, 0, 0).toISOString() },
      schedule,
      testDb,
    );
    expect(finished.status).toBe('present');
    expect(finished.totalBreakSeconds).toBe(4500);
    expect(finished.rawDurationSeconds).toBe(32400);
    expect(finished.workingDurationSeconds).toBe(27900);

    // No longer active
    expect(await getActiveAttendanceSession(workspace.id, testDb)).toBeNull();
  });

  it('prevents duplicate Time In and duplicate date records', async () => {
    const { workspace } = await createWorkspace({ name: 'Dup Test' }, testDb);
    const first = await timeIn(
      workspace.id,
      { date: '2026-12-21', timestamp: '2026-12-21T00:00:00.000Z' },
      testDb,
    );

    await expect(
      timeIn(
        workspace.id,
        { date: '2026-12-22', timestamp: '2026-12-22T00:00:00.000Z' },
        testDb,
      ),
    ).rejects.toThrow(AttendanceConflictError);

    await timeOut(
      workspace.id,
      first.id,
      { timestamp: '2026-12-21T08:00:00.000Z' },
      null,
      testDb,
    );

    await expect(
      timeIn(
        workspace.id,
        { date: '2026-12-21', period: 'morning', timestamp: '2026-12-21T09:00:00.000Z' },
        testDb,
      ),
    ).rejects.toThrow(AttendanceConflictError);
  });

  it('rejects ending a break that was never started and overlapping breaks', async () => {
    const { workspace } = await createWorkspace({ name: 'Break Guard' }, testDb);
    const rec = await timeIn(
      workspace.id,
      { date: '2026-12-21', timestamp: '2026-12-21T00:00:00.000Z' },
      testDb,
    );

    await expect(
      endBreak(workspace.id, rec.id, '2026-12-21T01:00:00.000Z', testDb),
    ).rejects.toThrow(AttendanceConflictError);

    await startBreak(workspace.id, rec.id, '2026-12-21T02:00:00.000Z', testDb);
    await expect(
      startBreak(workspace.id, rec.id, '2026-12-21T02:15:00.000Z', testDb),
    ).rejects.toThrow(AttendanceConflictError);

    await endBreak(workspace.id, rec.id, '2026-12-21T03:00:00.000Z', testDb);

    await expect(
      startBreak(workspace.id, rec.id, '2026-12-21T02:30:00.000Z', testDb),
    ).rejects.toThrow(AttendanceValidationError);
  });

  it('creates manual records and records full correction audit history', async () => {
    const { workspace } = await createWorkspace({ name: 'Manual Test' }, testDb);

    await expect(
      createManualAttendanceRecord(
        workspace.id,
        {
          date: '2026-12-21',
          timeInAt: '2026-12-21T00:00:00.000Z',
          timeOutAt: '2026-12-21T08:00:00.000Z',
          breaks: [],
          reason: '',
        },
        null,
        testDb,
      ),
    ).rejects.toThrow(AttendanceValidationError);

    const created = await createManualAttendanceRecord(
      workspace.id,
      {
        date: '2026-12-21',
        timeInAt: '2026-12-21T00:00:00.000Z',
        timeOutAt: '2026-12-21T08:00:00.000Z',
        breaks: [],
        notes: 'Paper sheet log',
        reason: 'Recorded offline',
      },
      null,
      testDb,
    );
    expect(created.record.source).toBe('manual');
    expect(created.audit.action).toBe('created_manual');

    const corrected = await correctAttendanceRecord(
      workspace.id,
      created.record.id,
      {
        date: '2026-12-21',
        timeInAt: '2026-12-21T00:00:00.000Z',
        timeOutAt: '2026-12-21T09:00:00.000Z',
        breaks: [
          {
            id: 'b1',
            startAt: '2026-12-21T04:00:00.000Z',
            endAt: '2026-12-21T05:00:00.000Z',
          },
        ],
        status: 'present',
        notes: 'Added lunch break',
        reason: 'Forgot to include lunch break',
      },
      null,
      testDb,
    );

    expect(corrected.audit.action).toBe('corrected');
    expect(corrected.audit.previousValues?.timeOutAt).toBe('2026-12-21T08:00:00.000Z');
    expect(corrected.audit.newValues.timeOutAt).toBe('2026-12-21T09:00:00.000Z');
    expect(corrected.record.totalBreakSeconds).toBe(3600);

    const logs = await getAttendanceAuditLogs(workspace.id, created.record.id, testDb);
    expect(logs).toHaveLength(2);
  });

  it('isolates attendance records by workspaceId', async () => {
    const { workspace: ws1 } = await createWorkspace({ name: 'WS One' }, testDb);
    await testDb.workspaces.put({ ...ws1, isActive: false });
    const { workspace: ws2 } = await createWorkspace({ name: 'WS Two' }, testDb);

    await createManualAttendanceRecord(
      ws1.id,
      {
        date: '2026-12-21',
        timeInAt: '2026-12-21T00:00:00.000Z',
        timeOutAt: '2026-12-21T08:00:00.000Z',
        breaks: [],
        reason: 'WS1 log',
      },
      null,
      testDb,
    );

    const ws2Records = await getAttendanceRecords(ws2.id, testDb);
    expect(ws2Records).toHaveLength(0);
    const ws1Records = await getAttendanceRecords(ws1.id, testDb);
    expect(ws1Records).toHaveLength(1);
  });
});
