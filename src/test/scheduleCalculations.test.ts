import { describe, expect, it } from 'vitest';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import {
  calculateScheduleSummary,
  calculateShiftNetMinutes,
  evaluateDayShift,
  formatHours,
  parseTimeToMinutes,
} from '../services/scheduleCalculations';

describe('scheduleCalculations', () => {
  it('parses valid HH:MM times and rejects invalid values', () => {
    expect(parseTimeToMinutes('08:00')).toBe(480);
    expect(parseTimeToMinutes('17:30')).toBe(1050);
    expect(parseTimeToMinutes('00:00')).toBe(0);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
    expect(parseTimeToMinutes('24:00')).toBeNull();
    expect(parseTimeToMinutes('8:00')).toBeNull();
    expect(parseTimeToMinutes('invalid')).toBeNull();
  });

  it('calculates fixed schedule hours with break deducted vs not deducted', () => {
    const deducted = calculateShiftNetMinutes({
      enabled: true,
      timeIn: '08:00',
      timeOut: '17:00',
      breakDurationMinutes: 60,
      deductBreak: true,
    });
    expect(deducted).toBe(480); // 9h - 1h = 8h

    const notDeducted = calculateShiftNetMinutes({
      enabled: true,
      timeIn: '08:00',
      timeOut: '17:00',
      breakDurationMinutes: 60,
      deductBreak: false,
    });
    expect(notDeducted).toBe(540); // 9h
  });

  it('excludes non-working days from scheduled hours and working day count', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const summary = calculateScheduleSummary(defaults.schedule);

    expect(summary.workingDaysCount).toBe(5);
    expect(summary.enabledDays).toEqual(['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
    expect(summary.perDayNetMinutes.saturday).toBe(0);
    expect(summary.perDayNetMinutes.sunday).toBe(0);
    expect(summary.weeklyWorkingHours).toBe(40);
    expect(summary.averageDailyHours).toBe(8);
  });

  it('supports custom per-day schedules accurately', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    defaults.schedule.useCustomDailySchedules = true;
    defaults.schedule.days.saturday = {
      day: 'saturday',
      enabled: true,
      timeIn: '08:00',
      timeOut: '12:00',
      breakDurationMinutes: 0,
      deductBreak: false,
    };

    const summary = calculateScheduleSummary(defaults.schedule);
    expect(summary.workingDaysCount).toBe(6);
    expect(summary.perDayNetMinutes.saturday).toBe(240); // 4 hrs
    expect(summary.weeklyWorkingHours).toBe(44); // 40 + 4
  });

  it('returns null totals for flexible schedules without requiring fixed hours', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    defaults.schedule.scheduleType = 'flexible';
    defaults.schedule.defaultTimeIn = '';
    defaults.schedule.defaultTimeOut = '';

    const summary = calculateScheduleSummary(defaults.schedule);
    expect(summary.workingDaysCount).toBe(5);
    expect(summary.weeklyWorkingHours).toBeNull();
    expect(summary.averageDailyHours).toBeNull();
  });

  it('rejects invalid shift times and negative net working durations', () => {
    expect(
      evaluateDayShift({
        enabled: true,
        timeIn: '17:00',
        timeOut: '08:00',
        breakDurationMinutes: 60,
        deductBreak: true,
      }).isValid,
    ).toBe(false);

    expect(
      evaluateDayShift({
        enabled: true,
        timeIn: '08:00',
        timeOut: '09:00',
        breakDurationMinutes: 90,
        deductBreak: true,
      }).isValid,
    ).toBe(false);

    expect(
      evaluateDayShift({
        enabled: true,
        timeIn: '08:00',
        timeOut: '17:00',
        breakDurationMinutes: -10,
        deductBreak: true,
      }).isValid,
    ).toBe(false);
  });

  it('formats hours cleanly', () => {
    expect(formatHours(8)).toBe('8 hrs');
    expect(formatHours(1)).toBe('1 hr');
    expect(formatHours(7.5)).toBe('7.5 hrs');
  });
});
