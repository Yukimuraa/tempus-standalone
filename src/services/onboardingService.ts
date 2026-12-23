import { db, type TempusDatabase } from '../db/database';
import {
  DAYS_OF_WEEK,
  type AcademicInfoData,
  type CompanyPlacementData,
  type DayOfWeek,
  type DayScheduleConfig,
  type OjtProfileRecord,
  type OjtRequirementsData,
  type OnboardingFormData,
  type OnboardingStateRecord,
  type WorkingScheduleData,
  type WorkingScheduleRecord,
  type WorkspaceOnboardingBundle,
} from '../types/onboarding';
import { estimateOjtTimeline, evaluateDayShift } from './scheduleCalculations';
import { generateWorkspaceId } from './workspaceKey';
import { isValidWorkspace, WorkspaceNotFoundError } from './workspaceService';

export const DEFAULT_REQUIRED_HOURS = 600;
export const MAX_REQUIRED_HOURS = 10000;
export const TOTAL_ONBOARDING_STEPS = 5;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const YEAR_LEVEL_OPTIONS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
  'Graduate / Other',
];

export const SEMESTER_OPTIONS = [
  '1st Semester',
  '2nd Semester',
  'Midyear / Summer',
  '1st Term / Trimester',
  '2nd Term / Trimester',
  '3rd Term / Trimester',
];

export class OnboardingValidationError extends Error {
  fieldErrors: Record<string, string>;

  constructor(message: string, fieldErrors: Record<string, string>) {
    super(message);
    this.name = 'OnboardingValidationError';
    this.fieldErrors = fieldErrors;
  }
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value.trim())) {
    return false;
  }
  const trimmed = value.trim();
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
  );
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultAcademicYear(todayIso: string): string {
  const year = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
  const month = Number(todayIso.slice(5, 7)) || 1;
  return month >= 6 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function createDefaultDaySchedules(): Record<DayOfWeek, DayScheduleConfig> {
  const result = {} as Record<DayOfWeek, DayScheduleConfig>;
  for (const { key } of DAYS_OF_WEEK) {
    const isWeekday = key !== 'saturday' && key !== 'sunday';
    result[key] = {
      day: key,
      enabled: isWeekday,
      timeIn: '08:00',
      timeOut: '17:00',
      breakDurationMinutes: 60,
      deductBreak: true,
    };
  }
  return result;
}

export function createDefaultOnboardingFormData(
  todayIso: string = getTodayIsoDate(),
): OnboardingFormData {
  return {
    requirements: {
      requiredHours: DEFAULT_REQUIRED_HOURS,
      startDate: todayIso,
      expectedCompletionDate: '',
      additionalRequirements: '',
    },
    schedule: {
      scheduleType: 'fixed',
      defaultTimeIn: '08:00',
      defaultTimeOut: '17:00',
      defaultBreakMinutes: 60,
      deductBreak: true,
      useCustomDailySchedules: false,
      days: createDefaultDaySchedules(),
    },
    academic: {
      studentFullName: '',
      schoolName: '',
      collegeOrDepartment: '',
      courseProgram: '',
      yearLevel: '4th Year',
      academicYear: getDefaultAcademicYear(todayIso),
      semester: '2nd Semester',
      studentId: '',
      coordinatorName: '',
    },
    company: {
      companyName: '',
      department: '',
      companyAddress: '',
      internshipRole: '',
      supervisorName: '',
      supervisorPosition: '',
      supervisorContact: '',
      placementStartDate: todayIso,
      placementEndDate: '',
    },
  };
}

export function normalizeOnboardingFormData(data: OnboardingFormData): OnboardingFormData {
  const days = {} as Record<DayOfWeek, DayScheduleConfig>;
  for (const { key } of DAYS_OF_WEEK) {
    const entry = data.schedule.days[key];
    days[key] = {
      day: key,
      enabled: Boolean(entry?.enabled),
      timeIn: typeof entry?.timeIn === 'string' ? entry.timeIn.trim() : '08:00',
      timeOut: typeof entry?.timeOut === 'string' ? entry.timeOut.trim() : '17:00',
      breakDurationMinutes: Number.isFinite(Number(entry?.breakDurationMinutes))
        ? Number(entry.breakDurationMinutes)
        : 0,
      deductBreak: Boolean(entry?.deductBreak),
    };
  }

  return {
    requirements: {
      requiredHours: Number(data.requirements.requiredHours),
      startDate: data.requirements.startDate.trim(),
      expectedCompletionDate: data.requirements.expectedCompletionDate.trim(),
      additionalRequirements: data.requirements.additionalRequirements.trim(),
    },
    schedule: {
      scheduleType: data.schedule.scheduleType,
      defaultTimeIn: data.schedule.defaultTimeIn.trim(),
      defaultTimeOut: data.schedule.defaultTimeOut.trim(),
      defaultBreakMinutes: Number.isFinite(Number(data.schedule.defaultBreakMinutes))
        ? Number(data.schedule.defaultBreakMinutes)
        : 0,
      deductBreak: Boolean(data.schedule.deductBreak),
      useCustomDailySchedules: Boolean(data.schedule.useCustomDailySchedules),
      days,
    },
    academic: {
      studentFullName: (data.academic.studentFullName ?? '').trim(),
      schoolName: data.academic.schoolName.trim(),
      collegeOrDepartment: data.academic.collegeOrDepartment.trim(),
      courseProgram: data.academic.courseProgram.trim(),
      yearLevel: data.academic.yearLevel.trim(),
      academicYear: data.academic.academicYear.trim(),
      semester: data.academic.semester.trim(),
      studentId: data.academic.studentId.trim(),
      coordinatorName: data.academic.coordinatorName.trim(),
    },
    company: {
      companyName: data.company.companyName.trim(),
      department: data.company.department.trim(),
      companyAddress: data.company.companyAddress.trim(),
      internshipRole: data.company.internshipRole.trim(),
      supervisorName: data.company.supervisorName.trim(),
      supervisorPosition: data.company.supervisorPosition.trim(),
      supervisorContact: data.company.supervisorContact.trim(),
      placementStartDate: data.company.placementStartDate.trim(),
      placementEndDate: data.company.placementEndDate.trim(),
    },
  };
}

export function validateRequirementsStep(data: OjtRequirementsData): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!Number.isFinite(data.requiredHours) || data.requiredHours <= 0) {
    errors['requirements.requiredHours'] = 'Required OJT hours must be greater than 0.';
  } else if (data.requiredHours > MAX_REQUIRED_HOURS) {
    errors['requirements.requiredHours'] = `Required OJT hours must be ${MAX_REQUIRED_HOURS} or fewer.`;
  }

  if (!isValidIsoDate(data.startDate)) {
    errors['requirements.startDate'] = 'Please enter a valid OJT start date.';
  }

  // Expected completion date is now calculated automatically during onboarding.
  // If a legacy workspace or backup provides one, keep validating it cleanly.
  if (data.expectedCompletionDate.trim().length > 0) {
    if (!isValidIsoDate(data.expectedCompletionDate)) {
      errors['requirements.expectedCompletionDate'] =
        'Please enter a valid expected completion date.';
    } else if (isValidIsoDate(data.startDate) && data.expectedCompletionDate < data.startDate) {
      errors['requirements.expectedCompletionDate'] =
        'Expected completion date cannot be earlier than the start date.';
    }
  }

  return errors;
}

export function validateScheduleStep(data: WorkingScheduleData): Record<string, string> {
  const errors: Record<string, string> = {};

  if (data.scheduleType !== 'fixed' && data.scheduleType !== 'flexible') {
    errors['schedule.scheduleType'] = 'Please select Fixed or Flexible working schedule.';
    return errors;
  }

  const enabledDays = DAYS_OF_WEEK.filter(({ key }) => data.days[key]?.enabled);
  if (enabledDays.length === 0) {
    errors['schedule.days'] = 'Select at least one working day.';
  }

  if (data.scheduleType === 'flexible') {
    if (!Number.isFinite(data.defaultBreakMinutes) || data.defaultBreakMinutes < 0) {
      errors['schedule.defaultBreakMinutes'] = 'Break duration cannot be negative.';
    } else if (data.defaultBreakMinutes > 720) {
      errors['schedule.defaultBreakMinutes'] = 'Break duration must be 720 minutes or less.';
    }
    return errors;
  }

  // Fixed schedule validations
  if (!data.useCustomDailySchedules) {
    const evaluation = evaluateDayShift({
      enabled: true,
      timeIn: data.defaultTimeIn,
      timeOut: data.defaultTimeOut,
      breakDurationMinutes: data.defaultBreakMinutes,
      deductBreak: data.deductBreak,
    });

    if (!evaluation.isValid && evaluation.error) {
      if (evaluation.error.includes('Break')) {
        errors['schedule.defaultBreakMinutes'] = evaluation.error;
      } else if (evaluation.error.includes('time-in')) {
        errors['schedule.defaultTimeIn'] = evaluation.error;
      } else {
        errors['schedule.defaultTimeOut'] = evaluation.error;
      }
    }
  } else {
    for (const { key, label } of enabledDays) {
      const evaluation = evaluateDayShift(data.days[key]);
      if (!evaluation.isValid && evaluation.error) {
        errors[`schedule.days.${key}`] = `${label}: ${evaluation.error}`;
      }
    }
  }

  return errors;
}

export function validateAcademicStep(
  data: AcademicInfoData,
  options?: { requireStudentFullName?: boolean },
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (options?.requireStudentFullName && (data.studentFullName ?? '').trim().length < 2) {
    errors['academic.studentFullName'] = 'Please enter your full name (e.g., Juan Dela Cruz).';
  }
  if (data.schoolName.trim().length < 2) {
    errors['academic.schoolName'] = 'Please enter your school or university name.';
  }
  if (data.collegeOrDepartment.trim().length < 2) {
    errors['academic.collegeOrDepartment'] = 'Please enter your college or department.';
  }
  if (data.courseProgram.trim().length < 2) {
    errors['academic.courseProgram'] = 'Please enter your course or program.';
  }
  if (!data.yearLevel.trim()) {
    errors['academic.yearLevel'] = 'Please select or enter your year level.';
  }
  if (!data.academicYear.trim()) {
    errors['academic.academicYear'] = 'Please enter the academic year (e.g., 2026-2027).';
  } else {
    const yearRangeMatch = /^(\d{4})\s*-\s*(\d{4})$/.exec(data.academicYear.trim());
    if (yearRangeMatch) {
      const startYear = Number(yearRangeMatch[1]);
      const endYear = Number(yearRangeMatch[2]);
      if (endYear < startYear || endYear - startYear > 2) {
        errors['academic.academicYear'] =
          'Enter a valid academic year range (e.g., 2026-2027).';
      }
    }
  }
  if (!data.semester.trim()) {
    errors['academic.semester'] = 'Please select or enter the semester/term.';
  }

  return errors;
}

export function validateCompanyStep(data: CompanyPlacementData): Record<string, string> {
  const errors: Record<string, string> = {};

  if (data.companyName.trim().length < 2) {
    errors['company.companyName'] = 'Please enter the company or host organization name.';
  }
  if (data.department.trim().length < 2) {
    errors['company.department'] = 'Please enter your assigned department.';
  }
  if (data.companyAddress.trim().length < 4) {
    errors['company.companyAddress'] = 'Please enter the company address.';
  }
  if (data.internshipRole.trim().length < 2) {
    errors['company.internshipRole'] = 'Please enter your internship role or position.';
  }
  if (data.supervisorName.trim().length < 2) {
    errors['company.supervisorName'] = 'Please enter your supervisor’s name.';
  }
  if (data.supervisorPosition.trim().length < 2) {
    errors['company.supervisorPosition'] = 'Please enter your supervisor’s position.';
  }
  if (!isValidIsoDate(data.placementStartDate)) {
    errors['company.placementStartDate'] = 'Please enter a valid placement start date.';
  }
  if (data.placementEndDate.trim().length > 0) {
    if (!isValidIsoDate(data.placementEndDate)) {
      errors['company.placementEndDate'] = 'Please enter a valid placement end date.';
    } else if (
      isValidIsoDate(data.placementStartDate) &&
      data.placementEndDate < data.placementStartDate
    ) {
      errors['company.placementEndDate'] =
        'Placement end date cannot be earlier than the placement start date.';
    }
  }

  return errors;
}

export function validateOnboardingStep(
  step: number,
  data: OnboardingFormData,
): Record<string, string> {
  const normalized = normalizeOnboardingFormData(data);
  switch (step) {
    case 0:
      return validateRequirementsStep(normalized.requirements);
    case 1:
      return validateScheduleStep(normalized.schedule);
    case 2:
      return validateAcademicStep(normalized.academic);
    case 3:
      return validateCompanyStep(normalized.company);
    default:
      return {};
  }
}

export function validateAllOnboardingSteps(data: OnboardingFormData): {
  isValid: boolean;
  errors: Record<string, string>;
  firstInvalidStep: number | null;
} {
  const normalized = normalizeOnboardingFormData(data);
  const stepErrors = [
    validateRequirementsStep(normalized.requirements),
    validateScheduleStep(normalized.schedule),
    validateAcademicStep(normalized.academic),
    validateCompanyStep(normalized.company),
  ];

  const merged: Record<string, string> = {};
  let firstInvalidStep: number | null = null;

  stepErrors.forEach((errs, idx) => {
    const keys = Object.keys(errs);
    if (keys.length > 0 && firstInvalidStep === null) {
      firstInvalidStep = idx;
    }
    Object.assign(merged, errs);
  });

  return {
    isValid: Object.keys(merged).length === 0,
    errors: merged,
    firstInvalidStep,
  };
}

export function buildFormDataFromBundle(bundle: WorkspaceOnboardingBundle): OnboardingFormData {
  if (bundle.profile && bundle.schedule) {
    return normalizeOnboardingFormData({
      requirements: bundle.profile.requirements,
      schedule: bundle.schedule.schedule,
      academic: bundle.profile.academic,
      company: bundle.profile.company,
    });
  }
  if (bundle.state?.draft) {
    return bundle.state.draft;
  }
  return createDefaultOnboardingFormData();
}

/**
 * Reads all onboarding records associated with the given workspace in a single read transaction.
 */
export async function getWorkspaceOnboardingBundle(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<WorkspaceOnboardingBundle> {
  return database.transaction(
    'r',
    database.onboardingStates,
    database.ojtProfiles,
    database.workingSchedules,
    async () => {
      const [state, profile, schedule] = await Promise.all([
        database.onboardingStates.where('workspaceId').equals(workspaceId).first(),
        database.ojtProfiles.where('workspaceId').equals(workspaceId).first(),
        database.workingSchedules.where('workspaceId').equals(workspaceId).first(),
      ]);

      return {
        state: state ?? null,
        profile: profile ?? null,
        schedule: schedule ?? null,
      };
    },
  );
}

/**
 * Saves onboarding draft progress atomically so users can leave and resume seamlessly.
 * Never downgrades an already-completed onboarding state back to in_progress.
 */
export async function saveOnboardingProgress(
  workspaceId: string,
  currentStep: number,
  draft: OnboardingFormData,
  database: TempusDatabase = db,
): Promise<OnboardingStateRecord> {
  const clampedStep = Math.max(0, Math.min(TOTAL_ONBOARDING_STEPS - 1, Math.trunc(currentStep)));

  return database.transaction('rw', database.workspaces, database.onboardingStates, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Active workspace could not be found.');
    }

    const existing = await database.onboardingStates
      .where('workspaceId')
      .equals(workspaceId)
      .first();
    const now = new Date().toISOString();

    const record: OnboardingStateRecord = existing
      ? {
          ...existing,
          status: existing.status === 'completed' ? 'completed' : 'in_progress',
          currentStep: clampedStep,
          draft,
          updatedAt: now,
        }
      : {
          id: generateWorkspaceId(),
          workspaceId,
          status: 'in_progress',
          currentStep: clampedStep,
          draft,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        };

    await database.onboardingStates.put(record);
    return record;
  });
}

/**
 * Validates all onboarding steps and saves the profile, schedule, and completion state
 * inside a single atomic IndexedDB transaction.
 */
export async function completeOnboarding(
  workspaceId: string,
  rawFormData: OnboardingFormData,
  database: TempusDatabase = db,
): Promise<WorkspaceOnboardingBundle> {
  const normalized = normalizeOnboardingFormData(rawFormData);
  // Automatically store estimated completion date when not already provided
  if (!normalized.requirements.expectedCompletionDate) {
    const estimate = estimateOjtTimeline(
      normalized.requirements.requiredHours,
      normalized.requirements.startDate,
      normalized.schedule,
    );
    if (estimate.status === 'ready' && estimate.estimatedCompletionDateIso) {
      normalized.requirements.expectedCompletionDate = estimate.estimatedCompletionDateIso;
    }
  }
  const validation = validateAllOnboardingSteps(normalized);

  if (!validation.isValid) {
    throw new OnboardingValidationError(
      'Please review and fix the highlighted onboarding fields before finishing.',
      validation.errors,
    );
  }

  return database.transaction(
    'rw',
    database.workspaces,
    database.ojtProfiles,
    database.workingSchedules,
    database.onboardingStates,
    async () => {
      const workspace = await database.workspaces.get(workspaceId);
      if (!workspace || !isValidWorkspace(workspace)) {
        throw new WorkspaceNotFoundError('Active workspace could not be found.');
      }

      const [existingProfile, existingSchedule, existingState] = await Promise.all([
        database.ojtProfiles.where('workspaceId').equals(workspaceId).first(),
        database.workingSchedules.where('workspaceId').equals(workspaceId).first(),
        database.onboardingStates.where('workspaceId').equals(workspaceId).first(),
      ]);

      const now = new Date().toISOString();

      const profile: OjtProfileRecord = {
        id: existingProfile ? existingProfile.id : generateWorkspaceId(),
        workspaceId,
        requirements: normalized.requirements,
        academic: normalized.academic,
        company: normalized.company,
        createdAt: existingProfile ? existingProfile.createdAt : now,
        updatedAt: now,
      };

      const schedule: WorkingScheduleRecord = {
        id: existingSchedule ? existingSchedule.id : generateWorkspaceId(),
        workspaceId,
        schedule: normalized.schedule,
        createdAt: existingSchedule ? existingSchedule.createdAt : now,
        updatedAt: now,
      };

      const state: OnboardingStateRecord = {
        id: existingState ? existingState.id : generateWorkspaceId(),
        workspaceId,
        status: 'completed',
        currentStep: TOTAL_ONBOARDING_STEPS - 1,
        draft: normalized,
        completedAt: existingState?.completedAt ?? now,
        createdAt: existingState ? existingState.createdAt : now,
        updatedAt: now,
      };

      await database.ojtProfiles.put(profile);
      await database.workingSchedules.put(schedule);
      await database.onboardingStates.put(state);

      return { state, profile, schedule };
    },
  );
}

/**
 * Updates existing OJT requirements, schedule, academic, and company details
 * while preserving the workspace ID, key, preferences, and original completedAt timestamp.
 */
export async function updateOjtConfiguration(
  workspaceId: string,
  rawFormData: OnboardingFormData,
  database: TempusDatabase = db,
): Promise<WorkspaceOnboardingBundle> {
  return completeOnboarding(workspaceId, rawFormData, database);
}
