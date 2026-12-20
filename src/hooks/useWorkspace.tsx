import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getActiveWorkspace,
  getWorkspacePreferences,
  initializeDatabase,
  updateWorkspaceThemePreference,
} from '../services/workspaceService';
import type { ThemePreference } from '../types/theme';
import type { AppPreferencesRecord, WorkspaceRecord } from '../types/workspace';
import { useTheme } from './useTheme';

export type WorkspaceLookupStatus = 'loading' | 'ready' | 'error';

export interface WorkspaceContextValue {
  status: WorkspaceLookupStatus;
  workspace: WorkspaceRecord | null;
  preferences: AppPreferencesRecord | null;
  error: string | null;
  refreshWorkspace: () => Promise<void>;
  setActiveWorkspaceState: (
    workspace: WorkspaceRecord | null,
    preferences: AppPreferencesRecord | null,
  ) => void;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { preference, setPreference } = useTheme();
  const [status, setStatus] = useState<WorkspaceLookupStatus>('loading');
  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [preferences, setPreferences] = useState<AppPreferencesRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const syncedThemeRef = useRef<ThemePreference | null>(null);

  const setActiveWorkspaceState = useCallback(
    (nextWorkspace: WorkspaceRecord | null, nextPreferences: AppPreferencesRecord | null) => {
      setWorkspace(nextWorkspace);
      setPreferences(nextPreferences);
      setError(null);
      setStatus('ready');

      if (nextPreferences) {
        syncedThemeRef.current = nextPreferences.themePreference;
        setPreference(nextPreferences.themePreference);
      } else {
        syncedThemeRef.current = null;
      }
    },
    [setPreference],
  );

  const loadWorkspace = useCallback(async () => {
    setStatus('loading');
    setError(null);

    try {
      await initializeDatabase();
      const active = await getActiveWorkspace();
      const activePrefs = active ? await getWorkspacePreferences(active.id) : null;

      if (!isMountedRef.current) return;

      setWorkspace(active);
      setPreferences(activePrefs);
      if (activePrefs) {
        syncedThemeRef.current = activePrefs.themePreference;
        setPreference(activePrefs.themePreference);
      } else {
        syncedThemeRef.current = null;
      }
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
  }, [setPreference]);

  useEffect(() => {
    isMountedRef.current = true;
    void loadWorkspace();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadWorkspace]);

  // Persist user theme changes back to IndexedDB appPreferences for the active workspace
  useEffect(() => {
    if (status !== 'ready' || !workspace) return;
    if (syncedThemeRef.current === preference) return;

    syncedThemeRef.current = preference;
    void updateWorkspaceThemePreference(workspace.id, preference)
      .then((updated) => {
        if (isMountedRef.current) {
          setPreferences(updated);
        }
      })
      .catch((err) => {
        console.error('[Tempus] Failed to persist theme preference:', err);
      });
  }, [status, workspace, preference]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      status,
      workspace,
      preferences,
      error,
      refreshWorkspace: loadWorkspace,
      setActiveWorkspaceState,
    }),
    [status, workspace, preferences, error, loadWorkspace, setActiveWorkspaceState],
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
