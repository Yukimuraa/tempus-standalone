import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { FooterSection } from '../components/landing/FooterSection';
import { ThemeProvider } from '../hooks/useTheme';
import { HelpSupportPage } from '../pages/landing/InfoPages';
import * as supabaseClient from '../services/supabaseClient';

function renderWithRouter(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ThemeProvider>{ui}</ThemeProvider>
    </MemoryRouter>,
  );
}

describe('Install Tempus on Your Device Guide', () => {
  it('renders accurate platform-specific PWA installation guides and local-data distinction on Help & Support', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);
    renderWithRouter(<HelpSupportPage />);

    const guide = screen.getByRole('region', { name: /Install Tempus on Your Device/i });
    expect(guide).toBeInTheDocument();
    expect(
      within(guide).getByText(/no Google Play or Apple App Store download required/i),
    ).toBeInTheDocument();

    // All 4 platform cards
    expect(within(guide).getByRole('heading', { name: 'Android' })).toBeInTheDocument();
    expect(within(guide).getByRole('heading', { name: 'iPhone & iPad' })).toBeInTheDocument();
    expect(within(guide).getByRole('heading', { name: 'Windows' })).toBeInTheDocument();
    expect(within(guide).getByRole('heading', { name: 'macOS' })).toBeInTheDocument();

    // Accurate platform terminology (case-sensitive check for Android vs iOS capitalization)
    expect(within(guide).getByText('Install app')).toBeInTheDocument();
    expect(within(guide).getByText('Add to Home screen')).toBeInTheDocument();
    expect(within(guide).getByText('Add to Home Screen')).toBeInTheDocument();
    expect(within(guide).getByText(/Add to Dock…/)).toBeInTheDocument();
    expect(within(guide).getAllByText(/Install this site as an app/i).length).toBeGreaterThanOrEqual(
      1,
    );

    // Clear distinction + link to Data & Device Transfer Guide
    expect(
      within(guide).getByText(/Installation does not transfer private OJT data/i),
    ).toBeInTheDocument();
    expect(
      within(guide).getByRole('link', { name: /Read the Data & Device Transfer Guide/i }),
    ).toHaveAttribute('href', '#device-transfer');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'false');
    });
  });

  it('includes a subtle Install Tempus link in the landing page footer', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);
    renderWithRouter(<FooterSection />);

    const installLink = screen.getByRole('link', { name: 'Install Tempus' });
    expect(installLink).toHaveAttribute('href', '/help#install-tempus');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'false');
    });
  });
});
