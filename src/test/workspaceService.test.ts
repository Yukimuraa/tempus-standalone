import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_WORKSPACE_SCHEMA_VERSION, TempusDatabase } from '../db/database';
import { isValidWorkspaceKey } from '../services/workspaceKey';
import {
  createWorkspace,
  DEFAULT_WORKSPACE_NAME,
  DuplicateWorkspaceError,
  getActiveWorkspace,
  getAllWorkspaces,
  getWorkspacePreferences,
  initializeDatabase,
  renameWorkspace,
  updateWorkspaceThemePreference,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../services/workspaceService';

let testDb: TempusDatabase;
let dbName: string;

function makeDbName(): string {
  return `TempusTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

beforeEach(async () => {
  dbName = makeDbName();
  testDb = new TempusDatabase(dbName);
});

afterEach(async () => {
  if (testDb.isOpen()) {
    testDb.close();
  }
  await Dexie.delete(dbName);
});

describe('workspaceService & Dexie database', () => {
  it('initializes the database cleanly with no workspaces', async () => {
    await initializeDatabase(testDb);
    expect(testDb.isOpen()).toBe(true);
    const active = await getActiveWorkspace(testDb);
    expect(active).toBeNull();
  });

  it('migrates Phase 1 v1 schema records safely to Phase 2 without losing data', async () => {
    const migrationDbName = makeDbName();
    const legacyDb = new Dexie(migrationDbName);
    legacyDb.version(1).stores({
      workspaces: '++id, &workspaceId, status, updatedAt',
    });
    await legacyDb.open();
    await legacyDb.table('workspaces').add({
      workspaceId: 'legacy-uuid-1234',
      name: 'Legacy OJT Workspace',
      status: 'active',
      schemaVersion: 1,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-02T08:00:00.000Z',
    });
    legacyDb.close();

    const upgradedDb = new TempusDatabase(migrationDbName);
    await initializeDatabase(upgradedDb);

    const active = await getActiveWorkspace(upgradedDb);
    expect(active).not.toBeNull();
    expect(active?.id).toBe('legacy-uuid-1234');
    expect(active?.name).toBe('Legacy OJT Workspace');
    expect(active?.isActive).toBe(true);
    expect(active?.schemaVersion).toBe(CURRENT_WORKSPACE_SCHEMA_VERSION);
    expect(isValidWorkspaceKey(active?.workspaceKey)).toBe(true);

    const prefs = await getWorkspacePreferences('legacy-uuid-1234', upgradedDb);
    expect(prefs).not.toBeNull();
    expect(prefs?.workspaceId).toBe('legacy-uuid-1234');

    upgradedDb.close();
    await Dexie.delete(migrationDbName);
  });

  it('creates a workspace with UUID, valid key, and matching preferences record', async () => {
    await initializeDatabase(testDb);

    const { workspace, preferences } = await createWorkspace(
      { themePreference: 'dark' },
      testDb,
    );

    expect(workspace.name).toBe(DEFAULT_WORKSPACE_NAME);
    expect(workspace.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(isValidWorkspaceKey(workspace.workspaceKey)).toBe(true);
    expect(workspace.isActive).toBe(true);
    expect(workspace.schemaVersion).toBe(CURRENT_WORKSPACE_SCHEMA_VERSION);

    expect(preferences.workspaceId).toBe(workspace.id);
    expect(preferences.themePreference).toBe('dark');

    const stored = await getActiveWorkspace(testDb);
    expect(stored?.id).toBe(workspace.id);
  });

  it('prevents creating a second active workspace', async () => {
    await initializeDatabase(testDb);
    await createWorkspace({ name: 'First Workspace' }, testDb);

    await expect(
      createWorkspace({ name: 'Second Workspace' }, testDb),
    ).rejects.toThrow(DuplicateWorkspaceError);

    const all = await getAllWorkspaces(testDb);
    expect(all).toHaveLength(1);
    expect(all[0].name).toBe('First Workspace');
  });

  it('validates workspace name during creation and renaming', async () => {
    await initializeDatabase(testDb);
    await expect(createWorkspace({ name: ' ' }, testDb)).rejects.toThrow(
      WorkspaceValidationError,
    );

    const { workspace } = await createWorkspace({ name: 'Valid Name' }, testDb);
    await expect(renameWorkspace(workspace.id, 'A', testDb)).rejects.toThrow(
      WorkspaceValidationError,
    );
  });

  it('renames a workspace without changing id or workspaceKey', async () => {
    await initializeDatabase(testDb);
    const { workspace } = await createWorkspace({ name: 'Initial Name' }, testDb);

    const updated = await renameWorkspace(workspace.id, '  Renamed   Workspace  ', testDb);
    expect(updated.id).toBe(workspace.id);
    expect(updated.workspaceKey).toBe(workspace.workspaceKey);
    expect(updated.name).toBe('Renamed Workspace');

    const retrieved = await getActiveWorkspace(testDb);
    expect(retrieved?.name).toBe('Renamed Workspace');
    expect(retrieved?.id).toBe(workspace.id);
  });

  it('throws WorkspaceNotFoundError when renaming a missing workspace', async () => {
    await initializeDatabase(testDb);
    await expect(renameWorkspace('missing-id', 'New Name', testDb)).rejects.toThrow(
      WorkspaceNotFoundError,
    );
  });

  it('updates and retrieves theme preferences for a workspace', async () => {
    await initializeDatabase(testDb);
    const { workspace } = await createWorkspace({ name: 'Theme Test', themePreference: 'light' }, testDb);

    const updated = await updateWorkspaceThemePreference(workspace.id, 'dark', testDb);
    expect(updated.themePreference).toBe('dark');

    const fetched = await getWorkspacePreferences(workspace.id, testDb);
    expect(fetched?.themePreference).toBe('dark');
  });

  it('rolls back cleanly if a database transaction fails during workspace creation', async () => {
    await initializeDatabase(testDb);
    const addSpy = vi
      .spyOn(testDb.appPreferences, 'add')
      .mockRejectedValueOnce(new Error('Simulated IndexedDB write failure'));

    await expect(createWorkspace({ name: 'Rollback Test' }, testDb)).rejects.toThrow(
      'Simulated IndexedDB write failure',
    );

    addSpy.mockRestore();

    const all = await getAllWorkspaces(testDb);
    expect(all).toHaveLength(0);
    const active = await getActiveWorkspace(testDb);
    expect(active).toBeNull();
  });
});
