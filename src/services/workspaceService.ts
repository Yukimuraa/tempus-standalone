import { db } from '../db/database';
import type { WorkspaceRecord } from '../types/workspace';

export function isValidWorkspace(record: unknown): record is WorkspaceRecord {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as Partial<WorkspaceRecord>;

  return (
    typeof candidate.workspaceId === 'string' &&
    candidate.workspaceId.trim().length > 0 &&
    typeof candidate.name === 'string' &&
    candidate.name.trim().length > 0 &&
    candidate.status === 'active' &&
    typeof candidate.schemaVersion === 'number' &&
    Number.isFinite(candidate.schemaVersion) &&
    candidate.schemaVersion >= 1
  );
}

/**
 * Opens the local IndexedDB database. Throws a clear error if IndexedDB is
 * unavailable, blocked, or fails to initialize. Never deletes existing data.
 */
export async function initializeDatabase(): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    throw new Error(
      'IndexedDB is not available in this browser. Tempus requires local browser storage to keep your workspace offline.',
    );
  }

  try {
    if (!db.isOpen()) {
      await db.open();
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown storage error';
    throw new Error(`Unable to open local Tempus database: ${detail}`);
  }
}

/**
 * Reads the most recently updated valid active workspace from IndexedDB.
 * Strictly read-only: never overwrites, mutates, or removes stored records.
 */
export async function getActiveWorkspace(): Promise<WorkspaceRecord | null> {
  try {
    const activeRecords = await db.workspaces.where('status').equals('active').toArray();
    const valid = activeRecords.filter(isValidWorkspace);

    if (valid.length === 0) {
      return null;
    }

    valid.sort((a, b) => {
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      return timeB - timeA;
    });

    return valid[0];
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Failed to read workspace records';
    throw new Error(`Unable to inspect local workspace data: ${detail}`);
  }
}
