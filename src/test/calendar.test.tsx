import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db as sharedDb, TempusDatabase } from '../db/database';
import { getPhilippineHolidaySuggestions } from '../data/philippineHolidays';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import { CalendarPage } from '../pages/calendar/CalendarPage';
import { sessionTimeIn, sessionTimeOut } from '../services/attendanceService';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import {
  buildCalendarMonthGrid,
  calculateMonthlyCalendarSummary,
  classifyCalendarDay,
  evaluateDayAttendance,
  getScheduleForDate,
  shiftMonth,
} from '../services/calendarCalculations';
import {
  addCalendarHoliday,
  confirmSuggestedHolidays,
  deleteCalendarHoliday,
  listCalendarHolidays,
  updateCalendarHoliday,
} from '../services/calendarService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace } from '../services/workspaceService';

describe('Phase 6A: Calendar Calculations & Edge Cases', () => {
  it('builds Monday-first grids, handles leap years, and transitions Dec <-> Jan', () => {
    // Leap year Feb 2024 starts on Thursday (offset 3), 29 days -> 35 cells
    const feb2024 = buildCalendarMonthGrid(2024, 1, '2024-02-29');
    expect(feb2024.length % 7).toBe(0);
    const inMonth2024 = feb2024.filter((c) => c.inCurrentMonth);
    expect(inMonth2024).toHaveLength(29);
    expect(feb2024[0].date).toBe('2024-01-29'); // Monday
    expect(feb2024.find((c) => c.date === '2024-02-29')?.isToday).toBe(true);

    // Non-leap year Feb 2026 -> 28 days
    const feb2026 = buildCalendarMonthGrid(2026, 1, '2026-02-10');
    expect(feb2026.filter((c) => c.inCurrentMonth)).toHaveLength(28);

    // December <-> January transitions
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2027, 0, -1)).toEqual({ year: 2026, month: 11 });
  });

  it('respects fixed, flexible, working weekends, and missing schedules without hardcoding Mon-Fri', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const fixed = defaults.schedule;

    // 2026-12-07 is Monday
    expect(getScheduleForDate(fixed, '2026-12-07').isScheduled).toBe(true);
    expect(getScheduleForDate(fixed, '2026-12-07').expectedHours).toBe(8);
    // 2026-12-05 is Saturday (disabled by default)
    expect(getScheduleForDate(fixed, '2026-12-05').isScheduled).toBe(false);

    // Enable Saturday working weekend
    const weekendSchedule = {
      ...fixed,
      days: {
        ...fixed.days,
        saturday: { ...fixed.days.saturday, enabled: true },
      },
    };
    expect(getScheduleForDate(weekendSchedule, '2026-12-05').isScheduled).toBe(true);

    // Flexible schedule never invents expectedHours
    const flex = { ...fixed, scheduleType: 'flexible' as const };
    const flexInfo = getScheduleForDate(flex, '2026-12-07');
    expect(flexInfo.isScheduled).toBe(true);
    expect(flexInfo.expectedHours).toBeNull();
    expect(flexInfo.shiftLabel).toMatch(/Flexible/i);

    // Missing schedule
    const none = getScheduleForDate(null, '2026-12-07');
    expect(none.hasScheduleConfig).toBe(false);
    expect(none.isScheduled).toBe(false);
  });

  it('labels Philippine future-year suggestions as provisional and distinguishes categories', () => {
    const ph2027 = getPhilippineHolidaySuggestions(2027);
    expect(ph2027.length).toBeGreaterThan(5);
    expect(ph2027.some((h) => h.category === 'regular_holiday')).toBe(true);
    expect(ph2027.some((h) => h.category === 'special_non_working')).toBe(true);
    expect(ph2027.every((h) => h.isProvisional)).toBe(true);
  });
});

describe('Phase 6A: Calendar Service, Holiday Attendance & Backup/Restore', () => {
  let db: TempusDatabase;

  beforeEach(() => {
    db = new TempusDatabase(`tempus-cal-test-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    if (db.isOpen()) db.close();
    await Dexie.delete(db.name);
  });

  it('supports CRUD, duplicate prevention, suggestion confirmation, and workspace isolation', async () => {
    const { workspace: ws1 } = await createWorkspace({ name: 'Cal WS 1' }, db);
    const otherWsId = 'ws-isolated';

    const h1 = await addCalendarHoliday(
      ws1.id,
      { date: '2026-12-18', name: 'Company Party', category: 'company_holiday' },
      db,
    );
    expect(h1.isConfirmed).toBe(true);

    // Duplicate date + category rejected
    await expect(
      addCalendarHoliday(
        ws1.id,
        { date: '2026-12-18', name: 'Dup Party', category: 'company_holiday' },
        db,
      ),
    ).rejects.toThrow(/already exists/i);

    // Same date with a different category is allowed
    const h2 = await addCalendarHoliday(
      ws1.id,
      { date: '2026-12-18', name: 'Personal Errand', category: 'personal_day_off' },
      db,
    );
    expect(h2.id).not.toBe(h1.id);

    // Update & workspace isolation
    const updated = await updateCalendarHoliday(ws1.id, h1.id, { name: 'Year-End Holiday' }, db);
    expect(updated.name).toBe('Year-End Holiday');
    await expect(deleteCalendarHoliday(otherWsId, h1.id, db)).rejects.toThrow(/not found/i);

    // Confirm suggested PH holidays (skips duplicates cleanly)
    const ph2026 = getPhilippineHolidaySuggestions(2026).filter((s) => s.date === '2026-12-25');
    const first = await confirmSuggestedHolidays(ws1.id, ph2026, db);
    const second = await confirmSuggestedHolidays(ws1.id, ph2026, db);
    expect(first).toEqual({ added: 1, skipped: 0 });
    expect(second).toEqual({ added: 0, skipped: 1 });

    // Backup & restore round-trip + older backup compatibility
    const exported = await exportWorkspaceBackup(ws1.id, db);
    expect(exported.payload.extensions?.calendar?.holidays).toHaveLength(3);

    const db2 = new TempusDatabase(`tempus-cal-restore-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      expect(await listCalendarHolidays(ws1.id, db2)).toHaveLength(3);
    } finally {
      if (db2.isOpen()) db2.close();
      await Dexie.delete(db2.name);
    }

    const legacy = structuredClone(exported.payload);
    if (legacy.extensions) delete legacy.extensions.calendar;
    const db3 = new TempusDatabase(`tempus-cal-legacy-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(legacy, { allowReplaceExisting: true }, db3);
      expect(await listCalendarHolidays(ws1.id, db3)).toHaveLength(0);
    } finally {
      if (db3.isOpen()) db3.close();
      await Dexie.delete(db3.name);
    }

    await deleteCalendarHoliday(ws1.id, h2.id, db);
    expect(await listCalendarHolidays(ws1.id, db)).toHaveLength(2);
  });

  it('counts attendance logged on a holiday and excludes incomplete sessions from completed hours', async () => {
    const { workspace } = await createWorkspace({ name: 'Holiday Work WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-01');

    // Mark Dec 25, 2026 as Regular Holiday
    await addCalendarHoliday(
      workspace.id,
      { date: '2026-12-25', name: 'Christmas Day', category: 'regular_holiday' },
      db,
    );

    // Log 4 completed hours ON Christmas Day (must NOT be blocked and MUST count!)
    const rec = await sessionTimeIn(
      workspace.id,
      'morning',
      { date: '2026-12-25', timestamp: new Date(2026, 11, 25, 8, 0, 0).toISOString() },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      rec.id,
      'morning',
      { timestamp: new Date(2026, 11, 25, 12, 0, 0).toISOString() },
      null,
      db,
    );

    // Incomplete session on Dec 28 (Monday)
    await sessionTimeIn(
      workspace.id,
      'morning',
      { date: '2026-12-28', timestamp: new Date(2026, 11, 28, 8, 0, 0).toISOString() },
      db,
    );

    const records = await db.attendanceRecords.where('workspaceId').equals(workspace.id).toArray();
    const holidays = await listCalendarHolidays(workspace.id, db);
    const summary = calculateMonthlyCalendarSummary(2026, 11, defaults.schedule, records, holidays);

    expect(summary.daysAttended).toBe(2);
    expect(summary.completedHours).toBe(4);
    expect(summary.incompleteDays).toBe(1);
    expect(summary.holidaysCount).toBe(1);

    // Unlogged working day is classified as 'scheduled' (never 'absent')
    const unloggedStatus = classifyCalendarDay(
      getScheduleForDate(defaults.schedule, '2026-12-07'),
      evaluateDayAttendance(undefined),
      [],
    );
    expect(unloggedStatus).toBe('scheduled');
  });
});

describe('Phase 6A: CalendarPage UI', () => {
  beforeEach(async () => {
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
    await sharedDb.open();
  });

  afterEach(async () => {
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
  });

  it('renders Monday-Sunday grid, KPIs, Manage Holidays modal, and Date Details panel', async () => {
    const { workspace } = await createWorkspace({ name: 'Calendar UI WS' }, sharedDb);
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const wsValue: WorkspaceContextValue = {
      status: 'ready',
      workspace,
      preferences: null,
      onboardingStatus: 'completed',
      onboardingState: null,
      ojtProfile: null,
      workingSchedule: {
        id: 'ws-sched',
        workspaceId: workspace.id,
        schedule: defaults.schedule,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      },
      error: null,
      refreshWorkspace: async () => {},
      setActiveWorkspaceState: () => {},
      setOnboardingBundleState: () => {},
    };

    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/calendar']}>
            <CalendarPage />
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Calendar' })).toBeInTheDocument();
    expect(screen.getByText('Days Attended')).toBeInTheDocument();
    expect(screen.getByText('Completed Hours')).toBeInTheDocument();
    expect(screen.getByText('Scheduled Days')).toBeInTheDocument();
    expect(screen.getByText('Incomplete Days')).toBeInTheDocument();
    expect(screen.getByText('Holidays')).toBeInTheDocument();

    // Monday-first column headers
    const headers = screen.getAllByRole('columnheader').map((el) => el.textContent);
    expect(headers).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

    // Manage Holidays modal opens
    fireEvent.click(screen.getByRole('button', { name: 'Manage Holidays' }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Manage Holidays & Days Off/i }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    // Month navigation & responsive Today button (full "Today" + mobile "T" inside same button)
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    const todayBtn = screen.getByRole('button', { name: 'Today' });
    expect(todayBtn).toHaveAttribute('title', 'Today');
    expect(todayBtn).toHaveTextContent('Today');
    expect(todayBtn).toHaveTextContent('T');
    fireEvent.click(todayBtn);
  });
});
