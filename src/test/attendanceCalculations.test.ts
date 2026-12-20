import { describe, expect, it } from 'vitest';
import {
  calculateAttendanceSummary,
  calculateLiveSessionMetrics,
  calculateRecordDurations,
  deriveCompletedAttendanceStatus,
  formatDurationCompact,
  formatDurationHms,
} from '../services/attendanceCalculations';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import type { AttendanceRecord } from '../types/attendance';

function makeRecord(overrides: Partial<AttendanceRecord>): AttendanceRecord {
  return {
    id: 'rec-1',
    workspaceId: 'ws-1',
    date: '2026-12-21',
    timeInAt: '2026-12-21T00:00:00.000Z',
    timeOutAt: '2026-12-21T08:00:00.000Z',
    breaks: [],
    totalBreakSeconds: 0,
    rawDurationSeconds: 28800,
    workingDurationSeconds: 28800,
    status: 'present',
    source: 'timer',
    notes: '',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T08:00:00.000Z',
    ...overrides,
  };
}

describe('attendanceCalculations', () => {
  it('calculates raw, actual break, and net working durations without silent break deduction', () => {
    const result = calculateRecordDurations(
      '2026-12-21T00:00:00.000Z',
      '2026-12-21T09:00:00.000Z',
      [],
    );
    expect(result.rawDurationSeconds).toBe(32400);
    expect(result.totalBreakSeconds).toBe(0);
    expect(result.workingDurationSeconds).toBe(32400); // full 9h because no break was taken

    const withBreaks = calculateRecordDurations(
      '2026-12-21T00:00:00.000Z',
      '2026-12-21T09:00:00.000Z',
      [
        {
          id: 'b1',
          startAt: '2026-12-21T04:00:00.000Z',
          endAt: '2026-12-21T05:00:00.000Z',
        },
        {
          id: 'b2',
          startAt: '2026-12-21T07:00:00.000Z',
          endAt: '2026-12-21T07:15:00.000Z',
        },
      ],
    );
    expect(withBreaks.totalBreakSeconds).toBe(4500); // 1h15m
    expect(withBreaks.workingDurationSeconds).toBe(27900); // 7h45m
  });

  it('handles sessions crossing midnight accurately without negative durations', () => {
    const result = calculateRecordDurations(
      '2026-12-20T22:00:00.000Z',
      '2026-12-21T06:00:00.000Z',
      [
        {
          id: 'b1',
          startAt: '2026-12-21T01:00:00.000Z',
          endAt: '2026-12-21T01:30:00.000Z',
        },
      ],
    );
    expect(result.rawDurationSeconds).toBe(8 * 3600);
    expect(result.totalBreakSeconds).toBe(1800);
    expect(result.workingDurationSeconds).toBe(7.5 * 3600);
  });

  it('computes live elapsed working time and pauses during active breaks', () => {
    const active = makeRecord({
      timeInAt: '2026-12-21T00:00:00.000Z',
      timeOutAt: null,
      status: 'incomplete',
      breaks: [
        {
          id: 'b1',
          startAt: '2026-12-21T01:00:00.000Z',
          endAt: null,
        },
      ],
    });

    const metrics = calculateLiveSessionMetrics(
      active,
      Date.parse('2026-12-21T01:30:00.000Z'),
    );
    expect(metrics.isOnBreak).toBe(true);
    expect(metrics.rawElapsedSeconds).toBe(5400); // 90m
    expect(metrics.breakElapsedSeconds).toBe(1800); // 30m
    expect(metrics.workingElapsedSeconds).toBe(3600); // paused at 60m
  });

  it('never counts incomplete, absent, rest_day, or duplicate-date records toward OJT totals', () => {
    const records: AttendanceRecord[] = [
      makeRecord({ id: 'r1', date: '2026-12-21', status: 'present' }), // 8h
      makeRecord({
        id: 'r2',
        date: '2026-12-22',
        status: 'late',
        timeInAt: '2026-12-22T01:00:00.000Z',
        timeOutAt: '2026-12-22T07:00:00.000Z',
      }), // 6h
      makeRecord({
        id: 'r3',
        date: '2026-12-23',
        status: 'incomplete',
        timeOutAt: null,
      }), // 0h
      makeRecord({
        id: 'r4',
        date: '2026-12-24',
        status: 'absent',
        timeInAt: null,
        timeOutAt: null,
      }), // 0h
      makeRecord({
        id: 'r5',
        date: '2026-12-25',
        status: 'rest_day',
        timeInAt: null,
        timeOutAt: null,
      }), // 0h
    ];

    const summary = calculateAttendanceSummary(records, 100, '2026-12-22');
    expect(summary.totalCompletedHours).toBe(14);
    expect(summary.remainingHours).toBe(86);
    expect(summary.completionPercentage).toBe(14);
    expect(summary.attendanceDays).toBe(2);
    expect(summary.presentDays).toBe(1);
    expect(summary.lateDays).toBe(1);
    expect(summary.incompleteDays).toBe(1);
    expect(summary.absentDays).toBe(1);
    expect(summary.restDays).toBe(1);
    expect(summary.weeklyCompletedHours).toBe(14);
  });

  it('derives late vs present from fixed schedule and always present for flexible', () => {
    const schedule = createDefaultOnboardingFormData('2026-12-21').schedule;
    schedule.defaultTimeIn = '08:00';

    const onTime = new Date(2026, 11, 21, 7, 55, 0).toISOString();
    const late = new Date(2026, 11, 21, 8, 15, 0).toISOString();

    expect(deriveCompletedAttendanceStatus('2026-12-21', onTime, schedule)).toBe('present');
    expect(deriveCompletedAttendanceStatus('2026-12-21', late, schedule)).toBe('late');

    schedule.scheduleType = 'flexible';
    expect(deriveCompletedAttendanceStatus('2026-12-21', late, schedule)).toBe('present');
  });

  it('formats durations properly', () => {
    expect(formatDurationHms(3661)).toBe('01:01:01');
    expect(formatDurationCompact(28800)).toBe('8h');
    expect(formatDurationCompact(27900)).toBe('7h 45m');
    expect(formatDurationCompact(45)).toBe('45s');
  });
});
