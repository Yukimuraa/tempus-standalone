import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TempusDatabase } from '../db/database';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import { deriveOfficialScheduleSlots } from '../services/dttrAutoPopulate';
import { calculateDttrRangeSummary, resolveDttrFieldValue } from '../services/dttrFields';
import {
  completeOnboarding,
  createDefaultOnboardingFormData,
  getWorkspaceOnboardingBundle,
  validateAcademicStep,
} from '../services/onboardingService';
import { createWorkspace } from '../services/workspaceService';

describe('Onboarding Student Full Name & Official Working Schedule DTTR Integration', () => {
  let db: TempusDatabase;

  beforeEach(() => {
    db = new TempusDatabase(`tempus-onb-dttr-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    if (db.isOpen()) db.close();
    await Dexie.delete(db.name);
  });

  it('requires Student Full Name for new onboarding and preserves backward compatibility', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const academic = {
      ...defaults.academic,
      studentFullName: '',
      schoolName: 'State University',
      collegeOrDepartment: 'CCS',
      courseProgram: 'BSIT',
    };

    const strictErrors = validateAcademicStep(academic, { requireStudentFullName: true });
    expect(strictErrors['academic.studentFullName']).toBeTruthy();

    const compatErrors = validateAcademicStep(academic);
    expect(compatErrors['academic.studentFullName']).toBeUndefined();

    const validErrors = validateAcademicStep(
      { ...academic, studentFullName: 'Juan Dela Cruz' },
      { requireStudentFullName: true },
    );
    expect(Object.keys(validErrors)).toHaveLength(0);
  });

  it('derives official AM/PM schedule slots from fixed onboarding schedule only', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-20');
    const fixedSlots = deriveOfficialScheduleSlots(defaults.schedule);
    expect(fixedSlots.isConfigured).toBe(true);
    expect(fixedSlots.amArrival).toBe('8:00 AM');
    expect(fixedSlots.amDeparture).toBe('12:00 PM');
    expect(fixedSlots.pmArrival).toBe('1:00 PM');
    expect(fixedSlots.pmDeparture).toBe('5:00 PM');

    const flexibleSlots = deriveOfficialScheduleSlots({
      ...defaults.schedule,
      scheduleType: 'flexible',
    });
    expect(flexibleSlots.isConfigured).toBe(false);
    expect(flexibleSlots.amArrival).toBe('');
    expect(flexibleSlots.pmDeparture).toBe('');

    const missingSlots = deriveOfficialScheduleSlots(null);
    expect(missingSlots.isConfigured).toBe(false);
  });

  it('persists Student Full Name in IndexedDB, resolves it in DTTR fields, and preserves backup compatibility', async () => {
    const { workspace } = await createWorkspace({ name: 'Full Name WS' }, db);
    const data = createDefaultOnboardingFormData('2026-12-20');
    data.requirements.expectedCompletionDate = '2027-04-30';
    data.academic.studentFullName = 'Juan Dela Cruz';
    data.academic.schoolName = 'State University';
    data.academic.collegeOrDepartment = 'CCS';
    data.academic.courseProgram = 'BSIT';
    data.company.companyName = 'Acme Corp';
    data.company.department = 'Engineering';
    data.company.companyAddress = '123 Main St';
    data.company.internshipRole = 'Intern';
    data.company.supervisorName = 'Maria Santos';
    data.company.supervisorPosition = 'Lead';

    const bundle = await completeOnboarding(workspace.id, data, db);
    expect(bundle.profile?.academic.studentFullName).toBe('Juan Dela Cruz');

    const summary = calculateDttrRangeSummary([], '2026-12-01', '2026-12-31');
    const resolved = resolveDttrFieldValue(
      'student.name',
      { profile: bundle.profile, allRecords: [], dateFrom: '2026-12-01', dateTo: '2026-12-31' },
      summary,
    );
    expect(resolved).toBe('Juan Dela Cruz');

    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.extensions?.onboarding?.profile?.academic.studentFullName).toBe(
      'Juan Dela Cruz',
    );

    // Restore into a fresh DB
    const db2 = new TempusDatabase(`tempus-onb-dttr-restore-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      const restored = await getWorkspaceOnboardingBundle(workspace.id, db2);
      expect(restored.profile?.academic.studentFullName).toBe('Juan Dela Cruz');
    } finally {
      if (db2.isOpen()) db2.close();
      await Dexie.delete(db2.name);
    }

    // Older backup lacking studentFullName must still restore cleanly
    const legacyPayload = structuredClone(exported.payload);
    if (legacyPayload.extensions?.onboarding?.profile) {
      delete legacyPayload.extensions.onboarding.profile.academic.studentFullName;
    }
    const db3 = new TempusDatabase(`tempus-onb-dttr-legacy-${crypto.randomUUID()}`);
    try {
      await restoreWorkspaceBackup(legacyPayload, { allowReplaceExisting: true }, db3);
      const restoredLegacy = await getWorkspaceOnboardingBundle(workspace.id, db3);
      expect(restoredLegacy.profile?.academic.studentFullName).toBeUndefined();
      expect(restoredLegacy.profile?.academic.schoolName).toBe('State University');
    } finally {
      if (db3.isOpen()) db3.close();
      await Dexie.delete(db3.name);
    }
  });
});
