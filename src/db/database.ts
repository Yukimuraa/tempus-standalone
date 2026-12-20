import Dexie, { type EntityTable } from 'dexie';
import type { WorkspaceRecord } from '../types/workspace';

export const DATABASE_NAME = 'TempusStandaloneDB';
export const CURRENT_SCHEMA_VERSION = 1;

export class TempusDatabase extends Dexie {
  workspaces!: EntityTable<WorkspaceRecord, 'id'>;

  constructor() {
    super(DATABASE_NAME);

    this.version(CURRENT_SCHEMA_VERSION).stores({
      workspaces: '++id, &workspaceId, status, updatedAt',
    });
  }
}

export const db = new TempusDatabase();
