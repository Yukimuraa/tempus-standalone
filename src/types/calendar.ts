export type HolidayCategory =
  | 'regular_holiday'
  | 'special_non_working'
  | 'company_holiday'
  | 'school_holiday'
  | 'personal_day_off'
  | 'other';

export type HolidaySource = 'ph_suggestion' | 'custom';

export interface CalendarHolidayRecord {
  id: string;
  workspaceId: string;
  date: string; // YYYY-MM-DD (local)
  name: string;
  category: HolidayCategory;
  source: HolidaySource;
  isConfirmed: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PhilippineHolidaySuggestion {
  date: string; // YYYY-MM-DD
  name: string;
  category: 'regular_holiday' | 'special_non_working';
  isProvisional: boolean;
  note?: string;
}

export type CalendarDayStatus =
  | 'logged'
  | 'incomplete'
  | 'scheduled'
  | 'holiday'
  | 'day_off'
  | 'no_activity';

export interface TempusBackupCalendarHoliday {
  id: string;
  date: string;
  name: string;
  category: HolidayCategory;
  source: HolidaySource;
  isConfirmed: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupCalendar {
  holidays: TempusBackupCalendarHoliday[];
}

export const HOLIDAY_CATEGORY_LABELS: Record<HolidayCategory, string> = {
  regular_holiday: 'Regular Holiday',
  special_non_working: 'Special Non-Working Day',
  company_holiday: 'Company Holiday',
  school_holiday: 'School Holiday',
  personal_day_off: 'Personal Day Off',
  other: 'Other Non-Working Day',
};
