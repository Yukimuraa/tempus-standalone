export type DayOfWeek =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface DayOption {
  key: DayOfWeek;
  label: string;
  shortLabel: string;
}

export const DAYS_OF_WEEK: DayOption[] = [
  { key: 'monday', label: 'Monday', shortLabel: 'Mon' },
  { key: 'tuesday', label: 'Tuesday', shortLabel: 'Tue' },
  { key: 'wednesday', label: 'Wednesday', shortLabel: 'Wed' },
  { key: 'thursday', label: 'Thursday', shortLabel: 'Thu' },
  { key: 'friday', label: 'Friday', shortLabel: 'Fri' },
  { key: 'saturday', label: 'Saturday', shortLabel: 'Sat' },
  { key: 'sunday', label: 'Sunday', shortLabel: 'Sun' },
];

export type ScheduleType = 'fixed' | 'flexible';

export interface DayScheduleConfig {
  day: DayOfWeek;
  enabled: boolean;
  timeIn: string;
  timeOut: string;
  breakDurationMinutes: number;
  deductBreak: boolean;
}

export interface OjtRequirementsData {
  requiredHours: number;
  startDate: string;
  expectedCompletionDate: string;
  additionalRequirements: string;
}

export interface WorkingScheduleData {
  scheduleType: ScheduleType;
  defaultTimeIn: string;
  defaultTimeOut: string;
  defaultBreakMinutes: number;
  deductBreak: boolean;
  useCustomDailySchedules: boolean;
  days: Record<DayOfWeek, DayScheduleConfig>;
}

export interface AcademicInfoData {
  studentFullName?: string;
  schoolName: string;
  collegeOrDepartment: string;
  courseProgram: string;
  yearLevel: string;
  academicYear: string;
  semester: string;
  studentId: string;
  coordinatorName: string;
}

export interface CompanyPlacementData {
  companyName: string;
  department: string;
  companyAddress: string;
  internshipRole: string;
  supervisorName: string;
  supervisorPosition: string;
  supervisorContact: string;
  placementStartDate: string;
  placementEndDate: string;
}

export interface OnboardingFormData {
  requirements: OjtRequirementsData;
  schedule: WorkingScheduleData;
  academic: AcademicInfoData;
  company: CompanyPlacementData;
}

export type OnboardingCompletionStatus = 'not_started' | 'in_progress' | 'completed';

export interface OjtProfileRecord {
  id: string;
  workspaceId: string;
  requirements: OjtRequirementsData;
  academic: AcademicInfoData;
  company: CompanyPlacementData;
  createdAt: string;
  updatedAt: string;
}

export interface WorkingScheduleRecord {
  id: string;
  workspaceId: string;
  schedule: WorkingScheduleData;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingStateRecord {
  id: string;
  workspaceId: string;
  status: OnboardingCompletionStatus;
  currentStep: number;
  draft: OnboardingFormData;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceOnboardingBundle {
  state: OnboardingStateRecord | null;
  profile: OjtProfileRecord | null;
  schedule: WorkingScheduleRecord | null;
}

export interface TempusBackupOnboarding {
  status: OnboardingCompletionStatus;
  currentStep: number;
  completedAt: string | null;
  profile: Omit<OjtProfileRecord, 'id' | 'workspaceId'> | null;
  schedule: Omit<WorkingScheduleRecord, 'id' | 'workspaceId'> | null;
  draft?: OnboardingFormData;
}
