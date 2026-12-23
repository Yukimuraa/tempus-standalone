import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import { HelpSupportPage } from '../pages/landing/InfoPages';
import { SettingsPage } from '../pages/settings/SettingsPage';
import { WorkspaceSetupPage } from '../pages/workspace/WorkspaceSetupPage';

const mockWorkspace = {
  id: 'ws-guide-1',
  workspaceKey: 'TMP-GUIDE-0001',
  name: 'Guide Workspace',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  schemaVersion: 12,
  isActive: true,
};

function makeContext(workspace: typeof mockWorkspace | null): WorkspaceContextValue {
  return {
    status: 'ready',
    workspace,
    preferences: null,
    onboardingStatus: workspace ? 'completed' : 'not_started',
    onboardingState: null,
    ojtProfile: null,
    workingSchedule: null,
    error: null,
    refreshWorkspace: vi.fn(async () => {}),
    setActiveWorkspaceState: vi.fn(),
    setOnboardingBundleState: vi.fn(),
  };
}

function renderPage(ui: React.ReactElement, workspace: typeof mockWorkspace | null = mockWorkspace) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <WorkspaceContext.Provider value={makeContext(workspace)}>
          {ui}
        </WorkspaceContext.Provider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('Data & Device Transfer Guide', () => {
  it('renders full beginner-friendly transfer instructions and warnings on Help & Support', () => {
    renderPage(<HelpSupportPage />);

    const guide = screen.getByRole('region', { name: /Data & Device Transfer Guide/i });
    expect(guide).toBeInTheDocument();

    // Flow diagrams
    expect(within(guide).getByLabelText('Laptop to Phone transfer flow')).toBeInTheDocument();
    expect(within(guide).getByLabelText('Phone to Laptop transfer flow')).toBeInTheDocument();

    // Both direction headings
    expect(
      within(guide).getByRole('heading', { name: 'Transfer From Laptop to Phone' }),
    ).toBeInTheDocument();
    expect(
      within(guide).getByRole('heading', { name: 'Transfer From Phone to Laptop' }),
    ).toBeInTheDocument();

    // Exact app labels verified against SettingsPage & RestoreBackupModal
    expect(within(guide).getAllByText('Export Backup').length).toBeGreaterThanOrEqual(1);
    expect(within(guide).getAllByText('Restore From Backup').length).toBeGreaterThanOrEqual(1);
    expect(within(guide).getByText('Replace & Restore Workspace')).toBeInTheDocument();
    expect(within(guide).getByText('Restore Workspace')).toBeInTheDocument();
    expect(within(guide).getByText('Export Current Backup First')).toBeInTheDocument();

    // Warnings & accuracy
    const warnings = within(guide).getByRole('note', {
      name: /Important backup and data warnings/i,
    });
    expect(within(warnings).getByText(/unencrypted/i)).toBeInTheDocument();
    expect(within(warnings).getByText(/localhost data is separate/i)).toBeInTheDocument();
    expect(within(warnings).getByText(/not a password/i)).toBeInTheDocument();
    expect(within(warnings).getByText(/Restoring does not merge workspaces/i)).toBeInTheDocument();
    expect(within(warnings).getByText(/Never clear browser site data/i)).toBeInTheDocument();
  });

  it('links to the Data & Device Transfer Guide from Settings -> Backup & Restore', () => {
    renderPage(<SettingsPage />);

    const link = screen.getByRole('link', { name: /View Data & Device Transfer Guide/i });
    expect(link).toHaveAttribute('href', '/help#device-transfer');
  });

  it('links to the Data & Device Transfer Guide from Workspace Setup', () => {
    renderPage(<WorkspaceSetupPage />, null);

    const link = screen.getByRole('link', { name: /Data & Device Transfer Guide/i });
    expect(link).toHaveAttribute('href', '/help#device-transfer');
  });
});
