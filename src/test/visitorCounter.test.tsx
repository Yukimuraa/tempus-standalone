import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FooterSection } from '../components/landing/FooterSection';
import { VisitorCounter } from '../components/landing/VisitorCounter';
import * as supabaseClient from '../services/supabaseClient';
import {
  __resetVisitorCounterForTests,
  formatVisitCount,
  INCREMENT_VISIT_RPC,
  isProductionVisitorOrigin,
  loadAndMaybeIncrementWebsiteVisits,
  PRODUCTION_VISITOR_ORIGIN,
  VISIT_DEDUPE_WINDOW_MS,
  VISIT_GUARD_STORAGE_KEY,
} from '../services/visitorCounterService';

function createMockSupabase(initialCount: number) {
  let dbCount = initialCount;
  const rpc = vi.fn(async (name: string) => {
    if (name === INCREMENT_VISIT_RPC) {
      dbCount += 1;
      return { data: dbCount, error: null };
    }
    return { data: null, error: { message: 'Unknown RPC' } };
  });

  const single = vi.fn(async () => ({
    data: { visit_count: dbCount },
    error: null,
  }));
  const eq = vi.fn(() => ({ single }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    client: { rpc, from },
    rpc,
    from,
    single,
    getDbCount: () => dbCount,
  };
}

describe('Public Website Visitor Counter', () => {
  beforeEach(() => {
    __resetVisitorCounterForTests();
    window.localStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches ONLY the exact production origin', () => {
    expect(isProductionVisitorOrigin(PRODUCTION_VISITOR_ORIGIN)).toBe(true);
    expect(isProductionVisitorOrigin('http://localhost:5173')).toBe(false);
    expect(isProductionVisitorOrigin('http://127.0.0.1:5173')).toBe(false);
    expect(isProductionVisitorOrigin('https://abc123.tempus-standalone.pages.dev')).toBe(false);
    expect(isProductionVisitorOrigin('https://preview.tempus-standalone.pages.dev')).toBe(false);
  });

  it('increments once on first visit, deduplicates within 30 minutes, and increments again after expiry', async () => {
    const mock = createMockSupabase(100);
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const t0 = 1_700_000_000_000;

    // First visit -> increments
    const first = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: t0,
    });
    expect(first).toEqual({ count: 101, incremented: true, status: 'ready' });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.rpc).toHaveBeenCalledWith(INCREMENT_VISIT_RPC);
    expect(window.localStorage.getItem(VISIT_GUARD_STORAGE_KEY)).not.toBeNull();

    // Refresh / second tab 10 minutes later -> reads shared total, does NOT increment
    const withinWindow = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: t0 + 10 * 60 * 1000,
    });
    expect(withinWindow).toEqual({ count: 101, incremented: false, status: 'ready' });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.from).toHaveBeenCalledTimes(1);

    // Visit right after 30-minute guard expires -> increments again
    const afterExpiry = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: t0 + VISIT_DEDUPE_WINDOW_MS + 1,
    });
    expect(afterExpiry).toEqual({ count: 102, incremented: true, status: 'ready' });
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    expect(mock.getDbCount()).toBe(102);
  });

  it('prevents a second concurrent tab from incrementing when another tab already holds the guard', async () => {
    const mock = createMockSupabase(50);
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const t0 = 1_700_000_000_000;
    // Simulate Tab A already having reserved the shared localStorage guard
    window.localStorage.setItem(
      VISIT_GUARD_STORAGE_KEY,
      JSON.stringify({ ts: t0, token: 'tab-a-token' }),
    );

    // Tab B opens nearly simultaneously -> sees Tab A's guard and only reads
    const tabB = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: t0 + 50,
    });
    expect(tabB).toEqual({ count: 50, incremented: false, status: 'ready' });
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.from).toHaveBeenCalledTimes(1);
  });

  it('falls back to SELECT and clears reservation when RPC fails', async () => {
    const mock = createMockSupabase(77);
    mock.rpc.mockResolvedValueOnce({ data: null, error: { message: 'RPC unavailable' } });
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const result = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: 1_700_000_000_000,
    });

    expect(result).toEqual({ count: 77, incremented: false, status: 'ready' });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.from).toHaveBeenCalledTimes(1);
    // Reservation must be released after RPC failure so a later load can retry
    expect(window.localStorage.getItem(VISIT_GUARD_STORAGE_KEY)).toBeNull();
  });

  it('returns error state and clears reservation when both RPC and fallback SELECT fail', async () => {
    const mock = createMockSupabase(10);
    mock.rpc.mockRejectedValueOnce(new Error('Network down'));
    mock.single.mockResolvedValueOnce({ data: null as never, error: { message: 'Read failed' } as never });
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const result = await loadAndMaybeIncrementWebsiteVisits({
      origin: PRODUCTION_VISITOR_ORIGIN,
      nowMs: 1_700_000_000_000,
    });

    expect(result).toEqual({ count: null, incremented: false, status: 'error' });
    expect(window.localStorage.getItem(VISIT_GUARD_STORAGE_KEY)).toBeNull();
  });

  it('does not increment on localhost or Cloudflare preview deployments', async () => {
    const mock = createMockSupabase(42);
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const localResult = await loadAndMaybeIncrementWebsiteVisits({
      origin: 'http://localhost:5173',
    });
    expect(localResult).toEqual({ count: 42, incremented: false, status: 'ready' });

    const previewResult = await loadAndMaybeIncrementWebsiteVisits({
      origin: 'https://deploy-preview-9.tempus-standalone.pages.dev',
    });
    expect(previewResult).toEqual({ count: 42, incremented: false, status: 'ready' });
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent calls within the same tab so StrictMode never double-increments', async () => {
    const mock = createMockSupabase(10);
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const [a, b] = await Promise.all([
      loadAndMaybeIncrementWebsiteVisits({ origin: PRODUCTION_VISITOR_ORIGIN }),
      loadAndMaybeIncrementWebsiteVisits({ origin: PRODUCTION_VISITOR_ORIGIN }),
    ]);

    expect(a.count).toBe(11);
    expect(b.count).toBe(11);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });

  it('shows loading state then formatted count, and falls back gracefully on error or offline', async () => {
    const mock = createMockSupabase(1234);
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClient, 'getSupabaseClient').mockReturnValue(
      mock.client as unknown as ReturnType<typeof supabaseClient.getSupabaseClient>,
    );

    const { unmount } = render(<VisitorCounter />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Website Visits')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(formatVisitCount(1234))).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', '1,234 Website Visits');
    unmount();

    // Unconfigured fallback (never fabricates a number)
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);
    const { unmount: unmountUnconf } = render(<VisitorCounter />);
    await waitFor(() => {
      expect(screen.getByText('—')).toBeInTheDocument();
    });
    unmountUnconf();

    // Offline fallback
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: false,
    });
    render(<VisitorCounter />);
    await waitFor(() => {
      expect(screen.getByText('—')).toBeInTheDocument();
    });
  });

  it('renders cleanly inside FooterSection alongside all existing footer sections and links', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);

    render(
      <MemoryRouter>
        <FooterSection />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Product' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Support' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Legal' })).toBeInTheDocument();
    expect(screen.getByText('Website Visits')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'false');
    });
  });
});
