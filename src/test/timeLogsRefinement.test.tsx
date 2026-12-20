import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/database';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import { AttendancePage } from '../pages/attendance/AttendancePage';
import {
  getAttendanceAuditLogs,
  getAttendanceRecords,
  sessionTimeIn,
  sessionTimeOut,
} from '../services/attendanceService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace, initializeDatabase } from '../services/workspaceService';
import type { OjtProfileRecord, WorkingScheduleRecord } from '../types/onboarding';
import type { WorkspaceRecord } from '../types/workspace';

function renderTimeLogs(
  workspace: WorkspaceRecord,
  profile: OjtProfileRecord,
  schedule: WorkingScheduleRecord,
) {
  const value: WorkspaceContextValue = {
    status: 'ready',
    workspace,
    preferences: null,
    onboardingStatus: 'completed',
    onboardingState: null,
    ojtProfile: profile,
    workingSchedule: schedule,
    error: null,
    refreshWorkspace: vi.fn().mockResolvedValue(undefined),
    setActiveWorkspaceState: vi.fn(),
    setOnboardingBundleState: vi.fn(),
  };

  return render(
    <ThemeProvider>
      <WorkspaceContext.Provider value={value}>
        <MemoryRouter initialEntries={['/app/time-logs']}>
          <Routes>
            <Route path="/app/time-logs" element={<AttendancePage />} />
            <Route path="/app/dashboard" element={<h1>Dashboard Landing Target</h1>} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </ThemeProvider>,
  );
}

beforeEach(async () => {
  await initializeDatabase(db);
  await db.transaction(
    'rw',
    [db.workspaces, db.appPreferences, db.ojtProfiles, db.workingSchedules, db.onboardingStates, db.attendanceRecords, db.attendanceAuditLogs],
    async () => {
      await db.workspaces.clear();
      await db.appPreferences.clear();
      await db.ojtProfiles.clear();
      await db.workingSchedules.clear();
      await db.onboardingStates.clear();
      await db.attendanceRecords.clear();
      await db.attendanceAuditLogs.clear();
    },
  );
});

afterEach(async () => {
  if (db.isOpen()) {
    db.close();
  }
  await Dexie.delete(db.name);
});

describe('Time Logs Refinement (Empty state, Simplified UI, View/Edit/Delete)', () => {
  it('shows the exact empty state copy and navigates to dashboard on Log Your First Hours', async () => {
    const { workspace } = await createWorkspace({ name: 'Empty WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const profile: OjtProfileRecord = {
      id: 'p1',
      workspaceId: workspace.id,
      requirements: { ...defaults.requirements, requiredHours: 500, expectedCompletionDate: '2027-04-30' },
      academic: defaults.academic,
      company: defaults.company,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
    const schedule: WorkingScheduleRecord = {
      id: 's1',
      workspaceId: workspace.id,
      schedule: defaults.schedule,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };

    renderTimeLogs(workspace, profile, schedule);

    expect(screen.getByRole('heading', { name: 'Time Logs' })).toBeInTheDocument();
    expect(
      screen.getByText('Review your on-the-job training hours and daily session attendance.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'All Training Records' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'No records yet' })).toBeInTheDocument();
    });
    expect(
      screen.getByText('Log your first training session to get started.'),
    ).toBeInTheDocument();

    // Verify removed UI controls are gone
    expect(screen.queryByRole('button', { name: /Add Manual Entry/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/All Statuses/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Elapsed working time/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Log Your First Hours' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Log Training Hours' })).toBeInTheDocument();

    const morningSwitch = screen.getByRole('switch', { name: 'Enable Morning Session' });
    const afternoonSwitch = screen.getByRole('switch', { name: 'Enable Afternoon Session' });
    expect(morningSwitch).toBeEnabled();
    expect(afternoonSwitch).toBeEnabled();
    expect(screen.getByTestId('wheel-picker-morning-time-in')).toBeInTheDocument();
    expect(screen.getByTestId('wheel-picker-afternoon-time-in')).toBeInTheDocument();

    // Toggle Morning OFF and back ON freely
    fireEvent.click(morningSwitch);
    expect(screen.queryByTestId('wheel-picker-morning-time-in')).not.toBeInTheDocument();
    fireEvent.click(morningSwitch);
    expect(screen.getByTestId('wheel-picker-morning-time-in')).toBeInTheDocument();

    // Save the training record
    fireEvent.change(screen.getByLabelText('Morning Task Accomplished'), {
      target: { value: 'First logged session' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Training Record' }));

    await waitFor(() => {
      expect(screen.getByText(/First logged session/i)).toBeInTheDocument();
    });
  });

  it('displays Morning/Afternoon sessions, supports search on Task Accomplished, View, Edit, and Delete', async () => {
    const { workspace } = await createWorkspace({ name: 'Records WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const profile: OjtProfileRecord = {
      id: 'p1',
      workspaceId: workspace.id,
      requirements: { ...defaults.requirements, requiredHours: 100, expectedCompletionDate: '2027-04-30' },
      academic: defaults.academic,
      company: defaults.company,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
    const schedule: WorkingScheduleRecord = {
      id: 's1',
      workspaceId: workspace.id,
      schedule: defaults.schedule,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };

    const rec = await sessionTimeIn(
      workspace.id,
      'morning',
      {
        date: '2026-12-21',
        timestamp: new Date(2026, 11, 21, 8, 0, 0).toISOString(),
        taskAccomplished: 'Built authentication mockup',
      },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      rec.id,
      'morning',
      { timestamp: new Date(2026, 11, 21, 12, 0, 0).toISOString() },
      null,
      db,
    );

    renderTimeLogs(workspace, profile, schedule);

    await waitFor(() => {
      expect(screen.getByText(/Built authentication mockup/i)).toBeInTheDocument();
    });

    // Search filters by Task Accomplished
    const searchInput = screen.getByLabelText('Search Task Accomplished');
    fireEvent.change(searchInput, { target: { value: 'nonexistent task' } });
    expect(screen.getByRole('heading', { name: 'No matching records' })).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: 'authentication' } });
    expect(screen.getByText(/Built authentication mockup/i)).toBeInTheDocument();

    // Open View detail modal
    fireEvent.click(screen.getByRole('button', { name: 'View record for 2026-12-21' }));
    expect(screen.getByText(/Combined daily working hours/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Open Edit modal with genuine wheel picker
    fireEvent.click(screen.getByRole('button', { name: 'Edit record for 2026-12-21' }));
    expect(screen.getByTestId('wheel-picker-morning-time-in')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Morning Task Accomplished'), {
      target: { value: 'Updated morning task' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Training Record' }));

    await waitFor(() => {
      expect(screen.getByText(/Updated morning task/i)).toBeInTheDocument();
    });

    // Delete with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Delete record for 2026-12-21' }));
    expect(screen.getByRole('heading', { name: 'Delete Training Record?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Record' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'No records yet' })).toBeInTheDocument();
    });

    expect(await getAttendanceRecords(workspace.id, db)).toHaveLength(0);
    expect(await getAttendanceAuditLogs(workspace.id, undefined, db)).toHaveLength(0);
  });
});
