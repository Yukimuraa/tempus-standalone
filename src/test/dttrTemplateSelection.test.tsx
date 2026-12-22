import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import {
  autoPopulateUploadedDtr,
  detectAttendanceTableStructure,
  stripMeridiem,
} from '../services/dttrAutoPopulate';
import { autoMapAcroFormFields, detectMappingsFromTextItems } from '../services/dttrFields';
import { listDttrDocuments, listDttrTemplates } from '../services/dttrService';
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
    expect(screen.getByText('System template selected.')).toBeInTheDocument();

    // Open System Template preview inside the modal using footer CTA
    fireEvent.click(screen.getByRole('button', { name: /Use This Template/i }));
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

    // Go back and verify Upload Your Own Template immediately triggers native file picker
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const fileInput = screen.getByTestId('upload-template-file-input') as HTMLInputElement;
    expect(fileInput.accept).toContain('.pdf');
    let pickerClicked = false;
    fileInput.addEventListener('click', () => {
      pickerClicked = true;
    });
    fireEvent.click(screen.getByRole('button', { name: /Upload Your Own Template/i }));
    expect(pickerClicked).toBe(true);
    expect(screen.queryByLabelText('Uploaded Template')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('New Template Name')).not.toBeInTheDocument();

    // Reject non-PDF file immediately
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Only PDF/i);
    });

    // Accept valid PDF -> shows preview, filename, page count, Choose Another File, Cancel, Continue
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const form = doc.getForm();
    form.createTextField('student_name').addToPage(doc.getPage(0), { x: 40, y: 700, width: 180, height: 20 });
    form.createTextField('am_in_1').addToPage(doc.getPage(0), { x: 40, y: 650, width: 80, height: 20 });
    form.createTextField('pm_out_1').addToPage(doc.getPage(0), { x: 140, y: 650, width: 80, height: 20 });
    const bytes = await doc.save();
    const pdfBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const pdfFile = new File([pdfBuffer], 'college-dttr.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Preview Selected PDF Template' })).toBeInTheDocument();
    });
    expect(screen.getByText('college-dttr.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose Another File' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();

    // Continue auto-populates immediately and opens Automatically Populated DTR Preview (NO Selected Field Properties!)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Automatically Populated DTR Preview' }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('Selected Field Properties')).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Print PDF' })).toBeInTheDocument();

    const storedTemplates = await listDttrTemplates(workspace.id, db);
    expect(storedTemplates).toHaveLength(1);
    const storedDocs = await listDttrDocuments(workspace.id, db);
    expect(storedDocs).toHaveLength(1);
  }, 15000);

  it('detects DAY 1-31 rows with AM/PM sub-columns and auto-populates fillable landscape PDFs preserving dimensions', async () => {
    const items = [
      { text: 'AM', pageIndex: 0, x: 0.18, y: 0.2, width: 0.08, height: 0.02 },
      { text: 'PM', pageIndex: 0, x: 0.36, y: 0.2, width: 0.08, height: 0.02 },
      { text: 'ARRIVAL', pageIndex: 0, x: 0.14, y: 0.23, width: 0.07, height: 0.02 },
      { text: 'DEPARTURE', pageIndex: 0, x: 0.23, y: 0.23, width: 0.08, height: 0.02 },
      { text: 'ARRIVAL', pageIndex: 0, x: 0.32, y: 0.23, width: 0.07, height: 0.02 },
      { text: 'DEPARTURE', pageIndex: 0, x: 0.41, y: 0.23, width: 0.08, height: 0.02 },
      { text: 'NO. OF HRS', pageIndex: 0, x: 0.51, y: 0.22, width: 0.08, height: 0.02 },
      { text: 'TASKS / ASSIGNMENTS PERFORMED', pageIndex: 0, x: 0.62, y: 0.22, width: 0.25, height: 0.02 },
      ...Array.from({ length: 10 }, (_, idx) => ({
        text: String(idx + 1),
        pageIndex: 0,
        x: 0.06,
        y: 0.27 + idx * 0.03,
        width: 0.03,
        height: 0.02,
      })),
    ];

    const table = detectAttendanceTableStructure(items);
    expect(table).not.toBeNull();
    expect(table?.dayRows.size).toBe(10);
    expect(table?.columns.amIn?.x).toBeCloseTo(0.14);
    expect(table?.columns.amOut?.x).toBeCloseTo(0.23);
    expect(table?.columns.pmIn?.x).toBeCloseTo(0.32);
    expect(table?.columns.pmOut?.x).toBeCloseTo(0.41);
    expect(table?.columns.hours?.x).toBeCloseTo(0.51);
    expect(table?.columns.tasks?.x).toBeCloseTo(0.62);

    // Regression: "Official Hour Of Arrival And Departure" subtitle must NOT hijack the Hours column
    const itemsWithOfficialSubtitle = [
      { text: 'Official Hour Of Arrival And Departure', pageIndex: 0, x: 0.35, y: 0.16, width: 0.3, height: 0.02 },
      ...items,
    ];
    const table2 = detectAttendanceTableStructure(itemsWithOfficialSubtitle);
    expect(table2?.columns.hours).toBeDefined();
    expect(table2!.columns.hours!.centerX).toBeGreaterThan(
      table2!.columns.pmOut!.x + table2!.columns.pmOut!.width - 0.01,
    );
    expect(table2!.columns.hours!.centerX).toBeLessThan(table2!.columns.tasks!.x);

    // AM/PM stripping for uploaded DTTR time display
    expect(stripMeridiem('8:00 AM')).toBe('8:00');
    expect(stripMeridiem('12:00 PM')).toBe('12:00');
    expect(stripMeridiem('1:00 PM')).toBe('1:00');
    expect(stripMeridiem('5:00 PM')).toBe('5:00');

    // Fillable landscape PDF preserves exact 792x612 orientation and populates AcroForm value
    const landscapeDoc = await PDFDocument.create();
    const p = landscapeDoc.addPage([792, 612]);
    landscapeDoc.getForm().createTextField('student_name').addToPage(p, { x: 40, y: 540, width: 200, height: 22 });
    const bytes = await landscapeDoc.save();
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

    const result = await autoPopulateUploadedDtr({
      pdfData: buffer,
      profile: null,
      studentName: 'Maria Clara',
      allRecords: [],
      month: 11,
      year: 2026,
    });
    const outDoc = await PDFDocument.load(new Uint8Array(result.pdfData));
    expect(outDoc.getPage(0).getWidth()).toBe(792);
    expect(outDoc.getPage(0).getHeight()).toBe(612);
    expect(outDoc.getForm().getTextField('student_name').getText()).toBe('Maria Clara');
    expect(result.placedCount).toBeGreaterThanOrEqual(1);
  });

  it('auto-maps recognizable AcroForm fields including tasks and row indices', () => {
    const mapped = autoMapAcroFormFields([
      'student_name',
      'student_id',
      'am_arrival_2',
      'am_departure_2',
      'pm_in_2',
      'pm_out_2',
      'morning_task_2',
      'afternoon_task_2',
      'total_hours_2',
      'mystery_field_xyz',
    ]);
    expect(mapped.map((m) => [m.fieldKey, m.attendanceRowIndex])).toEqual([
      ['student.name', undefined],
      ['student.id', undefined],
      ['attendance.morningTimeIn', 1],
      ['attendance.morningTimeOut', 1],
      ['attendance.afternoonTimeIn', 1],
      ['attendance.afternoonTimeOut', 1],
      ['attendance.morningTask', 1],
      ['attendance.afternoonTask', 1],
      ['attendance.dailyTotalHours', 1],
    ]);
  });

  it('auto-detects overlay mappings from flat PDF text labels for onboarding and attendance columns', () => {
    const detected = detectMappingsFromTextItems([
      { text: 'Student Name:', pageIndex: 0, x: 0.08, y: 0.1, width: 0.14, height: 0.02 },
      { text: 'School:', pageIndex: 0, x: 0.08, y: 0.14, width: 0.09, height: 0.02 },
      { text: 'Company / Agency:', pageIndex: 0, x: 0.08, y: 0.18, width: 0.18, height: 0.02 },
      { text: 'Department:', pageIndex: 0, x: 0.08, y: 0.22, width: 0.13, height: 0.02 },
      { text: 'Supervisor:', pageIndex: 0, x: 0.08, y: 0.26, width: 0.12, height: 0.02 },
      { text: 'Date', pageIndex: 0, x: 0.06, y: 0.34, width: 0.06, height: 0.02 },
      { text: 'AM Time In', pageIndex: 0, x: 0.16, y: 0.34, width: 0.09, height: 0.02 },
      { text: 'AM Time Out', pageIndex: 0, x: 0.27, y: 0.34, width: 0.09, height: 0.02 },
      { text: 'PM Time In', pageIndex: 0, x: 0.38, y: 0.34, width: 0.09, height: 0.02 },
      { text: 'PM Time Out', pageIndex: 0, x: 0.49, y: 0.34, width: 0.09, height: 0.02 },
      { text: 'Total Hours', pageIndex: 0, x: 0.6, y: 0.34, width: 0.09, height: 0.02 },
      { text: 'Tasks Accomplished', pageIndex: 0, x: 0.71, y: 0.34, width: 0.16, height: 0.02 },
      { text: 'Unrelated Boilerplate Header', pageIndex: 0, x: 0.2, y: 0.02, width: 0.3, height: 0.02 },
    ]);

    expect(detected.every((m) => m.kind === 'overlay')).toBe(true);
    expect(detected.map((m) => m.fieldKey)).toEqual([
      'student.name',
      'student.school',
      'company.name',
      'company.department',
      'company.supervisor',
      'attendance.date',
      'attendance.morningTimeIn',
      'attendance.morningTimeOut',
      'attendance.afternoonTimeIn',
      'attendance.afternoonTimeOut',
      'attendance.dailyTotalHours',
      'attendance.morningTask',
    ]);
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
