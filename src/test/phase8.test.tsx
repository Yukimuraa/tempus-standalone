import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AboutSection } from '../components/landing/AboutSection';
import {
  buildFeedbackEmailBody,
  buildFeedbackMailtoUrl,
  FeedbackSection,
  SUPPORT_EMAIL,
} from '../components/landing/FeedbackSection';
import { MobileShowcaseSection } from '../components/landing/MobileShowcaseSection';
import { TestimonialsCarousel } from '../components/landing/TestimonialsCarousel';
import { LandingPage } from '../pages/landing/LandingPage';
import { DATABASE_VERSION, TempusDatabase } from '../db/database';
import { ThemeProvider } from '../hooks/useTheme';
import { HelpSupportPage } from '../pages/landing/InfoPages';
import { AboutTempusPage, FeedbackPage, SupportPage } from '../pages/landing/PublicPages';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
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

    // Another workspace stays isolated with defaults
    const other = await getReminderSettings('other-ws', db);
    expect(other.timeInMinutesBefore).toBe(15);
    expect(other.dailyJournalTime).toBe('18:00');
  });

  it('evaluates Time In, Time Out, Journal, and Progress reminders respecting schedule, holidays, and deduplication', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-01');
    const fixedSchedule = defaults.schedule; // Mon-Fri 08:00-17:00
    const settings = createDefaultReminderSettings('ws-1');

    // Monday 2026-12-21 at 07:45 -> Time In due (15 min before 08:00)
    const monMorning = new Date(2026, 11, 21, 7, 45, 0);
    const dueMorning = evaluateDueReminders({
      now: monMorning,
      settings,
      schedule: fixedSchedule,
      holidays: [],
      todayAttendance: null,
      todayJournal: null,
      existingDedupeKeys: new Set(),
    });
    expect(dueMorning.map((d) => d.type)).toEqual(['time_in']);

    // Confirmed holiday skips Time In & Time Out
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

    // Flexible schedule skips fixed shift Time In / Time Out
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

    // Sunday at 18:05 triggers Daily Journal + Weekly OJT Progress
    const sunEvening = new Date(2026, 11, 20, 18, 5, 0);
    const dueSun = evaluateDueReminders({
      now: sunEvening,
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

    // Re-running does not create duplicates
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

    // Backup export + restore into clean DB
    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.extensions?.reminders?.settings?.timeInMinutesBefore).toBe(20);
    expect(exported.payload.extensions?.reminders?.notifications.length).toBe(list.length);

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

describe('Phase 8: Feedback, Testimonials, About, Support & Mobile Showcase', () => {
  afterEach(() => cleanup());

  it('builds prefilled feedback email content and validates rating/message', () => {
    const body = buildFeedbackEmailBody({
      rating: 5,
      message: 'Very helpful OJT tracker!',
      displayName: 'Alex',
      email: 'alex@example.com',
    });
    expect(body).toContain('Star Rating: 5 / 5');
    expect(body).toContain('Very helpful OJT tracker!');
    expect(body).toContain('Alex');
    expect(body).toContain('alex@example.com');

    const url = buildFeedbackMailtoUrl({ rating: 5, message: 'Great!' });
    expect(url).toContain(`mailto:${SUPPORT_EMAIL}`);
    expect(url).toContain('Tempus%20User%20Feedback');

    render(<FeedbackSection />);
    expect(screen.getByRole('heading', { name: 'Share Your Experience' })).toBeInTheDocument();

    // Submit without rating shows validation error
    fireEvent.click(screen.getByRole('button', { name: /Submit Feedback/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/star rating/i);

    // Select 4 stars, submit without message shows validation error
    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Feedback/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/feedback message/i);
  });

  it('renders honest empty state for testimonials and 2-row carousel when entries exist', () => {
    const { rerender } = render(<TestimonialsCarousel testimonials={[]} />);
    expect(screen.getByText(/No published testimonials yet/i)).toBeInTheDocument();

    rerender(
      <TestimonialsCarousel
        testimonials={[
          { id: 't1', rating: 5, message: 'Smooth experience!', displayName: 'Student A' },
        ]}
      />,
    );
    expect(screen.getByRole('region', { name: /Approved user testimonials/i })).toBeInTheDocument();
  });

  it('renders About publisher/developer/copyright, Support mailto link, and Mobile Showcase tabs', () => {
    const year = String(new Date().getFullYear());
    render(
      <ThemeProvider>
        <MemoryRouter>
          <AboutSection />
          <MobileShowcaseSection />
          <HelpSupportPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getAllByText(/JOEMARIE DAMASING/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(new RegExp(year)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Experience the Tracker on Mobile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${SUPPORT_EMAIL}`,
    );
    expect(screen.getByText(/Need Further Assistance\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Calendar/i }));
    expect(screen.getByRole('tab', { name: /Calendar/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('navigates from Footer links to dedicated /feedback, /about, and /support pages without modals and accepts typing in every feedback field', () => {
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

    // LandingPage stays concise — no separate full-page Feedback, About, or Support sections
    expect(screen.queryByRole('heading', { name: 'Share Your Experience' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Need Further Assistance?' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Experience the Tracker on Mobile' })).toBeInTheDocument();

    // Footer -> Feedback & Ratings (/feedback page, zero modal dialog)
    fireEvent.click(screen.getByRole('link', { name: 'Feedback & Ratings' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Share Your Experience' })).toBeInTheDocument();

    const msgInput = screen.getByLabelText(/Feedback Message/i);
    const nameInput = screen.getByLabelText(/Display Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);
    fireEvent.change(msgInput, { target: { value: 'Clean and easy to use offline!' } });
    fireEvent.change(nameInput, { target: { value: 'Jordan' } });
    fireEvent.change(emailInput, { target: { value: 'jordan@example.com' } });
    expect(msgInput).toHaveValue('Clean and easy to use offline!');
    expect(nameInput).toHaveValue('Jordan');
    expect(emailInput).toHaveValue('jordan@example.com');

    // Validation catches missing star rating
    fireEvent.click(screen.getByRole('button', { name: /Submit Feedback/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/star rating/i);
    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    expect(screen.getByRole('radio', { name: '5 stars' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/No published testimonials yet/i)).toBeInTheDocument();

    // Footer -> About Tempus (/about page, zero modal dialog)
    fireEvent.click(screen.getByRole('link', { name: 'About Tempus' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About Tempus' })).toBeInTheDocument();
    expect(screen.getByText(/Publisher/i)).toBeInTheDocument();
    expect(screen.getAllByText(/JOEMARIE DAMASING/i).length).toBeGreaterThanOrEqual(1);

    // Footer -> Help & Support (/support page, zero modal dialog)
    fireEvent.click(screen.getByRole('link', { name: 'Help & Support' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Need Further Assistance?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: SUPPORT_EMAIL })).toHaveAttribute(
      'href',
      `mailto:${SUPPORT_EMAIL}`,
    );
  });
});
