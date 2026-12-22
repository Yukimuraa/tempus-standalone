import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Dexie from 'dexie';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db as sharedDb, DATABASE_VERSION, TempusDatabase } from '../db/database';
import { ThemeProvider } from '../hooks/useTheme';
import { WorkspaceContext, type WorkspaceContextValue } from '../hooks/useWorkspace';
import { CalendarPage } from '../pages/calendar/CalendarPage';
import { DashboardPage } from '../pages/dashboard/DashboardPage';
import { JournalPage } from '../pages/journal/JournalPage';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../services/backupService';
import { getTodayLocalIso } from '../services/calendarCalculations';
import {
  calculateJournalStatistics,
  emptyJournalContent,
  filterAndSortJournalEntries,
  isJournalEntryEdited,
  subtractLocalDays,
} from '../services/journalCalculations';
import * as journalService from '../services/journalService';
import {
  deleteJournalEntry,
  getJournalEntryByDate,
  JournalValidationError,
  listJournalEntries,
  markJournalEntryCompleted,
  saveJournalDraft,
} from '../services/journalService';
import { createDefaultOnboardingFormData } from '../services/onboardingService';
import { createWorkspace } from '../services/workspaceService';
import type { JournalEntryRecord } from '../types/journal';

function makeWorkspaceContextValue(
  workspace: NonNullable<WorkspaceContextValue['workspace']>,
  overrides?: Partial<WorkspaceContextValue>,
): WorkspaceContextValue {
  const defaults = createDefaultOnboardingFormData('2026-12-01');
  return {
    status: 'ready',
    workspace,
    preferences: null,
    onboardingStatus: 'completed',
    onboardingState: null,
    ojtProfile: null,
    workingSchedule: {
      id: 'ws-sched',
      workspaceId: workspace.id,
      schedule: defaults.schedule,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    },
    error: null,
    refreshWorkspace: async () => {},
    setActiveWorkspaceState: () => {},
    setOnboardingBundleState: () => {},
    ...overrides,
  };
}

describe('Phase 6B: Journal Service, Database v11 & Workspace Isolation', () => {
  let db: TempusDatabase;

  beforeEach(async () => {
    db = new TempusDatabase(`tempus_journal_test_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it('uses Dexie version 11 with a journalEntries table enforcing [workspaceId+date]', async () => {
    expect(DATABASE_VERSION).toBeGreaterThanOrEqual(11);
    const { workspace } = await createWorkspace({ name: 'Journal DB WS' }, db);

    const first = await saveJournalDraft(
      workspace.id,
      '2026-12-20',
      { ...emptyJournalContent(), tasksPerformed: 'Built database schema.' },
      db,
    );
    const second = await saveJournalDraft(
      workspace.id,
      '2026-12-20',
      { ...emptyJournalContent(), tasksPerformed: 'Updated database schema.' },
      db,
    );

    expect(second.id).toBe(first.id);
    const all = await listJournalEntries(workspace.id, db);
    expect(all).toHaveLength(1);
    expect(all[0].tasksPerformed).toBe('Updated database schema.');
  });

  it('isolates journal entries strictly by workspace', async () => {
    const { workspace: wsA } = await createWorkspace({ name: 'WS A' }, db);
    const otherWorkspaceId = `ws-other-${Math.random().toString(36).slice(2)}`;

    const entryA = await saveJournalDraft(
      wsA.id,
      '2026-12-18',
      { ...emptyJournalContent(), tasksPerformed: 'Workspace A task' },
      db,
    );
    const entryB = await saveJournalDraft(
      otherWorkspaceId,
      '2026-12-18',
      { ...emptyJournalContent(), tasksPerformed: 'Workspace B task' },
      db,
    );

    expect(entryA.id).not.toBe(entryB.id);
    expect(await listJournalEntries(wsA.id, db)).toHaveLength(1);
    expect(await listJournalEntries(otherWorkspaceId, db)).toHaveLength(1);

    // Deleting WS A entry ID from WS B scope must reject and NOT remove WS A's record
    await expect(deleteJournalEntry(otherWorkspaceId, entryA.id, db)).rejects.toThrow(
      'Journal entry not found in this workspace.',
    );
    expect(await getJournalEntryByDate(wsA.id, '2026-12-18', db)).not.toBeNull();

    // Deleting in correct scope removes it
    await deleteJournalEntry(wsA.id, entryA.id, db);
    expect(await getJournalEntryByDate(wsA.id, '2026-12-18', db)).toBeNull();
    expect(await getJournalEntryByDate(otherWorkspaceId, '2026-12-18', db)).not.toBeNull();
  });

  it('handles Draft -> Completed lifecycle, requires Tasks Performed, and marks editedAt on post-completion edits', async () => {
    const { workspace } = await createWorkspace({ name: 'Lifecycle WS' }, db);

    const draft = await saveJournalDraft(
      workspace.id,
      '2026-12-19',
      { ...emptyJournalContent(), learnings: 'Learned IndexedDB transactions.' },
      db,
    );
    expect(draft.status).toBe('draft');
    expect(draft.completedAt).toBeNull();
    expect(isJournalEntryEdited(draft)).toBe(false);

    // Unchanged save skips timestamp bump
    const unchanged = await saveJournalDraft(
      workspace.id,
      '2026-12-19',
      { ...emptyJournalContent(), learnings: 'Learned IndexedDB transactions.' },
      db,
    );
    expect(unchanged.updatedAt).toBe(draft.updatedAt);

    // Cannot complete without Tasks Performed
    await expect(
      markJournalEntryCompleted(
        workspace.id,
        '2026-12-19',
        { ...emptyJournalContent(), tasksPerformed: '   ' },
        db,
      ),
    ).rejects.toBeInstanceOf(JournalValidationError);

    const completed = await markJournalEntryCompleted(
      workspace.id,
      '2026-12-19',
      {
        ...emptyJournalContent(),
        tasksPerformed: 'Implemented offline journal service.',
        learnings: 'Learned IndexedDB transactions.',
      },
      db,
    );
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBeTruthy();
    expect(isJournalEntryEdited(completed)).toBe(false);

    // Editing a completed entry keeps Completed status and sets editedAt
    const edited = await saveJournalDraft(
      workspace.id,
      '2026-12-19',
      {
        ...emptyJournalContent(),
        tasksPerformed: 'Implemented offline journal service and unit tests.',
        learnings: 'Learned IndexedDB transactions.',
      },
      db,
    );
    expect(edited.status).toBe('completed');
    expect(edited.editedAt).toBeTruthy();
    expect(isJournalEntryEdited(edited)).toBe(true);
  });
});

describe('Phase 6B: Journal Calculations, Streak & Filtering', () => {
  function makeEntry(
    date: string,
    status: 'draft' | 'completed',
    partial?: Partial<JournalEntryRecord>,
  ): JournalEntryRecord {
    return {
      id: `entry-${date}`,
      workspaceId: 'ws-1',
      date,
      tasksPerformed: partial?.tasksPerformed ?? `Tasks for ${date}`,
      learnings: partial?.learnings ?? '',
      challenges: partial?.challenges ?? '',
      dailyReflection: partial?.dailyReflection ?? '',
      additionalNotes: partial?.additionalNotes ?? '',
      status,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      completedAt: status === 'completed' ? '2026-12-01T01:00:00.000Z' : null,
      editedAt: null,
    };
  }

  it('computes consecutive completed-day streak without skipping weekends and excludes drafts', () => {
    expect(subtractLocalDays('2027-01-01', 1)).toBe('2026-12-31');
    expect(subtractLocalDays('2024-03-01', 1)).toBe('2024-02-29'); // leap year

    // Dec 2026 -> Jan 2027 boundary across weekend
    const entries = [
      makeEntry('2027-01-02', 'completed'), // Sat
      makeEntry('2027-01-01', 'completed'), // Fri
      makeEntry('2026-12-31', 'completed'), // Thu
      makeEntry('2026-12-30', 'draft'), // Draft breaks streak
      makeEntry('2026-12-29', 'completed'),
    ];
    const stats = calculateJournalStatistics(entries, '2027-01-02');
    expect(stats.totalEntries).toBe(5);
    expect(stats.completedEntries).toBe(4);
    expect(stats.draftEntries).toBe(1);
    expect(stats.currentStreakDays).toBe(3);

    // Anchored to yesterday when today has no completed entry
    const yesterdayStats = calculateJournalStatistics(entries, '2027-01-03');
    expect(yesterdayStats.currentStreakDays).toBe(3);

    // Gap of 2 days resets streak to 0
    const brokenStats = calculateJournalStatistics(entries, '2027-01-04');
    expect(brokenStats.currentStreakDays).toBe(0);
  });

  it('searches across all five sections and combines status/month/year/sort filters', () => {
    const entries = [
      makeEntry('2026-11-10', 'completed', { tasksPerformed: 'Alpha task', learnings: 'Hooks' }),
      makeEntry('2026-12-05', 'draft', { challenges: 'Rate limit bug' }),
      makeEntry('2026-12-12', 'completed', { dailyReflection: 'Great teamwork' }),
      makeEntry('2026-12-20', 'completed', { additionalNotes: 'Follow up with mentor' }),
    ];

    expect(
      filterAndSortJournalEntries(entries, {
        search: 'hooks',
        status: 'all',
        month: null,
        year: null,
        sortOrder: 'newest',
      }).map((e) => e.date),
    ).toEqual(['2026-11-10']);

    expect(
      filterAndSortJournalEntries(entries, {
        search: 'rate limit',
        status: 'draft',
        month: 11,
        year: 2026,
        sortOrder: 'newest',
      }).map((e) => e.date),
    ).toEqual(['2026-12-05']);

    expect(
      filterAndSortJournalEntries(entries, {
        search: 'teamwork',
        status: 'completed',
        month: 11,
        year: 2026,
        sortOrder: 'newest',
      }).map((e) => e.date),
    ).toEqual(['2026-12-12']);

    expect(
      filterAndSortJournalEntries(entries, {
        search: 'mentor',
        status: 'all',
        month: null,
        year: null,
        sortOrder: 'newest',
      }).map((e) => e.date),
    ).toEqual(['2026-12-20']);

    // Sorting
    expect(
      filterAndSortJournalEntries(entries, {
        search: '',
        status: 'all',
        month: null,
        year: null,
        sortOrder: 'oldest',
      }).map((e) => e.date),
    ).toEqual(['2026-11-10', '2026-12-05', '2026-12-12', '2026-12-20']);
  });
});

describe('Phase 6B: Journal Backup & Restore', () => {
  let db: TempusDatabase;

  beforeEach(async () => {
    db = new TempusDatabase(`tempus_journal_backup_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it('exports and restores journal entries with workspace isolation and backward compatibility', async () => {
    const { workspace } = await createWorkspace({ name: 'Backup WS' }, db);
    await markJournalEntryCompleted(
      workspace.id,
      '2026-12-15',
      {
        tasksPerformed: 'Designed API contract.',
        learnings: 'REST basics',
        challenges: 'Pagination',
        dailyReflection: 'Solid day',
        additionalNotes: 'Share tomorrow',
      },
      db,
    );

    const exported = await exportWorkspaceBackup(workspace.id, db);
    expect(exported.payload.extensions?.journal?.entries).toHaveLength(1);

    // Restore into a fresh workspace DB
    const db2 = new TempusDatabase(`tempus_journal_restore_${Math.random().toString(36).slice(2)}`);
    await db2.open();
    try {
      await restoreWorkspaceBackup(exported.payload, { allowReplaceExisting: true }, db2);
      const restoredEntries = await listJournalEntries(workspace.id, db2);
      expect(restoredEntries).toHaveLength(1);
      expect(restoredEntries[0].tasksPerformed).toBe('Designed API contract.');
      expect(restoredEntries[0].status).toBe('completed');

      // Backward compatibility: older backup without extensions.journal still restores
      const legacyPayload = structuredClone(exported.payload);
      if (legacyPayload.extensions) {
        delete legacyPayload.extensions.journal;
      }
      const db3 = new TempusDatabase(`tempus_journal_legacy_${Math.random().toString(36).slice(2)}`);
      try {
        await restoreWorkspaceBackup(legacyPayload, { allowReplaceExisting: true }, db3);
        expect(await listJournalEntries(workspace.id, db3)).toHaveLength(0);
      } finally {
        if (db3.isOpen()) db3.close();
        await Dexie.delete(db3.name);
      }
    } finally {
      db2.close();
      await Dexie.delete(db2.name);
    }
  });
});

describe('Phase 6B: JournalPage, Calendar & Dashboard UI Integration', () => {
  beforeEach(async () => {
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
    await sharedDb.open();
  });

  afterEach(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (sharedDb.isOpen()) sharedDb.close();
    await Dexie.delete(sharedDb.name);
  });

  it('completes into read mode, hides empty optional sections, edits with Edited badge, cancels safely, and deletes with confirmation', async () => {
    const { workspace } = await createWorkspace({ name: 'Journal UI WS' }, sharedDb);
    const wsValue = makeWorkspaceContextValue(workspace);

    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/journal?date=2026-12-20']}>
            <Routes>
              <Route path="/app/journal" element={<JournalPage />} />
            </Routes>
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    // Editor opens for requested date in edit mode
    await waitFor(() => {
      expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();
    });

    // No blank record auto-created in IndexedDB
    expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(0);

    // Attempting completion without Tasks Performed shows validation error & stays in edit mode
    fireEvent.click(screen.getByRole('button', { name: /Mark as Completed/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Tasks Performed is required/i);
    });
    expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();

    // Type Tasks Performed + Learnings -> wait for debounced autosave (remains editable as Draft)
    const tasksField = screen.getByLabelText(/Tasks Performed/i);
    fireEvent.change(tasksField, { target: { value: 'Completed onboarding documentation.' } });
    fireEvent.change(screen.getByLabelText(/Learnings/i), {
      target: { value: 'Learned Dexie compound indexes.' },
    });

    await waitFor(
      () => {
        expect(screen.getByText('Saved')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(1);
    expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();

    // Mark as Completed -> automatically switches to READ MODE
    fireEvent.click(screen.getByRole('button', { name: /Mark as Completed/i }));
    const readArticle = await screen.findByRole('article', { name: /Saved journal entry/i });
    expect(screen.queryByLabelText(/Tasks Performed/i)).not.toBeInTheDocument();
    expect(within(readArticle).getByText('Completed onboarding documentation.')).toBeInTheDocument();
    expect(within(readArticle).getByText('Learned Dexie compound indexes.')).toBeInTheDocument();
    // Empty optional sections are NOT rendered in read mode
    expect(within(readArticle).queryByRole('heading', { name: 'Challenges' })).not.toBeInTheDocument();
    expect(within(readArticle).queryByRole('heading', { name: 'Daily Reflection' })).not.toBeInTheDocument();
    expect(within(readArticle).queryByRole('heading', { name: 'Additional Notes' })).not.toBeInTheDocument();

    // Edit Entry returns to edit mode; Cancel returns to read mode discarding unsaved edits
    fireEvent.click(screen.getByRole('button', { name: /Edit Entry/i }));
    const editTasksField = screen.getByLabelText(/Tasks Performed/i);
    fireEvent.change(editTasksField, { target: { value: 'Unsaved temporary change' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const readAfterCancel = await screen.findByRole('article', { name: /Saved journal entry/i });
    expect(within(readAfterCancel).getByText('Completed onboarding documentation.')).toBeInTheDocument();
    expect(within(readAfterCancel).queryByText('Unsaved temporary change')).not.toBeInTheDocument();

    // Editing and saving a completed entry preserves Completed status, sets Edited badge, returns to read mode
    fireEvent.click(screen.getByRole('button', { name: /Edit Entry/i }));
    fireEvent.change(screen.getByLabelText(/Tasks Performed/i), {
      target: { value: 'Completed onboarding documentation and review.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Completed Entry/i }));
    const readAfterEdit = await screen.findByRole('article', { name: /Saved journal entry/i });
    expect(within(readAfterEdit).getByText('Completed onboarding documentation and review.')).toBeInTheDocument();
    expect(screen.getAllByText('Completed').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Edited').length).toBeGreaterThanOrEqual(1);

    // Delete with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Delete Entry' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(async () => {
      expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(0);
    });
  }, 15000);

  it('keeps edit mode and preserves unsaved content if completing fails to save', async () => {
    const { workspace } = await createWorkspace({ name: 'Save Error WS' }, sharedDb);
    const wsValue = makeWorkspaceContextValue(workspace);
    const spy = vi
      .spyOn(journalService, 'markJournalEntryCompleted')
      .mockRejectedValueOnce(new Error('Disk quota exceeded'));

    try {
      render(
        <ThemeProvider>
          <WorkspaceContext.Provider value={wsValue}>
            <MemoryRouter initialEntries={['/app/journal?date=2026-12-21']}>
              <Routes>
                <Route path="/app/journal" element={<JournalPage />} />
              </Routes>
            </MemoryRouter>
          </WorkspaceContext.Provider>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();
      });

      const tasksField = screen.getByLabelText(/Tasks Performed/i);
      fireEvent.change(tasksField, { target: { value: 'Critical unsaved work notes.' } });
      fireEvent.click(screen.getByRole('button', { name: /Mark as Completed/i }));

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/Disk quota exceeded/i);
      });

      // Must remain in edit mode with user content intact
      expect(screen.queryByRole('article', { name: /Saved journal entry/i })).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Tasks Performed/i)).toHaveValue('Critical unsaved work notes.');
    } finally {
      spy.mockRestore();
    }
  });

  it('navigates from Dashboard Create Today’s Journal and Calendar Create Journal Entry without creating blank rows', async () => {
    const today = getTodayLocalIso();
    const { workspace } = await createWorkspace({ name: 'Nav Journal WS' }, sharedDb);
    const wsValue = makeWorkspaceContextValue(workspace);

    // Dashboard -> Create Today's Journal -> Journal editor opens for today
    const dash = render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/dashboard']}>
            <Routes>
              <Route path="/app/dashboard" element={<DashboardPage />} />
              <Route path="/app/journal" element={<JournalPage />} />
            </Routes>
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    const createTodayLink = await screen.findByRole('link', { name: /Create Today's Journal/i });
    expect(createTodayLink).toHaveAttribute('href', `/app/journal?date=${today}`);
    fireEvent.click(createTodayLink);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Daily Journal' })).toBeInTheDocument();
      expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(today))).toBeInTheDocument();
    });
    expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(0);
    dash.unmount();

    // Calendar -> Create Journal Entry -> Journal editor opens for selected date without blank row
    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/calendar']}>
            <Routes>
              <Route path="/app/calendar" element={<CalendarPage />} />
              <Route path="/app/journal" element={<JournalPage />} />
            </Routes>
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    const createFromCalLink = await screen.findByRole('link', { name: /Create Journal Entry/i });
    expect(createFromCalLink).toHaveAttribute('href', `/app/journal?date=${today}`);
    fireEvent.click(createFromCalLink);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Daily Journal' })).toBeInTheDocument();
      expect(screen.getByLabelText(/Tasks Performed/i)).toBeInTheDocument();
    });
    expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(0);
  });

  it('opens existing completed entry in read mode via ?date= and avoids duplicates when clicking Create Journal Entry', async () => {
    const { workspace } = await createWorkspace({ name: 'Existing Entry WS' }, sharedDb);
    await markJournalEntryCompleted(
      workspace.id,
      '2026-12-18',
      { ...emptyJournalContent(), tasksPerformed: 'Existing completed log.' },
      sharedDb,
    );
    const wsValue = makeWorkspaceContextValue(workspace);

    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/journal?date=2026-12-18']}>
            <Routes>
              <Route path="/app/journal" element={<JournalPage />} />
            </Routes>
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    const existingArticle = await screen.findByRole('article', { name: /Saved journal entry/i });
    expect(within(existingArticle).getByText('Existing completed log.')).toBeInTheDocument();

    // Clicking header Create Journal Entry on the same date re-opens the existing entry (still 1 record)
    fireEvent.click(screen.getByRole('button', { name: /Create Journal Entry/i }));
    await waitFor(() => {
      expect(screen.getByRole('article', { name: /Saved journal entry/i })).toBeInTheDocument();
    });
    expect(await listJournalEntries(workspace.id, sharedDb)).toHaveLength(1);
  });

  it('shows journal indicator and View Journal action on CalendarPage without altering attendance KPIs', async () => {
    const today = getTodayLocalIso();
    const { workspace } = await createWorkspace({ name: 'Cal Journal WS' }, sharedDb);
    await markJournalEntryCompleted(
      workspace.id,
      today,
      { ...emptyJournalContent(), tasksPerformed: 'Paired with senior engineer.' },
      sharedDb,
    );
    const wsValue = makeWorkspaceContextValue(workspace);

    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/calendar']}>
            <CalendarPage />
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /View Journal/i })).toHaveAttribute(
        'href',
        `/app/journal?date=${today}`,
      );
    });
    expect(screen.getByLabelText(new RegExp(`${today}.*Journal Completed`))).toBeInTheDocument();
  });

  it('shows Daily Journal widget on DashboardPage with Draft Continue Writing and Create Today CTA', async () => {
    const today = getTodayLocalIso();
    const yesterday = subtractLocalDays(today, 1);
    const { workspace } = await createWorkspace({ name: 'Dash Journal WS' }, sharedDb);
    await saveJournalDraft(
      workspace.id,
      yesterday,
      { ...emptyJournalContent(), tasksPerformed: 'Started frontend refactor.' },
      sharedDb,
    );
    const wsValue = makeWorkspaceContextValue(workspace);

    render(
      <ThemeProvider>
        <WorkspaceContext.Provider value={wsValue}>
          <MemoryRouter initialEntries={['/app/dashboard']}>
            <DashboardPage />
          </MemoryRouter>
        </WorkspaceContext.Provider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Continue Writing/i })).toHaveAttribute(
        'href',
        `/app/journal?date=${yesterday}`,
      );
    });
    expect(screen.getByText(/Started frontend refactor/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create Today's Journal/i })).toHaveAttribute(
      'href',
      `/app/journal?date=${today}`,
    );
  });
});
