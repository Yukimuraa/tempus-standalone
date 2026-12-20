import Dexie from 'dexie';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import { sessionTimeIn, sessionTimeOut } from '../services/attendanceService';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import {
  calculateDttrRangeSummary,
  getUnavailableDttrFields,
  resolveDttrFieldValue,
} from '../services/dttrFields';
import {
  DttrPdfValidationError,
  generateDttrPdfBuffer,
  inspectPdfTemplate,
  MAX_DTTR_PDF_BYTES,
  validatePdfFileMeta,
} from '../services/dttrPdfService';
import {
  deleteDttrDocument,
  deleteDttrTemplate,
  listDttrDocuments,
  listDttrTemplates,
  saveDttrDocument,
  saveDttrTemplateMappings,
  uploadDttrTemplate,
} from '../services/dttrService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace } from '../services/workspaceService';
import type { OjtProfileRecord } from '../types/onboarding';

async function createSamplePdf(pageCount: number, withFormField = false): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([612, 792]);
  }
  if (withFormField) {
    const form = doc.getForm();
    const field = form.createTextField('student_name_field');
    field.addToPage(doc.getPage(0), { x: 50, y: 700, width: 200, height: 24 });
  }
  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('Phase 5: DTTR & PDF Template System', () => {
  let db: TempusDatabase;

  beforeEach(() => {
    db = new TempusDatabase(`tempus-dttr-test-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    if (db.isOpen()) db.close();
    await Dexie.delete(db.name);
  });

  it('rejects non-PDF, empty, invalid header, and oversized files', async () => {
    const valid = await createSamplePdf(1);
    expect(() => validatePdfFileMeta('template.docx', valid.byteLength, valid)).toThrow(
      DttrPdfValidationError,
    );
    expect(() => validatePdfFileMeta('empty.pdf', 0, new ArrayBuffer(0))).toThrow(
      DttrPdfValidationError,
    );
    const fakeBytes = new TextEncoder().encode('NOT A PDF FILE').buffer;
    expect(() => validatePdfFileMeta('fake.pdf', fakeBytes.byteLength, fakeBytes)).toThrow(
      DttrPdfValidationError,
    );
    expect(() =>
      validatePdfFileMeta('huge.pdf', MAX_DTTR_PDF_BYTES + 1, valid),
    ).toThrow(DttrPdfValidationError);
  });

  it('uploads, inspects multi-page and form-field PDFs, persists mappings, and isolates workspaces', async () => {
    const { workspace: ws1 } = await createWorkspace({ name: 'WS One' }, db);
    const otherWorkspaceId = 'ws-two-isolation';

    const multiPagePdf = await createSamplePdf(2, true);
    const inspection = await inspectPdfTemplate(multiPagePdf);
    expect(inspection.pageCount).toBe(2);
    expect(inspection.hasFormFields).toBe(true);
    expect(inspection.formFieldNames).toContain('student_name_field');

    const tpl = await uploadDttrTemplate(
      ws1.id,
      { name: 'School DTTR 2026', fileName: 'dttr-2026.pdf', pdfData: multiPagePdf },
      db,
    );

    const saved = await saveDttrTemplateMappings(
      ws1.id,
      tpl.id,
      [
        {
          id: 'm1',
          fieldKey: 'student.name',
          label: 'Student Name',
          pageIndex: 0,
          kind: 'formField',
          formFieldName: 'student_name_field',
          x: 0.1,
          y: 0.1,
          width: 0.3,
          height: 0.03,
          fontSize: 10,
          align: 'left',
        },
        {
          id: 'm2',
          fieldKey: 'attendance.cumulativeHours',
          label: 'Cumulative OJT Hours',
          pageIndex: 1,
          kind: 'overlay',
          x: 0.2,
          y: 0.8,
          width: 0.2,
          height: 0.03,
          fontSize: 11,
          align: 'right',
        },
      ],
      db,
    );

    expect(saved.mappings).toHaveLength(2);
    expect(await listDttrTemplates(ws1.id, db)).toHaveLength(1);
    expect(await listDttrTemplates(otherWorkspaceId, db)).toHaveLength(0);

    await expect(deleteDttrTemplate(otherWorkspaceId, tpl.id, db)).rejects.toThrow(/not found/i);
    await deleteDttrTemplate(ws1.id, tpl.id, db);
    expect(await listDttrTemplates(ws1.id, db)).toHaveLength(0);
  });

  it('maps student/company/attendance fields accurately, leaves missing blank, and excludes incomplete sessions', async () => {
    const { workspace } = await createWorkspace({ name: 'DTTR Calc WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const profile: OjtProfileRecord = {
      id: 'prof1',
      workspaceId: workspace.id,
      requirements: defaults.requirements,
      academic: {
        ...defaults.academic,
        studentId: '', // intentionally unavailable
        schoolName: 'State Polytechnic University',
        collegeOrDepartment: 'College of Engineering',
        courseProgram: 'BS Computer Engineering',
        yearLevel: '4th Year',
      },
      company: {
        ...defaults.company,
        companyName: 'Acme Tech Corp',
        department: 'Platform Team',
        internshipRole: 'Software Intern',
        supervisorName: 'Engr. Santos',
        placementStartDate: '2026-12-01',
        placementEndDate: '2027-03-31',
      },
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };

    // Completed morning + afternoon on 2026-12-01 (4h + 4h = 8h)
    const r1 = await sessionTimeIn(
      workspace.id,
      'morning',
      { date: '2026-12-01', timestamp: new Date(2026, 11, 1, 8, 0, 0).toISOString() },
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
      { date: '2026-12-01', timestamp: new Date(2026, 11, 1, 13, 0, 0).toISOString() },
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

    // Incomplete session on 2026-12-02 (Time In only — must NOT count as completed!)
    await sessionTimeIn(
      workspace.id,
      'morning',
      { date: '2026-12-02', timestamp: new Date(2026, 11, 2, 8, 0, 0).toISOString() },
      db,
    );

    const allRecords = await db.attendanceRecords.where('workspaceId').equals(workspace.id).toArray();
    const summary = calculateDttrRangeSummary(allRecords, '2026-12-01', '2026-12-02');

    expect(summary.recordsIncluded).toBe(2);
    expect(summary.totalRenderedHours).toBe(8);
    expect(summary.cumulativeOjtHours).toBe(8);

    const missing = getUnavailableDttrFields(profile, '');
    expect(missing).toContain('student.name');
    expect(missing).toContain('student.id');

    const ctx = {
      profile,
      studentName: '',
      allRecords,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-02',
    };
    expect(resolveDttrFieldValue('student.name', ctx, summary)).toBe('');
    expect(resolveDttrFieldValue('student.id', ctx, summary)).toBe('');
    expect(resolveDttrFieldValue('student.school', ctx, summary)).toBe('State Polytechnic University');
    expect(resolveDttrFieldValue('company.name', ctx, summary)).toBe('Acme Tech Corp');
    expect(resolveDttrFieldValue('attendance.dailyTotalHours', ctx, summary, 0)).toBe('8 hrs');
    expect(resolveDttrFieldValue('attendance.dailyTotalHours', ctx, summary, 1)).toBe('');
    expect(resolveDttrFieldValue('attendance.cumulativeHours', ctx, summary)).toBe('8 hrs');

    const pdf = await createSamplePdf(2, true);
    const tpl = await uploadDttrTemplate(
      workspace.id,
      { name: 'Gen Test', fileName: 'gen.pdf', pdfData: pdf },
      db,
    );
    const mapped = await saveDttrTemplateMappings(
      workspace.id,
      tpl.id,
      [
        {
          id: 'f1',
          fieldKey: 'student.school',
          label: 'School',
          pageIndex: 0,
          kind: 'formField',
          formFieldName: 'student_name_field',
          x: 0.1,
          y: 0.1,
          width: 0.4,
          height: 0.03,
          fontSize: 10,
          align: 'left',
        },
        {
          id: 'f2',
          fieldKey: 'attendance.cumulativeHours',
          label: 'Cumulative OJT Hours',
          pageIndex: 1,
          kind: 'overlay',
          x: 0.2,
          y: 0.3,
          width: 0.2,
          height: 0.03,
          fontSize: 11,
          align: 'center',
        },
      ],
      db,
    );

    const generated = await generateDttrPdfBuffer(mapped, ctx);
    expect(generated.pageCount).toBe(2);
    expect(generated.totalRenderedHours).toBe(8);
    expect(generated.filledFieldsCount).toBe(2);
    expect(generated.fileSize).toBeGreaterThan(0);

    // Confirm AcroForm field was filled
    const loadedOut = await PDFDocument.load(generated.pdfData);
    expect(loadedOut.getForm().getTextField('student_name_field').getText()).toBe(
      'State Polytechnic University',
    );

    // Persist generated document and test backup/restore round-trip
    const savedDoc = await saveDttrDocument(
      workspace.id,
      {
        templateId: tpl.id,
        templateName: tpl.name,
        name: 'Dec 2026 DTTR',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-02',
        pdfData: generated.pdfData,
        pageCount: generated.pageCount,
        totalRenderedHours: generated.totalRenderedHours,
        cumulativeOjtHours: generated.cumulativeOjtHours,
        recordsIncluded: generated.recordsIncluded,
      },
      db,
    );

    expect(await listDttrDocuments(workspace.id, db)).toHaveLength(1);

    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.extensions?.dttr?.templates).toHaveLength(1);
    expect(exported.payload.extensions?.dttr?.documents).toHaveLength(1);

    // Restore into a fresh DB
    const db2 = new TempusDatabase(`tempus-dttr-restore-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      const restoredTpls = await listDttrTemplates(workspace.id, db2);
      const restoredDocs = await listDttrDocuments(workspace.id, db2);
      expect(restoredTpls).toHaveLength(1);
      expect(restoredTpls[0].mappings).toHaveLength(2);
      expect(restoredDocs).toHaveLength(1);
      expect(restoredDocs[0].name).toBe('Dec 2026 DTTR');
    } finally {
      if (db2.isOpen()) db2.close();
      await Dexie.delete(db2.name);
    }

    await deleteDttrDocument(workspace.id, savedDoc.id, db);
    expect(await listDttrDocuments(workspace.id, db)).toHaveLength(0);
  });
});
