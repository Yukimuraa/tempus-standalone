import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/AppRouter';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import type { WorkspaceRecord } from '../types/workspace';

function renderWithWorkspace(
  initialEntries: string[],
  contextOverrides: Partial<WorkspaceContextValue>,
) {
  const value: WorkspaceContextValue = {
    status: 'ready',
    workspace: null,
    preferences: null,
    onboardingStatus: 'not_started',
    onboardingState: null,
    ojtProfile: null,
    workingSchedule: null,
    error: null,
    refreshWorkspace: vi.fn().mockResolvedValue(undefined),
    setActiveWorkspaceState: vi.fn(),
    setOnboardingBundleState: vi.fn(),
    ...contextOverrides,
  };

  return render(
    <ThemeProvider>
      <WorkspaceContext.Provider value={value}>
        <MemoryRouter initialEntries={initialEntries}>
          <AppRoutes />
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </ThemeProvider>,
  );
}

const sampleWorkspace: WorkspaceRecord = {
  id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  workspaceKey: 'TMP-2345-6789',
  name: 'Returning Student Workspace',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-20T08:00:00.000Z',
  schemaVersion: 3,
  isActive: true,
};

describe('AppRoutes workspace detection & onboarding routing', () => {
  it('shows the landing page for a first-time visitor with no workspace', () => {
    renderWithWorkspace(['/'], { workspace: null });
    expect(screen.getByRole('heading', { name: /Meet Tempus/i })).toBeInTheDocument();
  });

  it('directs a workspace with incomplete onboarding to /onboarding', async () => {
    renderWithWorkspace(['/'], {
      workspace: sampleWorkspace,
      onboardingStatus: 'in_progress',
    });
    expect(
      await screen.findByRole('heading', { name: /Configure Your OJT Workspace/i }),
    ).toBeInTheDocument();
  });

  it('blocks /app/dashboard and directs incomplete onboarding to /onboarding', async () => {
    renderWithWorkspace(['/app/dashboard'], {
      workspace: sampleWorkspace,
      onboardingStatus: 'not_started',
    });
    expect(
      await screen.findByRole('heading', { name: /Configure Your OJT Workspace/i }),
    ).toBeInTheDocument();
  });

  it('redirects a returning visitor with completed onboarding directly to /app/dashboard', async () => {
    renderWithWorkspace(['/'], {
      workspace: sampleWorkspace,
      onboardingStatus: 'completed',
    });
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getAllByText(/Returning Student Workspace/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Target Hours')).toBeInTheDocument();
    expect(screen.getByText('Completed Hours')).toBeInTheDocument();
    expect(screen.getByText('Overall OJT Completion')).toBeInTheDocument();
  });

  it('redirects /onboarding to /app/dashboard when onboarding is already completed', async () => {
    renderWithWorkspace(['/onboarding'], {
      workspace: sampleWorkspace,
      onboardingStatus: 'completed',
    });
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('redirects /app/dashboard to /setup when no active workspace exists', async () => {
    renderWithWorkspace(['/app/dashboard'], { workspace: null });
    expect(
      await screen.findByRole('heading', { name: /Set Up Your Tempus Workspace/i }),
    ).toBeInTheDocument();
  });

  it('shows DatabaseErrorScreen on database errors and triggers retry without crashing', () => {
    const refreshMock = vi.fn().mockResolvedValue(undefined);
    renderWithWorkspace(['/'], {
      status: 'error',
      error: 'IndexedDB blocked by browser policy',
      refreshWorkspace: refreshMock,
    });

    expect(
      screen.getByRole('heading', { name: /Unable to Access Local Storage/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/IndexedDB blocked by browser policy/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
