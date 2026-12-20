export type WorkspaceStatus = 'active' | 'archived';

export interface WorkspaceRecord {
  id?: number;
  workspaceId: string;
  name: string;
  traineeName?: string;
  requiredHours?: number;
  status: WorkspaceStatus;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}
