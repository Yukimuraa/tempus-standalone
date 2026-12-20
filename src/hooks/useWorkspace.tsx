import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getWorkspaceOnboardingBundle } from '../services/onboardingService';
import { setTimePickerSoundEnabledCache } from '../services/timePickerSound';
import {
  getActiveWorkspace,
  getWorkspacePreferences,
  initializeDatabase,
  updateWorkspaceThemePreference,
} from '../services/workspaceService';
import type {
  OjtProfileRecord,
  OnboardingCompletionStatus,
  OnboardingStateRecord,
  WorkingScheduleRecord,
  WorkspaceOnboardingBundle,
} from '../types/onboarding';
import type { ThemePreference } from '../types/theme';
import type { AppPreferencesRecord, WorkspaceRecord } from '../types/workspace';
import { useTheme } from './useTheme';

export type WorkspaceLookupStatus = 'loading' | 'ready' | 'error';

export interface WorkspaceContextValue {
  status: WorkspaceLookupStatus;
  workspace: WorkspaceRecord | null;
  preferences: AppPreferencesRecord | null;
  onboardingStatus: OnboardingCompletionStatus;
  onboardingState: OnboardingStateRecord | null;
  ojtProfile: OjtProfileRecord | null;
  workingSchedule: WorkingScheduleRecord | null;
  error: string | null;
  refreshWorkspace: () => Promise<void>;
  setActiveWorkspaceState: (
    workspace: WorkspaceRecord | null,
    preferences: AppPreferencesRecord | null,
    onboarding?: WorkspaceOnboardingBundle,
  ) => void;
  setOnboardingBundleState: (bundle: WorkspaceOnboardingBundle) => void;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { preference, setPreference } = useTheme();
  const [status, setStatus] = useState<WorkspaceLookupStatus>('loading');
  const [workspace, setWorkspace] = useState<WorkspaceRecord | null>(null);
  const [preferences, setPreferences] = useState<AppPreferencesRecord | null>(null);
  const [onboardingState, setOnboardingState] = useState<OnboardingStateRecord | null>(null);
  const [ojtProfile, setOjtProfile] = useState<OjtProfileRecord | null>(null);
  const [workingSchedule, setWorkingSchedule] = useState<WorkingScheduleRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const syncedThemeRef = useRef<ThemePreference | null>(null);

  const setOnboardingBundleState = useCallback((bundle: WorkspaceOnboardingBundle) => {
    setOnboardingState(bundle.state);
    setOjtProfile(bundle.profile);
    setWorkingSchedule(bundle.schedule);
  }, []);

  const setActiveWorkspaceState = useCallback(
    (
      nextWorkspace: WorkspaceRecord | null,
      nextPreferences: AppPreferencesRecord | null,
      nextOnboarding?: WorkspaceOnboardingBundle,
    ) => {
      setWorkspace((prev) => {
        if (nextOnboarding !== undefined) {
          setOnboardingState(nextOnboarding.state);
          setOjtProfile(nextOnboarding.profile);
          setWorkingSchedule(nextOnboarding.schedule);
        } else if (prev?.id !== nextWorkspace?.id) {
          setOnboardingState(null);
          setOjtProfile(null);
          setWorkingSchedule(null);
        }
        return nextWorkspace;
      });
      setPreferences(nextPreferences);
      setError(null);
      setStatus('ready');

      if (nextPreferences) {
        syncedThemeRef.current = nextPreferences.themePreference;
        setPreference(nextPreferences.themePreference);
        setTimePickerSoundEnabledCache(nextPreferences.timePickerSoundEnabled ?? true);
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
      const bundle = active ? await getWorkspaceOnboardingBundle(active.id) : null;

      if (!isMountedRef.current) return;

      setWorkspace(active);
      setPreferences(activePrefs);
      setOnboardingState(bundle?.state ?? null);
      setOjtProfile(bundle?.profile ?? null);
      setWorkingSchedule(bundle?.schedule ?? null);

      if (activePrefs) {
        syncedThemeRef.current = activePrefs.themePreference;
        setTimePickerSoundEnabledCache(activePrefs.timePickerSoundEnabled ?? true);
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

  const onboardingStatus: OnboardingCompletionStatus = onboardingState?.status ?? 'not_started';

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      status,
      workspace,
      preferences,
      onboardingStatus,
      onboardingState,
      ojtProfile,
      workingSchedule,
      error,
      refreshWorkspace: loadWorkspace,
      setActiveWorkspaceState,
      setOnboardingBundleState,
    }),
    [
      status,
      workspace,
      preferences,
      onboardingStatus,
      onboardingState,
      ojtProfile,
      workingSchedule,
      error,
      loadWorkspace,
      setActiveWorkspaceState,
      setOnboardingBundleState,
    ],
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
