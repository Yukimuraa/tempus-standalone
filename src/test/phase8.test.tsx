import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileShowcaseSection } from '../components/landing/MobileShowcaseSection';
import { TestimonialsCarousel } from '../components/landing/TestimonialsCarousel';
import { DATABASE_VERSION, TempusDatabase } from '../db/database';
import { ThemeProvider } from '../hooks/useTheme';
import { HelpSupportPage } from '../pages/landing/InfoPages';
import { LandingPage } from '../pages/landing/LandingPage';
import {
  AboutTempusPage,
  FeedbackPage,
  SUPPORT_EMAIL,
  SupportPage,
} from '../pages/landing/PublicPages';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import * as feedbackService from '../services/feedbackService';
import * as supabaseClient from '../services/supabaseClient';
import {
  cachePublicFeedback,
  calculateFeedbackStatistics,
  FEEDBACK_CACHE_KEY,
  FeedbackValidationError,
  readCachedPublicFeedback,
  validateFeedbackInput,
} from '../services/feedbackService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { evaluateDueReminders } from '../services/reminderScheduler';
import {
  clearNotifications,
  createDefaultReminderSettings,
  getReminderSettings,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  saveReminderSettings,
  syncDueReminders,
} from '../services/reminderService';
import { createWorkspace } from '../services/workspaceService';
import type { PublicFeedbackItem } from '../types/feedback';

const SAMPLE_FEEDBACK: PublicFeedbackItem[] = [
  {
    id: 'fb-1',
    display_name: 'Student One',
    rating: 5,
    message: 'Very clean offline OJT tracker.',
    created_at: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'fb-2',
    display_name: 'Student Two',
    rating: 4,
    message: 'Calendar and daily journal work nicely together.',
    created_at: '2026-12-21T10:00:00.000Z',
  },
];

describe('Phase 8: Reminder Scheduling, Persistence, Isolation & Backup', () => {
  let db: TempusDatabase;

  beforeEach(async () => {
    db = new TempusDatabase(`tempus_phase8_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    cleanup();
    db.close();
    await Dexie.delete(db.name);
  });

  it('uses Dexie version 12 and persists workspace-scoped reminder settings', async () => {
    expect(DATABASE_VERSION).toBe(12);
    const { workspace } = await createWorkspace({ name: 'Reminders WS' }, db);

    const saved = await saveReminderSettings(
      workspace.id,
      { timeInMinutesBefore: 30, dailyJournalTime: '19:30' },
      db,
    );
    expect(saved.timeInMinutesBefore).toBe(30);
    expect(saved.dailyJournalTime).toBe('19:30');

    const loaded = await getReminderSettings(workspace.id, db);
    expect(loaded.timeInMinutesBefore).toBe(30);
    expect(loaded.dailyJournalTime).toBe('19:30');

    const other = await getReminderSettings('other-ws', db);
    expect(other.timeInMinutesBefore).toBe(15);
    expect(other.dailyJournalTime).toBe('18:00');
  });

  it('evaluates Time In, Time Out, Journal, and Progress reminders respecting schedule, holidays, and deduplication', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const fixedSchedule = defaults.schedule;
    const settings = createDefaultReminderSettings('ws-1');

    const dueMorning = evaluateDueReminders({
      now: new Date(2026, 11, 21, 7, 45, 0),
      settings,
      schedule: fixedSchedule,
      holidays: [],
      todayAttendance: null,
      todayJournal: null,
      existingDedupeKeys: new Set(),
    });
    expect(dueMorning.map((d) => d.type)).toEqual(['time_in']);

    const dueHoliday = evaluateDueReminders({
      now: new Date(2026, 11, 21, 18, 5, 0),
      settings,
      schedule: fixedSchedule,
      holidays: [
        {
          id: 'h1',
          workspaceId: 'ws-1',
          date: '2026-12-21',
          name: 'Test Holiday',
          category: 'regular_holiday',
          source: 'custom',
          isConfirmed: true,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      todayAttendance: null,
      todayJournal: {
        id: 'j1',
        workspaceId: 'ws-1',
        date: '2026-12-21',
        tasksPerformed: 'Done',
        learnings: '',
        challenges: '',
        dailyReflection: '',
        additionalNotes: '',
        status: 'completed',
        createdAt: '2026-12-21T00:00:00.000Z',
        updatedAt: '2026-12-21T00:00:00.000Z',
        completedAt: '2026-12-21T01:00:00.000Z',
        editedAt: null,
      },
      existingDedupeKeys: new Set(),
    });
    expect(dueHoliday).toHaveLength(0);

    const flexible = { ...fixedSchedule, scheduleType: 'flexible' as const };
    const dueFlex = evaluateDueReminders({
      now: new Date(2026, 11, 21, 18, 5, 0),
      settings,
      schedule: flexible,
      holidays: [],
      todayAttendance: null,
      todayJournal: null,
      existingDedupeKeys: new Set(),
    });
    expect(dueFlex.map((d) => d.type)).toEqual(['daily_journal']);

    const dueSun = evaluateDueReminders({
      now: new Date(2026, 11, 20, 18, 5, 0),
      settings,
      schedule: fixedSchedule,
      holidays: [],
      todayAttendance: null,
      todayJournal: null,
      existingDedupeKeys: new Set(['daily_journal:2026-12-20']),
    });
    expect(dueSun.map((d) => d.type)).toEqual(['ojt_progress']);
  });

  it('deduplicates notifications, supports read/unread/clear, and round-trips via backup/restore', async () => {
    const { workspace } = await createWorkspace({ name: 'Backup Reminders WS' }, db);
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const sunEvening = new Date(2026, 11, 20, 18, 10, 0);

    await saveReminderSettings(workspace.id, { timeInMinutesBefore: 20 }, db);
    const firstBatch = await syncDueReminders(
      workspace.id,
      defaults.schedule,
      { now: sunEvening, notifyBrowser: false },
      db,
    );
    expect(firstBatch.length).toBeGreaterThanOrEqual(2);

    const secondBatch = await syncDueReminders(
      workspace.id,
      defaults.schedule,
      { now: sunEvening, notifyBrowser: false },
      db,
    );
    expect(secondBatch).toHaveLength(0);

    const list = await listNotifications(workspace.id, db);
    await markNotificationRead(workspace.id, list[0].id, true, db);
    expect((await listNotifications(workspace.id, db)).find((n) => n.id === list[0].id)?.isRead).toBe(
      true,
    );
    await markAllNotificationsRead(workspace.id, db);
    expect((await listNotifications(workspace.id, db)).every((n) => n.isRead)).toBe(true);

    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.extensions?.reminders?.settings?.timeInMinutesBefore).toBe(20);
    expect(exported.payload.extensions?.reminders?.notifications.length).toBe(list.length);
    // Ensure public feedback is never mixed into private workspace backups
    expect(exported.payload.extensions?.feedback).toBeUndefined();

    const db2 = new TempusDatabase(`tempus_phase8_restore_${Math.random().toString(36).slice(2)}`);
    await db2.open();
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      expect((await getReminderSettings(workspace.id, db2)).timeInMinutesBefore).toBe(20);
      expect(await listNotifications(workspace.id, db2)).toHaveLength(list.length);
    } finally {
      db2.close();
      await Dexie.delete(db2.name);
    }

    await clearNotifications(workspace.id, db);
    expect(await listNotifications(workspace.id, db)).toHaveLength(0);
  });
});

describe('Phase 8: Shared Public Feedback (Supabase), Stats & Carousel', () => {
  beforeEach(() => {
    window.localStorage.removeItem(FEEDBACK_CACHE_KEY);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.removeItem(FEEDBACK_CACHE_KEY);
  });

  it('validates required Name, Star Rating, Message, and rejects honeypot submissions', () => {
    expect(() =>
      validateFeedbackInput({ displayName: '   ', rating: 5, message: 'Great app!' }),
    ).toThrow(FeedbackValidationError);
    expect(() =>
      validateFeedbackInput({ displayName: 'Alex', rating: 0, message: 'Great app!' }),
    ).toThrow(/star rating/i);
    expect(() =>
      validateFeedbackInput({ displayName: 'Alex', rating: 4, message: 'Hi' }),
    ).toThrow(/at least 5/i);
    expect(() =>
      validateFeedbackInput({
        displayName: 'Bot',
        rating: 5,
        message: 'Spam message',
        honeypot: 'http://spam.example',
      }),
    ).toThrow(/spam protection/i);

    expect(
      validateFeedbackInput({ displayName: '  Alex   Rivera ', rating: 5, message: '  Works great! ' }),
    ).toEqual({
      display_name: 'Alex Rivera',
      rating: 5,
      message: 'Works great!',
    });
  });

  it('calculates real statistics, distribution, and caches feedback locally', () => {
    expect(calculateFeedbackStatistics([])).toEqual({
      total: 0,
      average: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });

    const stats = calculateFeedbackStatistics(SAMPLE_FEEDBACK);
    expect(stats.total).toBe(2);
    expect(stats.average).toBe(4.5);
    expect(stats.distribution[5]).toBe(1);
    expect(stats.distribution[4]).toBe(1);

    cachePublicFeedback(SAMPLE_FEEDBACK);
    expect(readCachedPublicFeedback()).toHaveLength(2);
  });

  it('renders FeedbackPage with only Name, Star Rating, Message, updates stats after submit, and handles empty carousel', async () => {
    const fetchSpy = vi
      .spyOn(feedbackService, 'fetchPublicFeedback')
      .mockResolvedValue({ items: [], source: 'live' });
    const submitSpy = vi
      .spyOn(feedbackService, 'submitPublicFeedback')
      .mockResolvedValue(SAMPLE_FEEDBACK[0]);

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/feedback']}>
          <Routes>
            <Route path="/feedback" element={<FeedbackPage />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/No public feedback yet/i)).toBeInTheDocument();
    });

    // Strictly NO email field or mailto button on /feedback
    expect(screen.queryByLabelText(/Email/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Your name, rating, and feedback message will be publicly visible/i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Student One' } });
    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    fireEvent.change(screen.getByLabelText('Feedback Message'), {
      target: { value: 'Very clean offline OJT tracker.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Feedback/i }));

    await waitFor(() => {
      expect(screen.getByText(/has been published publicly/i)).toBeInTheDocument();
    });
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('5 / 5')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Public visitor feedback/i })).toBeInTheDocument();
  });

  it('renders honest empty state and two-row carousel in TestimonialsCarousel', () => {
    const { rerender } = render(<TestimonialsCarousel items={[]} />);
    expect(screen.getByText(/No public feedback yet/i)).toBeInTheDocument();

    rerender(<TestimonialsCarousel items={SAMPLE_FEEDBACK} />);
    expect(screen.getByRole('region', { name: /Public visitor feedback/i })).toBeInTheDocument();
  });

  it('navigates from Footer links to dedicated /feedback, /about, and /support pages without modals', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);
    vi.spyOn(feedbackService, 'fetchPublicFeedback').mockResolvedValue({
      items: [],
      source: 'unconfigured',
    });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/landing']}>
          <Routes>
            <Route path="/landing" element={<LandingPage />} />
            <Route path="/feedback" element={<FeedbackPage />} />
            <Route path="/about" element={<AboutTempusPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/help" element={<HelpSupportPage />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Experience the Tracker on Mobile' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'About Tempus' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About Tempus' })).toBeInTheDocument();
    expect(screen.getAllByText(/JOEMARIE DAMASING/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/useful reporting tools/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Help & Support' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Need Further Assistance?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${SUPPORT_EMAIL}`,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Feedback & Ratings' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Share Your Experience' })).toBeInTheDocument();
    expect(screen.getByText(/not connected yet/i)).toBeInTheDocument();
  });

  it('renders Mobile Showcase tabs cleanly', () => {
    render(<MobileShowcaseSection />);
    fireEvent.click(screen.getByRole('tab', { name: /Calendar/i }));
    expect(screen.getByRole('tab', { name: /Calendar/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows cached stats and honest offline notice without error when offline with cached feedback', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    cachePublicFeedback(SAMPLE_FEEDBACK);
    vi.spyOn(feedbackService, 'fetchPublicFeedback').mockResolvedValue({
      items: SAMPLE_FEEDBACK,
      source: 'cache',
    });

    try {
      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/feedback']}>
            <Routes>
              <Route path="/feedback" element={<FeedbackPage />} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText('4.5 / 5')).toBeInTheDocument();
      });
      expect(screen.getByText("You're offline. Showing previously loaded feedback.")).toBeInTheDocument();
      expect(screen.queryByText(/Unable to load latest feedback/i)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Submit Feedback/i })).toBeDisabled();
      expect(screen.getByRole('region', { name: /Public visitor feedback/i })).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });

  it('shows honest offline empty state when offline without cached feedback', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    vi.spyOn(feedbackService, 'fetchPublicFeedback').mockResolvedValue({
      items: [],
      source: 'cache',
    });

    try {
      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/feedback']}>
            <Routes>
              <Route path="/feedback" element={<FeedbackPage />} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(
          screen.getByText(/no previously loaded feedback is cached on this device yet/i),
        ).toBeInTheDocument();
      });
      expect(screen.queryByText(/Unable to load latest feedback/i)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Submit Feedback/i })).toBeDisabled();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });
});
