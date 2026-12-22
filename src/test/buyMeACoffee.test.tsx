import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../components/layout/Sidebar';
import { TopNavigation } from '../components/layout/TopNavigation';
import { FooterSection } from '../components/landing/FooterSection';
import { FloatingBuyMeACoffee } from '../components/landing/FloatingBuyMeACoffee';
import { AboutTempusPage } from '../pages/landing/PublicPages';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';

const mockWorkspace = {
  id: 'ws-test-1',
  workspaceKey: 'TMP-TEST-0001',
  name: 'My Tempus Workspace',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  schemaVersion: 12,
  isActive: true,
};

const mockWorkspaceContext: WorkspaceContextValue = {
  status: 'ready',
  workspace: mockWorkspace,
  preferences: null,
  onboardingStatus: 'completed',
  onboardingState: null,
  ojtProfile: null,
  workingSchedule: null,
  error: null,
  refreshWorkspace: vi.fn(async () => {}),
  setActiveWorkspaceState: vi.fn(),
  setOnboardingBundleState: vi.fn(),
};

function renderWithRouterAndWorkspace(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <WorkspaceContext.Provider value={mockWorkspaceContext}>{ui}</WorkspaceContext.Provider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

function assertSupportModalVisible() {
  const dialog = screen.getByRole('dialog', { name: /Buy Me a Coffee/i });
  expect(dialog).toBeInTheDocument();
  expect(
    within(dialog).getByText(
      /Enjoying Tempus\? Your support helps keep the project growing and improving\. Thank you!/i,
    ),
  ).toBeInTheDocument();
  expect(within(dialog).getByText('Support via Maya')).toBeInTheDocument();
  expect(
    within(dialog).getByText(/Open your Maya app and scan the QR code to send your support\./i),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(/Your contribution goes directly to the developer's Maya account\./i),
  ).toBeInTheDocument();

  const qrImg = within(dialog).getByRole('img', { name: /Maya QR code/i });
  expect(qrImg).toHaveAttribute('src', '/maya-support-qr.jpg');
  return dialog;
}

describe('Buy Me a Coffee (Support via Maya)', () => {
  it('does not render Buy Me a Coffee in desktop Sidebar', () => {
    renderWithRouterAndWorkspace(<Sidebar collapsed={false} />);

    expect(screen.queryByRole('button', { name: /Buy Me a Coffee/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Buy Me a Coffee/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
  });

  it('does not render Buy Me a Coffee in TopNavigation workspace dropdown', () => {
    renderWithRouterAndWorkspace(
      <TopNavigation
        workspace={mockWorkspace}
        sidebarCollapsed={false}
        onToggleSidebar={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Workspace menu' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
    expect(
      within(menu).queryByRole('menuitem', { name: /Buy Me a Coffee/i }),
    ).not.toBeInTheDocument();
  });

  it('renders floating Buy Me a Coffee button on the landing page and opens/closes the modal', () => {
    renderWithRouterAndWorkspace(<FloatingBuyMeACoffee />);

    const floatingBtn = screen.getByRole('button', { name: /Buy Me a Coffee/i });
    expect(floatingBtn).toBeInTheDocument();

    fireEvent.click(floatingBtn);
    const dialog = assertSupportModalVisible();

    fireEvent.click(within(dialog).getByRole('button', { name: /Close Buy Me a Coffee modal/i }));
    expect(screen.queryByRole('dialog', { name: /Buy Me a Coffee/i })).not.toBeInTheDocument();

    fireEvent.click(floatingBtn);
    assertSupportModalVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Buy Me a Coffee/i })).not.toBeInTheDocument();
  });

  it('opens the shared support modal from the landing page footer', () => {
    renderWithRouterAndWorkspace(<FooterSection />);

    const coffeeLinkBtn = screen.getByRole('button', { name: 'Buy Me a Coffee' });
    fireEvent.click(coffeeLinkBtn);
    assertSupportModalVisible();
  });

  it('renders Support Tempus section on About page and opens the modal', () => {
    renderWithRouterAndWorkspace(<AboutTempusPage />);

    expect(screen.getByRole('heading', { name: 'Support Tempus' })).toBeInTheDocument();
    const aboutSupportBtn = screen.getAllByRole('button', { name: 'Buy Me a Coffee' })[0];
    fireEvent.click(aboutSupportBtn);
    assertSupportModalVisible();
  });
});
