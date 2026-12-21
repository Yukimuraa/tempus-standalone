import type { TempusBackupAttendance } from './attendance';
import type { TempusBackupCalendar } from './calendar';
import type { TempusBackupDttr } from './dttr';
import type { TempusBackupJournal } from './journal';
import type { TempusBackupOnboarding } from './onboarding';
import type { TempusBackupReminders } from './reminders';
import type { ThemePreference } from './theme';

export interface WorkspaceRecord {
  id: string;
  workspaceKey: string;
  name: string;
  avatarDataUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  isActive: boolean;
}

export interface AppPreferencesRecord {
  id: string;
  workspaceId: string;
  themePreference: ThemePreference;
  timePickerSoundEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupWorkspace {
  id: string;
  workspaceKey: string;
  name: string;
  avatarDataUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface TempusBackupPreferences {
  themePreference: ThemePreference;
  timePickerSoundEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupExtensions {
  onboarding?: TempusBackupOnboarding;
  attendance?: TempusBackupAttendance;
  dttr?: TempusBackupDttr;
  calendar?: TempusBackupCalendar;
  journal?: TempusBackupJournal;
  reminders?: TempusBackupReminders;
  [key: string]: unknown;
}

export interface TempusBackupPayload {
  app: 'tempus-standalone';
  backupFormatVersion: 1;
  exportedAt: string;
  workspace: TempusBackupWorkspace;
  preferences: TempusBackupPreferences;
  extensions?: TempusBackupExtensions;
}
