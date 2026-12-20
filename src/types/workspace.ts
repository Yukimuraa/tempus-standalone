import type { ThemePreference } from './theme';

export interface WorkspaceRecord {
  id: string;
  workspaceKey: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  isActive: boolean;
}

export interface AppPreferencesRecord {
  id: string;
  workspaceId: string;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupWorkspace {
  id: string;
  workspaceKey: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface TempusBackupPreferences {
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupPayload {
  app: 'tempus-standalone';
  backupFormatVersion: 1;
  exportedAt: string;
  workspace: TempusBackupWorkspace;
  preferences: TempusBackupPreferences;
  extensions?: Record<string, unknown>;
}
