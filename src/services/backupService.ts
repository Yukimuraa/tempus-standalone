import { CURRENT_WORKSPACE_SCHEMA_VERSION, db, type TempusDatabase } from '../db/database';
import type { ThemePreference } from '../types/theme';
import type {
  AppPreferencesRecord,
  TempusBackupPayload,
  WorkspaceRecord,
} from '../types/workspace';
import { generateWorkspaceId, isValidWorkspaceKey, normalizeWorkspaceKey } from './workspaceKey';
import {
  isValidPreferences,
  isValidWorkspace,
  validateWorkspaceName,
  WorkspaceNotFoundError,
} from './workspaceService';

export const BACKUP_APP_ID = 'tempus-standalone';
export const CURRENT_BACKUP_FORMAT_VERSION = 1;

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

export class ExistingWorkspaceConflictError extends Error {
  existingWorkspace: WorkspaceRecord;

  constructor(existingWorkspace: WorkspaceRecord) {
    super(
      `An active workspace ("${existingWorkspace.name}") already exists on this device. Explicit confirmation is required before replacing it.`,
    );
    this.name = 'ExistingWorkspaceConflictError';
    this.existingWorkspace = existingWorkspace;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDateString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function validateBackupPayload(raw: unknown): TempusBackupPayload {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('Backup file must contain a valid JSON object.');
  }

  if (raw.app !== BACKUP_APP_ID) {
    throw new BackupValidationError(
      'This file is not a recognized Tempus Standalone backup.',
    );
  }

  if (raw.backupFormatVersion !== CURRENT_BACKUP_FORMAT_VERSION) {
    throw new BackupValidationError(
      `Unsupported backup format version (${String(raw.backupFormatVersion)}). Expected version ${CURRENT_BACKUP_FORMAT_VERSION}.`,
    );
  }

  if (!isIsoDateString(raw.exportedAt)) {
    throw new BackupValidationError('Backup is missing a valid export timestamp.');
  }

  if (!isPlainObject(raw.workspace)) {
    throw new BackupValidationError('Backup is missing workspace information.');
  }

  const ws = raw.workspace;
  if (typeof ws.id !== 'string' || ws.id.trim().length === 0) {
    throw new BackupValidationError('Backup workspace is missing a valid ID.');
  }

  if (!isValidWorkspaceKey(ws.workspaceKey)) {
    throw new BackupValidationError('Backup workspace key has an invalid format.');
  }

  if (typeof ws.name !== 'string') {
    throw new BackupValidationError('Backup workspace is missing a valid name.');
  }

  let validatedName: string;
  try {
    validatedName = validateWorkspaceName(ws.name);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid workspace name.';
    throw new BackupValidationError(`Backup workspace name is invalid: ${message}`);
  }

  if (!isIsoDateString(ws.createdAt) || !isIsoDateString(ws.updatedAt)) {
    throw new BackupValidationError('Backup workspace has invalid creation or update dates.');
  }

  if (
    typeof ws.schemaVersion !== 'number' ||
    !Number.isInteger(ws.schemaVersion) ||
    ws.schemaVersion < 1
  ) {
    throw new BackupValidationError('Backup workspace has an invalid schema version.');
  }

  if (!isPlainObject(raw.preferences)) {
    throw new BackupValidationError('Backup is missing workspace preferences.');
  }

  const prefs = raw.preferences;
  if (!isThemePreference(prefs.themePreference)) {
    throw new BackupValidationError('Backup contains an unsupported theme preference.');
  }

  if (!isIsoDateString(prefs.createdAt) || !isIsoDateString(prefs.updatedAt)) {
    throw new BackupValidationError('Backup preferences contain invalid timestamps.');
  }

  let extensions: Record<string, unknown> | undefined;
  if (raw.extensions !== undefined) {
    if (!isPlainObject(raw.extensions)) {
      throw new BackupValidationError('Backup extensions section must be a JSON object.');
    }
    extensions = raw.extensions;
  }

  return {
    app: BACKUP_APP_ID,
    backupFormatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    exportedAt: raw.exportedAt,
    workspace: {
      id: ws.id.trim(),
      workspaceKey: normalizeWorkspaceKey(ws.workspaceKey),
      name: validatedName,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
      schemaVersion: ws.schemaVersion,
    },
    preferences: {
      themePreference: prefs.themePreference,
      createdAt: prefs.createdAt,
      updatedAt: prefs.updatedAt,
    },
    ...(extensions ? { extensions } : {}),
  };
}

export function parseBackupJson(jsonText: string): TempusBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new BackupValidationError(
      'Unable to read backup file. Please select a valid, uncorrupted JSON backup file.',
    );
  }
  return validateBackupPayload(parsed);
}

export function createBackupFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `tempus-backup-${year}-${month}-${day}.json`;
}

export interface ExportBackupResult {
  payload: TempusBackupPayload;
  json: string;
  filename: string;
}

export async function exportWorkspaceBackup(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<ExportBackupResult> {
  const result = await database.transaction('r', database.workspaces, database.appPreferences, async () => {
    const workspace = await database.workspaces.get(workspaceId);
    if (!workspace || !isValidWorkspace(workspace)) {
      throw new WorkspaceNotFoundError('Active workspace could not be found to export.');
    }

    const prefs = await database.appPreferences.where('workspaceId').equals(workspaceId).first();
    const validPrefs = isValidPreferences(prefs) ? prefs : null;
    const now = new Date().toISOString();

    const payload: TempusBackupPayload = {
      app: BACKUP_APP_ID,
      backupFormatVersion: CURRENT_BACKUP_FORMAT_VERSION,
      exportedAt: now,
      workspace: {
        id: workspace.id,
        workspaceKey: workspace.workspaceKey,
        name: workspace.name,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
        schemaVersion: workspace.schemaVersion,
      },
      preferences: validPrefs
        ? {
            themePreference: validPrefs.themePreference,
            createdAt: validPrefs.createdAt,
            updatedAt: validPrefs.updatedAt,
          }
        : {
            themePreference: 'system',
            createdAt: workspace.createdAt,
            updatedAt: now,
          },
      extensions: {},
    };

    return validateBackupPayload(payload);
  });

  return {
    payload: result,
    json: JSON.stringify(result, null, 2),
    filename: createBackupFilename(),
  };
}

export function downloadBackupFile(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export interface RestoreBackupOptions {
  allowReplaceExisting: boolean;
}

export interface RestoreBackupResult {
  workspace: WorkspaceRecord;
  preferences: AppPreferencesRecord;
  replacedExisting: boolean;
}

/**
 * Restores a validated backup payload atomically inside an IndexedDB transaction.
 * Refuses to overwrite an existing active workspace unless explicitly confirmed.
 * Previous active workspaces are archived (isActive = false) rather than silently deleted.
 */
export async function restoreWorkspaceBackup(
  payload: TempusBackupPayload,
  options: RestoreBackupOptions,
  database: TempusDatabase = db,
): Promise<RestoreBackupResult> {
  const validated = validateBackupPayload(payload);

  return database.transaction('rw', database.workspaces, database.appPreferences, async () => {
    const allWorkspaces = await database.workspaces.toArray();
    const activeWorkspaces = allWorkspaces.filter(
      (record) => isValidWorkspace(record) && record.isActive,
    );

    if (activeWorkspaces.length > 0 && !options.allowReplaceExisting) {
      throw new ExistingWorkspaceConflictError(activeWorkspaces[0]);
    }

    const now = new Date().toISOString();
    let replacedExisting = false;

    // Deactivate existing active workspaces (preserve them as archived unless replaced by same ID/key)
    for (const existing of activeWorkspaces) {
      replacedExisting = true;
      await database.workspaces.put({
        ...existing,
        isActive: false,
        updatedAt: now,
      });
    }

    // Handle unique workspaceKey conflict cleanly if an older archived workspace holds the same key
    const sameKeyRecord = await database.workspaces
      .where('workspaceKey')
      .equals(validated.workspace.workspaceKey)
      .first();

    let targetWorkspaceId = validated.workspace.id;
    if (sameKeyRecord && sameKeyRecord.id !== targetWorkspaceId) {
      if (!options.allowReplaceExisting) {
        throw new ExistingWorkspaceConflictError(sameKeyRecord);
      }
      await database.workspaces.delete(sameKeyRecord.id);
      const oldPrefs = await database.appPreferences
        .where('workspaceId')
        .equals(sameKeyRecord.id)
        .first();
      if (oldPrefs) {
        await database.appPreferences.delete(oldPrefs.id);
      }
    }

    const restoredWorkspace: WorkspaceRecord = {
      id: targetWorkspaceId,
      workspaceKey: validated.workspace.workspaceKey,
      name: validated.workspace.name,
      createdAt: validated.workspace.createdAt,
      updatedAt: now,
      schemaVersion: Math.max(
        validated.workspace.schemaVersion,
        CURRENT_WORKSPACE_SCHEMA_VERSION,
      ),
      isActive: true,
    };

    await database.workspaces.put(restoredWorkspace);

    const existingPref = await database.appPreferences
      .where('workspaceId')
      .equals(targetWorkspaceId)
      .first();

    const restoredPreferences: AppPreferencesRecord = {
      id: existingPref ? existingPref.id : generateWorkspaceId(),
      workspaceId: targetWorkspaceId,
      themePreference: validated.preferences.themePreference,
      createdAt: validated.preferences.createdAt,
      updatedAt: now,
    };

    await database.appPreferences.put(restoredPreferences);

    return {
      workspace: restoredWorkspace,
      preferences: restoredPreferences,
      replacedExisting,
    };
  });
}
