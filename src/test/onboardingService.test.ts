import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import {
  completeOnboarding,
  createDefaultOnboardingFormData,
  getWorkspaceOnboardingBundle,
  OnboardingValidationError,
  saveOnboardingProgress,
  updateOjtConfiguration,
  validateAcademicStep,
  validateCompanyStep,
  validateRequirementsStep,
  validateScheduleStep,
} from '../services/onboardingService';
import { createWorkspace, getActiveWorkspace, initializeDatabase } from '../services/workspaceService';
import type { OnboardingFormData } from '../types/onboarding';

let testDb: TempusDatabase;
let dbName: string;

function makeDbName(): string {
  return `TempusOnboardingTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildValidOnboardingData(): OnboardingFormData {
  const data = createDefaultOnboardingFormData('2026-12-20');
  data.requirements.requiredHours = 500;
  data.requirements.startDate = '2026-12-20';
  data.requirements.expectedCompletionDate = '2027-04-30';
  data.requirements.additionalRequirements = 'Monthly progress report';
  data.academic.schoolName = 'State University';
  data.academic.collegeOrDepartment = 'College of Computing';
  data.academic.courseProgram = 'BS Information Technology';
  data.academic.yearLevel = '4th Year';
  data.academic.academicYear = '2026-2027';
  data.academic.semester = '2nd Semester';
  data.company.companyName = 'Acme Tech Corp';
  data.company.department = 'Engineering';
  data.company.companyAddress = '123 Innovation Ave, Metro City';
  data.company.internshipRole = 'Software Intern';
  data.company.supervisorName = 'Jane Doe';
  data.company.supervisorPosition = 'Tech Lead';
  data.company.placementStartDate = '2026-12-20';
  return data;
}

beforeEach(async () => {
  dbName = makeDbName();
  testDb = new TempusDatabase(dbName);
  await initializeDatabase(testDb);
});

afterEach(async () => {
  if (testDb.isOpen()) {
    testDb.close();
  }
  await Dexie.delete(dbName);
});

describe('onboardingService & v6 Dexie migration', () => {
  it('upgrades a Phase 2 v5 database to v6 without losing workspaces or preferences', async () => {
    const legacyName = makeDbName();
    const v5Db = new Dexie(legacyName);
    v5Db.version(5).stores({
      workspaces: 'id, &workspaceKey, updatedAt, createdAt',
      appPreferences: 'id, &workspaceId, updatedAt',
    });
    await v5Db.open();
    await v5Db.table('workspaces').add({
      id: 'ws-phase2-keep',
      workspaceKey: 'TMP-2345-6789',
      name: 'Preserved Phase 2 Workspace',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
      schemaVersion: 2,
      isActive: true,
    });
    await v5Db.table('appPreferences').add({
      id: 'pref-phase2-keep',
      workspaceId: 'ws-phase2-keep',
      themePreference: 'dark',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
    });
    v5Db.close();

    const upgraded = new TempusDatabase(legacyName);
    await initializeDatabase(upgraded);

    const active = await getActiveWorkspace(upgraded);
    expect(active?.id).toBe('ws-phase2-keep');
    expect(active?.name).toBe('Preserved Phase 2 Workspace');
    const prefs = await upgraded.appPreferences.where('workspaceId').equals('ws-phase2-keep').first();
    expect(prefs?.themePreference).toBe('dark');
    const bundle = await getWorkspaceOnboardingBundle('ws-phase2-keep', upgraded);
    expect(bundle.state).toBeNull();
    expect(bundle.profile).toBeNull();
    expect(bundle.schedule).toBeNull();

    upgraded.close();
    await Dexie.delete(legacyName);
  });

  it('persists incomplete onboarding draft progress and resumes it later', async () => {
    const { workspace } = await createWorkspace({ name: 'Resume Test' }, testDb);
    const draft = createDefaultOnboardingFormData('2026-12-20');
    draft.requirements.requiredHours = 480;
    draft.academic.schoolName = 'My University';

    const saved = await saveOnboardingProgress(workspace.id, 2, draft, testDb);
    expect(saved.status).toBe('in_progress');
    expect(saved.currentStep).toBe(2);

    const bundle = await getWorkspaceOnboardingBundle(workspace.id, testDb);
    expect(bundle.state?.status).toBe('in_progress');
    expect(bundle.state?.currentStep).toBe(2);
    expect(bundle.state?.draft.requirements.requiredHours).toBe(480);
    expect(bundle.state?.draft.academic.schoolName).toBe('My University');
  });

  it('completes onboarding atomically and saves all records for the active workspace', async () => {
    const { workspace } = await createWorkspace({ name: 'Complete Test' }, testDb);
    const formData = buildValidOnboardingData();

    const completed = await completeOnboarding(workspace.id, formData, testDb);
    expect(completed.state?.status).toBe('completed');
    expect(completed.state?.completedAt).not.toBeNull();
    expect(completed.profile?.requirements.requiredHours).toBe(500);
    expect(completed.profile?.company.companyName).toBe('Acme Tech Corp');
    expect(completed.schedule?.schedule.scheduleType).toBe('fixed');

    const loaded = await getWorkspaceOnboardingBundle(workspace.id, testDb);
    expect(loaded.state?.status).toBe('completed');
    expect(loaded.profile?.academic.schoolName).toBe('State University');
    expect(loaded.schedule?.schedule.defaultTimeOut).toBe('17:00');
  });

  it('updates completed onboarding configuration while preserving workspace ID, key, and completedAt', async () => {
    const { workspace } = await createWorkspace({ name: 'Edit Test' }, testDb);
    const initial = await completeOnboarding(workspace.id, buildValidOnboardingData(), testDb);
    const originalCompletedAt = initial.state?.completedAt;

    const updatedData = buildValidOnboardingData();
    updatedData.requirements.requiredHours = 720;
    updatedData.schedule.scheduleType = 'flexible';
    updatedData.schedule.defaultTimeIn = '';
    updatedData.schedule.defaultTimeOut = '';

    const updated = await updateOjtConfiguration(workspace.id, updatedData, testDb);
    expect(updated.state?.status).toBe('completed');
    expect(updated.state?.completedAt).toBe(originalCompletedAt);
    expect(updated.profile?.requirements.requiredHours).toBe(720);
    expect(updated.schedule?.schedule.scheduleType).toBe('flexible');

    const wsAfter = await getActiveWorkspace(testDb);
    expect(wsAfter?.id).toBe(workspace.id);
    expect(wsAfter?.workspaceKey).toBe(workspace.workspaceKey);
  });

  it('never downgrades a completed onboarding state when saving draft progress', async () => {
    const { workspace } = await createWorkspace({ name: 'Status Lock Test' }, testDb);
    await completeOnboarding(workspace.id, buildValidOnboardingData(), testDb);

    const afterDraftSave = await saveOnboardingProgress(
      workspace.id,
      1,
      buildValidOnboardingData(),
      testDb,
    );
    expect(afterDraftSave.status).toBe('completed');
  });

  it('rejects incomplete or invalid onboarding submissions', async () => {
    const { workspace } = await createWorkspace({ name: 'Validation Test' }, testDb);
    const bad = createDefaultOnboardingFormData('2026-12-20');
    bad.requirements.requiredHours = 0;

    await expect(completeOnboarding(workspace.id, bad, testDb)).rejects.toThrow(
      OnboardingValidationError,
    );
  });

  it('validates dates, required fields, flexible schedules, and break deductions', () => {
    const reqErrs = validateRequirementsStep({
      requiredHours: 0,
      startDate: '2026-12-20',
      expectedCompletionDate: '2026-12-10',
      additionalRequirements: '',
    });
    expect(reqErrs['requirements.requiredHours']).toBeDefined();
    expect(reqErrs['requirements.expectedCompletionDate']).toBeDefined();

    const flexData = createDefaultOnboardingFormData('2026-12-20').schedule;
    flexData.scheduleType = 'flexible';
    flexData.defaultTimeIn = '';
    flexData.defaultTimeOut = '';
    expect(Object.keys(validateScheduleStep(flexData))).toHaveLength(0);

    const badBreakData = createDefaultOnboardingFormData('2026-12-20').schedule;
    badBreakData.defaultTimeIn = '08:00';
    badBreakData.defaultTimeOut = '09:00';
    badBreakData.defaultBreakMinutes = 90;
    badBreakData.deductBreak = true;
    expect(Object.keys(validateScheduleStep(badBreakData)).length).toBeGreaterThan(0);

    const academicErrs = validateAcademicStep({
      schoolName: '',
      collegeOrDepartment: '',
      courseProgram: '',
      yearLevel: '',
      academicYear: '2026-2027',
      semester: '',
      studentId: '',
      coordinatorName: '',
    });
    expect(academicErrs['academic.schoolName']).toBeDefined();
    expect(academicErrs['academic.studentId']).toBeUndefined();
    expect(academicErrs['academic.coordinatorName']).toBeUndefined();

    const companyErrs = validateCompanyStep({
      companyName: 'Acme',
      department: 'Eng',
      companyAddress: '123 Main St',
      internshipRole: 'Intern',
      supervisorName: 'Boss',
      supervisorPosition: 'Lead',
      supervisorContact: '',
      placementStartDate: '2026-12-20',
      placementEndDate: '2026-12-01',
    });
    expect(companyErrs['company.placementEndDate']).toBeDefined();
    expect(companyErrs['company.supervisorContact']).toBeUndefined();
  });
});
