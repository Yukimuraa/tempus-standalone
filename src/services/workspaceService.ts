import { CURRENT_WORKSPACE_SCHEMA_VERSION, db, type TempusDatabase } from '../db/database';
import type { ThemePreference } from '../types/theme';
import type { AppPreferencesRecord, WorkspaceRecord } from '../types/workspace';
import { isValidAvatarDataUrl } from './avatarService';
import {
  generateWorkspaceId,
  generateWorkspaceKey,
  isValidWorkspaceKey,
  normalizeWorkspaceKey,
} from './workspaceKey';

export const DEFAULT_WORKSPACE_NAME = 'My Tempus Workspace';
export const MIN_WORKSPACE_NAME_LENGTH = 2;
export const MAX_WORKSPACE_NAME_LENGTH = 80;

export class WorkspaceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceValidationError';
  }
}

export class DuplicateWorkspaceError extends Error {
  constructor(message: string = 'An active workspace already exists on this device.') {
    super(message);
    this.name = 'DuplicateWorkspaceError';
  }
}

export class WorkspaceNotFoundError extends Error {
  constructor(message: string = 'Workspace not found in local storage.') {
    super(message);
    this.name = 'WorkspaceNotFoundError';
  }
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function validateWorkspaceName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (trimmed.length < MIN_WORKSPACE_NAME_LENGTH) {
    throw new WorkspaceValidationError(
      `Workspace name must be at least ${MIN_WORKSPACE_NAME_LENGTH} characters.`,
    );
  }
  if (trimmed.length > MAX_WORKSPACE_NAME_LENGTH) {
    throw new WorkspaceValidationError(
      `Workspace name must be ${MAX_WORKSPACE_NAME_LENGTH} characters or fewer.`,
    );
  }
  return trimmed;
}

export function isValidWorkspace(record: unknown): record is WorkspaceRecord {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as Partial<WorkspaceRecord>;

  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    isValidWorkspaceKey(candidate.workspaceKey) &&
    typeof candidate.name === 'string' &&
    candidate.name.trim().length >= MIN_WORKSPACE_NAME_LENGTH &&
    isValidIsoTimestamp(candidate.createdAt) &&
    isValidIsoTimestamp(candidate.updatedAt) &&
    typeof candidate.schemaVersion === 'number' &&
    Number.isFinite(candidate.schemaVersion) &&
    candidate.schemaVersion >= 1 &&
    typeof candidate.isActive === 'boolean'
  );
}

export function isValidPreferences(record: unknown): record is AppPreferencesRecord {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as Partial<AppPreferencesRecord>;

  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    typeof candidate.workspaceId === 'string' &&
    candidate.workspaceId.trim().length > 0 &&
    isValidThemePreference(candidate.themePreference) &&
    isValidIsoTimestamp(candidate.createdAt) &&
    isValidIsoTimestamp(candidate.updatedAt)
  );
}

/**
 * Opens the local IndexedDB database and runs safe schema upgrades if needed.
 * Never deletes or resets existing workspace data.
 */
export async function initializeDatabase(database: TempusDatabase = db): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    throw new Error(
      'IndexedDB is not available in this browser. Tempus requires local browser storage to keep your workspace offline.',
    );
  }

  try {
    if (!database.isOpen()) {
      await database.open();
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown storage error';
    throw new Error(`Unable to open local Tempus database: ${detail}`);
  }
}

export async function getAllWorkspaces(database: TempusDatabase = db): Promise<WorkspaceRecord[]> {
  try {
    const records = await database.workspaces.toArray();
    return records.filter(isValidWorkspace);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Failed to read workspace records';
    throw new Error(`Unable to inspect local workspace data: ${detail}`);
  }
}

/**
 * Returns the most recently updated valid active workspace, or null if none exists.
 * Strictly read-only: never overwrites, mutates, or removes stored records.
 */
export async function getActiveWorkspace(
  database: TempusDatabase = db,
): Promise<WorkspaceRecord | null> {
  try {
    const all = await database.workspaces.toArray();
    const active = all.filter((record): record is WorkspaceRecord => {
      return isValidWorkspace(record) && record.isActive === true;
    });

    if (active.length === 0) {
      return null;
    }

    active.sort((a, b) => {
      const timeA = Date.parse(a.updatedAt) || Date.parse(a.createdAt) || 0;
      const timeB = Date.parse(b.updatedAt) || Date.parse(b.createdAt) || 0;
      return timeB - timeA;
    });

    return active[0];
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Failed to read workspace records';
    throw new Error(`Unable to inspect local workspace data: ${detail}`);
  }
}

export async function getWorkspacePreferences(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<AppPreferencesRecord | null> {
  try {
    const record = await database.appPreferences.where('workspaceId').equals(workspaceId).first();
    return isValidPreferences(record) ? record : null;
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Failed to read preferences';
    throw new Error(`Unable to read workspace preferences: ${detail}`);
  }
}

export interface CreateWorkspaceInput {
  name?: string;
  workspaceKey?: string;
  themePreference?: ThemePreference;
}

export interface WorkspaceWithPreferences {
  workspace: WorkspaceRecord;
  preferences: AppPreferencesRecord;
}

/**
 * Creates a new local workspace and its preferences record inside a single
 * atomic IndexedDB transaction. Prevents creating multiple active workspaces.
 */
export async function createWorkspace(
  input: CreateWorkspaceInput = {},
  database: TempusDatabase = db,
): Promise<WorkspaceWithPreferences> {
  const name = validateWorkspaceName(input.name ?? DEFAULT_WORKSPACE_NAME);
  const workspaceKey = input.workspaceKey
    ? normalizeWorkspaceKey(input.workspaceKey)
    : generateWorkspaceKey();

  if (!isValidWorkspaceKey(workspaceKey)) {
    throw new WorkspaceValidationError('Workspace key format is invalid.');
  }

  const themePreference: ThemePreference = isValidThemePreference(input.themePreference)
    ? input.themePreference
    : 'system';

  const now = new Date().toISOString();
  const workspace: WorkspaceRecord = {
    id: generateWorkspaceId(),
    workspaceKey,
    name,
    createdAt: now,
    updatedAt: now,
    schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
    isActive: true,
  };

  const preferences: AppPreferencesRecord = {
    id: generateWorkspaceId(),
    workspaceId: workspace.id,
    themePreference,
    createdAt: now,
    updatedAt: now,
  };

  await database.transaction('rw', database.workspaces, database.appPreferences, async () => {
    const existing = await database.workspaces.toArray();
    const hasActive = existing.some((record) => isValidWorkspace(record) && record.isActive);
    if (hasActive) {
      throw new DuplicateWorkspaceError(
        'An active workspace already exists on this device. Tempus does not overwrite existing workspaces.',
      );
    }

    const keyConflict = await database.workspaces
      .where('workspaceKey')
      .equals(workspaceKey)
      .first();
    if (keyConflict) {
      throw new DuplicateWorkspaceError(
        'That workspace key is already in use. Please generate a new key and try again.',
      );
    }

    await database.workspaces.add(workspace);
    await database.appPreferences.add(preferences);
  });

  return { workspace, preferences };
}

/**
 * Renames an existing workspace without modifying its unique id or workspaceKey.
 */
export async function renameWorkspace(
  workspaceId: string,
  newName: string,
  database: TempusDatabase = db,
): Promise<WorkspaceRecord> {
  const validatedName = validateWorkspaceName(newName);

  return database.transaction('rw', database.workspaces, async () => {
    const existing = await database.workspaces.get(workspaceId);
    if (!existing || !isValidWorkspace(existing)) {
      throw new WorkspaceNotFoundError('Active workspace could not be found in local storage.');
    }

    const updated: WorkspaceRecord = {
      ...existing,
      name: validatedName,
      updatedAt: new Date().toISOString(),
    };

    await database.workspaces.put(updated);
    return updated;
  });
}

/**
 * Updates or creates the themePreference entry for a workspace in appPreferences.
 */
export async function updateWorkspaceThemePreference(
  workspaceId: string,
  themePreference: ThemePreference,
  database: TempusDatabase = db,
): Promise<AppPreferencesRecord> {
  if (!isValidThemePreference(themePreference)) {
    throw new WorkspaceValidationError('Invalid theme preference value.');
  }

  return database.transaction('rw', database.workspaces, database.appPreferences, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Workspace not found for preference update.');
    }

    const now = new Date().toISOString();
    const existing = await database.appPreferences.where('workspaceId').equals(workspaceId).first();

    const next: AppPreferencesRecord = existing
      ? {
          ...existing,
          themePreference,
          updatedAt: now,
        }
      : {
          id: generateWorkspaceId(),
          workspaceId,
          themePreference,
          createdAt: now,
          updatedAt: now,
        };

    await database.appPreferences.put(next);
    return next;
  });
}

/**
 * Updates or creates the timePickerSoundEnabled preference for a workspace in appPreferences.
 */
export async function updateWorkspaceTimePickerSound(
  workspaceId: string,
  enabled: boolean,
  database: TempusDatabase = db,
): Promise<AppPreferencesRecord> {
  return database.transaction('rw', database.workspaces, database.appPreferences, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Workspace not found for preference update.');
    }

    const now = new Date().toISOString();
    const existing = await database.appPreferences.where('workspaceId').equals(workspaceId).first();

    const next: AppPreferencesRecord = existing
      ? {
          ...existing,
          timePickerSoundEnabled: enabled,
          updatedAt: now,
        }
      : {
          id: generateWorkspaceId(),
          workspaceId,
          themePreference: 'system',
          timePickerSoundEnabled: enabled,
          createdAt: now,
          updatedAt: now,
        };

    await database.appPreferences.put(next);
    return next;
  });
}

/**
 * Persists or clears the workspace's local profile picture (avatarDataUrl).
 * Uses a non-indexed optional property on the existing workspaces store (no migration needed).
 */
export async function updateWorkspaceAvatar(
  workspaceId: string,
  avatarDataUrl: string | null,
  database: TempusDatabase = db,
): Promise<WorkspaceRecord> {
  if (avatarDataUrl !== null && !isValidAvatarDataUrl(avatarDataUrl)) {
    throw new WorkspaceValidationError('Invalid profile picture format.');
  }

  return database.transaction('rw', database.workspaces, async () => {
    const existing = await database.workspaces.get(workspaceId);
    if (!existing || !isValidWorkspace(existing)) {
      throw new WorkspaceNotFoundError('Workspace not found for profile picture update.');
    }

    const updated: WorkspaceRecord = {
      ...existing,
      avatarDataUrl,
      updatedAt: new Date().toISOString(),
    };

    await database.workspaces.put(updated);
    return updated;
  });
}
