import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getActiveWorkspace, initializeDatabase } from '../services/workspaceService';
import type { WorkspaceRecord } from '../types/workspace';

export type WorkspaceLookupStatus = 'loading' | 'ready' | 'error';

interface WorkspaceContextValue {
  status: WorkspaceLookupStatus;
  workspace: WorkspaceRecord | null;
  error: string | null;
  refreshWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<WorkspaceLookupStatus>('loading');
  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  const loadWorkspace = useCallback(async () => {
    setStatus('loading');
    setError(null);

    try {
      await initializeDatabase();
      const active = await getActiveWorkspace();
      if (!isMountedRef.current) return;
      setWorkspace(active);
      setStatus('ready');
    } catch (err) {
      if (!isMountedRef.current) return;
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while reading your local workspace.';
      setError(message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadWorkspace();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadWorkspace]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      status,
      workspace,
      error,
      refreshWorkspace: loadWorkspace,
    }),
    [status, workspace, error, loadWorkspace],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return ctx;
}
