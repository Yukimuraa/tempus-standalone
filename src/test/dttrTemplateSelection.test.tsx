import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { PDFDocument } from 'pdf-lib';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/database';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import { AttendancePage } from '../pages/attendance/AttendancePage';
import { DttrPage } from '../pages/dttr/DttrPage';
import { sessionTimeIn, sessionTimeOut } from '../services/attendanceService';
import { listDttrDocuments } from '../services/dttrService';
import {
  buildSystemDttrMonthData,
  generateSystemDttrPdfBuffer,
  SYSTEM_TEMPLATE_NAME,
} from '../services/dttrSystemTemplate';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace } from '../services/workspaceService';
import type { OjtProfileRecord, WorkingScheduleRecord } from '../types/onboarding';
import type { WorkspaceRecord } from '../types/workspace';

function LocationSpy() {
  const loc = useLocation();
  return (
    <div data-testid="location-spy">
      {loc.pathname}
      {loc.search}
    </div>
  );
}

function renderWithAppContext(
  initialEntries: string[],
  workspace: WorkspaceRecord,
  ojtProfile: OjtProfileRecord | null,
  workingSchedule: WorkingScheduleRecord | null,
) {
  const wsValue: WorkspaceContextValue = {
    status: 'ready',
    workspace,
    preferences: null,
    onboardingStatus: 'completed',
    onboardingState: null,
    ojtProfile,
    workingSchedule,
    error: null,
    refreshWorkspace: async () => {},
    setActiveWorkspaceState: () => {},
    setOnboardingBundleState: () => {},
  };

  return render(
    <ThemeProvider>
      <WorkspaceContext.Provider value={wsValue}>
        <MemoryRouter initialEntries={initialEntries}>
          <LocationSpy />
          <Routes>
            <Route path="/app/time-logs" element={<AttendancePage />} />
            <Route path="/app/reports" element={<DttrPage />} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </ThemeProvider>,
  );
}

beforeEach(async () => {
  if (db.isOpen()) db.close();
  await Dexie.delete(db.name);
  await db.open();
});

afterEach(async () => {
  if (db.isOpen()) db.close();
  await Dexie.delete(db.name);
});

describe('Phase 5.1: Print PDF Modal & Reference System DTTR Template', () => {
  it('opens Choose Your DTTR Template modal directly on Time Logs without navigating away', async () => {
    const { workspace } = await createWorkspace({ name: 'Print Flow WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const profile: OjtProfileRecord = {
      id: 'p1',
      workspaceId: workspace.id,
      requirements: defaults.requirements,
      academic: { ...defaults.academic, schoolName: 'Tempus State U' },
      company: { ...defaults.company, companyName: 'Acme Corp', department: 'IT Dept' },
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
        date: '2026-12-20',
        timestamp: new Date(2026, 11, 20, 8, 0, 0).toISOString(),
        taskAccomplished: 'Morning API setup',
      },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      rec.id,
      'morning',
      { timestamp: new Date(2026, 11, 20, 12, 0, 0).toISOString() },
      null,
      db,
    );
    await sessionTimeIn(
      workspace.id,
      'afternoon',
      {
        date: '2026-12-20',
        timestamp: new Date(2026, 11, 20, 13, 0, 0).toISOString(),
        taskAccomplished: 'Afternoon UI polish',
      },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      rec.id,
      'afternoon',
      { timestamp: new Date(2026, 11, 20, 17, 0, 0).toISOString() },
      null,
      db,
    );

    renderWithAppContext(['/app/time-logs'], workspace, profile, schedule);

    await waitFor(() => {
      expect(screen.getByText('2026-12-20')).toBeInTheDocument();
    });

    const printBtn = screen.getByRole('button', { name: 'Print PDF' });
    fireEvent.click(printBtn);

    // MUST stay on /app/time-logs (no navigation)
    expect(screen.getByTestId('location-spy')).toHaveTextContent('/app/time-logs');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Choose Your DTTR Template' }),
    ).toBeInTheDocument();
    expect(screen.getByText('System Template')).toBeInTheDocument();
    expect(screen.getByText('Upload Your Own Template')).toBeInTheDocument();

    // Open System Template preview inside the modal
    fireEvent.click(screen.getByRole('button', { name: /System Template/i }));
    expect(screen.getByRole('heading', { name: 'Print System DTTR Template' })).toBeInTheDocument();
    expect(screen.getByText('ON-THE-JOB TRAINING PROGRAM')).toBeInTheDocument();
    expect(screen.getByText('DAILY TIME & TASKS RECORD (DTTR)')).toBeInTheDocument();
    expect(screen.getByText('TASKS / ASSIGNMENTS PERFORMED')).toBeInTheDocument();
    expect(screen.getByText("Student's Signature")).toBeInTheDocument();
    expect(screen.getByText("HTE Supervisor's Name & Signature")).toBeInTheDocument();
    expect(screen.getByText(/Morning API setup \/ Afternoon UI polish/i)).toBeInTheDocument();
    expect(screen.getByText('Monthly Total: 8.0 hrs')).toBeInTheDocument();

    // Switch to a month with no records -> clear empty state
    fireEvent.change(screen.getByLabelText('Select Month'), { target: { value: '0' } }); // January
    expect(screen.getByText(/No records for January 2026/i)).toBeInTheDocument();

    // Go back and verify Upload Your Own Template card opens inside modal
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /Upload Your Own Template/i }));
    expect(screen.getByRole('heading', { name: 'Upload Your Own Template' })).toBeInTheDocument();
    expect(screen.getByLabelText('PDF Template (.pdf)')).toBeInTheDocument();
  });

  it('keeps Reports & DTTR page selection flow working and generates the 31-day single-page System DTTR PDF', async () => {
    const { workspace } = await createWorkspace({ name: 'System Template WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const profile: OjtProfileRecord = {
      id: 'p1',
      workspaceId: workspace.id,
      requirements: { ...defaults.requirements, requiredHours: 200 },
      academic: { ...defaults.academic, schoolName: 'State Polytechnic University' },
      company: {
        ...defaults.company,
        companyName: 'Cloud Systems Inc.',
        department: 'Engineering',
        supervisorName: 'Maria Cruz',
      },
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };

    const r1 = await sessionTimeIn(
      workspace.id,
      'morning',
      {
        date: '2026-12-01',
        timestamp: new Date(2026, 11, 1, 8, 0, 0).toISOString(),
        taskAccomplished: 'Setup repository',
      },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      r1.id,
      'morning',
      { timestamp: new Date(2026, 11, 1, 12, 0, 0).toISOString() },
      null,
      db,
    );
    await sessionTimeIn(
      workspace.id,
      'afternoon',
      {
        date: '2026-12-01',
        timestamp: new Date(2026, 11, 1, 13, 0, 0).toISOString(),
        taskAccomplished: 'Dashboard UI',
      },
      db,
    );
    await sessionTimeOut(
      workspace.id,
      r1.id,
      'afternoon',
      { timestamp: new Date(2026, 11, 1, 17, 0, 0).toISOString() },
      null,
      db,
    );
    // Incomplete session on Dec 2 must NOT count toward completed hours
    await sessionTimeIn(
      workspace.id,
      'morning',
      {
        date: '2026-12-02',
        timestamp: new Date(2026, 11, 2, 8, 0, 0).toISOString(),
      },
      db,
    );

    const allRecords = await db.attendanceRecords
      .where('workspaceId')
      .equals(workspace.id)
      .toArray();

    const monthData = buildSystemDttrMonthData(allRecords, 11, 2026);
    expect(monthData.daysInMonth).toBe(31);
    expect(monthData.daysRecorded).toBe(2);
    expect(monthData.monthlyTotalHours).toBe(8);
    expect(monthData.rows[0].hoursDisplay).toBe('8.0');
    expect(monthData.rows[0].tasks).toBe('Setup repository / Dashboard UI');
    expect(monthData.rows[1].hoursDisplay).toBe(''); // incomplete session excluded

    const pdfResult = await generateSystemDttrPdfBuffer({
      profile,
      studentName: 'Juan Dela Cruz',
      allRecords,
      month: 11,
      year: 2026,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
    expect(pdfResult.pageCount).toBe(1);
    expect(pdfResult.totalRenderedHours).toBe(8);
    const loaded = await PDFDocument.load(new Uint8Array(pdfResult.pdfData));
    expect(loaded.getPageCount()).toBe(1);

    // Existing Reports & DTTR ?chooseTemplate=1 workflow stays functional
    renderWithAppContext(['/app/reports?chooseTemplate=1'], workspace, profile, null);
    fireEvent.click(screen.getByRole('button', { name: /System Template/i }));
    fireEvent.change(screen.getByLabelText('From Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To Date'), { target: { value: '2026-12-31' } });
    await waitFor(() => {
      expect(screen.getAllByText('8 hrs').length).toBeGreaterThanOrEqual(1);
    });
    fireEvent.click(screen.getByRole('button', { name: /Generate & Save Locally/i }));

    await waitFor(async () => {
      const docs = await listDttrDocuments(workspace.id, db);
      expect(docs).toHaveLength(1);
      expect(docs[0].templateName).toBe(SYSTEM_TEMPLATE_NAME);
      expect(docs[0].totalRenderedHours).toBe(8);
    });
  });
});
