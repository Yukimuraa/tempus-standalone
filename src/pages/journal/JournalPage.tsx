import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { useWorkspace } from '../../hooks/useWorkspace';
import { getTodayLocalIso } from '../../services/calendarCalculations';
import {
  calculateJournalStatistics,
  emptyJournalContent,
  extractJournalContent,
  filterAndSortJournalEntries,
  formatJournalDateHeading,
  getJournalWeekday,
  getTasksPreview,
  isJournalContentEqual,
  isJournalEntryEdited,
} from '../../services/journalCalculations';
import {
  deleteJournalEntry,
  getJournalEntryByDate,
  JournalValidationError,
  listJournalEntries,
  markJournalEntryCompleted,
  saveJournalDraft,
} from '../../services/journalService';
import type {
  JournalContentFields,
  JournalEntryRecord,
  JournalSortOrder,
  JournalStatusFilter,
} from '../../types/journal';
import styles from './JournalPage.module.css';

type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';
type EditorMode = 'read' | 'edit';

const AUTOSAVE_DEBOUNCE_MS = 850;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface AutoGrowTextareaProps {
  id: string;
  className: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  minHeightPx: number;
}

function AutoGrowTextarea({
  id,
  className,
  placeholder,
  value,
  onChange,
  minHeightPx,
}: AutoGrowTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.max(minHeightPx, el.scrollHeight);
    el.style.height = `${nextHeight}px`;
  }, [value, minHeightPx]);

  return (
    <textarea
      ref={ref}
      id={id}
      className={className}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ minHeight: `${minHeightPx}px` }}
    />
  );
}

export function JournalPage() {
  const { workspace } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const todayIso = useMemo(() => getTodayLocalIso(), []);
  const [entries, setEntries] = useState<JournalEntryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<JournalStatusFilter>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<JournalSortOrder>('newest');

  // Editor state
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<EditorMode>('edit');
  const [draft, setDraft] = useState<JournalContentFields>(emptyJournalContent());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  // Create entry date picker
  const [newEntryDate, setNewEntryDate] = useState(todayIso);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<JournalEntryRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Race-safe autosave & focus refs
  const editorPanelRef = useRef<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const saveSeqRef = useRef(0);
  const inFlightSaveRef = useRef<Promise<void> | null>(null);
  const latestDateRef = useRef<string | null>(null);
  const latestDraftRef = useRef<JournalContentFields>(emptyJournalContent());
  const lastSavedContentRef = useRef<JournalContentFields>(emptyJournalContent());
  const dirtyRef = useRef(false);
  const mountedRef = useRef(true);

  latestDateRef.current = activeDate;
  latestDraftRef.current = draft;

  const workspaceId = workspace?.id ?? null;

  const clearPendingTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scrollEditorIntoView = () => {
    const el = editorPanelRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Load workspace entries list once per workspace
  useEffect(() => {
    mountedRef.current = true;
    if (!workspaceId) {
      setEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    void listJournalEntries(workspaceId)
      .then((list) => {
        if (mountedRef.current) {
          setEntries(list);
        }
      })
      .catch(() => {
        if (mountedRef.current) {
          setEntries([]);
        }
      })
      .finally(() => {
        if (mountedRef.current) {
          setLoading(false);
        }
      });

    return () => {
      mountedRef.current = false;
    };
  }, [workspaceId]);

  const performSave = useCallback(
    async (targetDate: string, content: JournalContentFields): Promise<boolean> => {
      if (!workspaceId) return false;
      if (isJournalContentEqual(content, lastSavedContentRef.current)) {
        dirtyRef.current = false;
        if (mountedRef.current) setSaveStatus('saved');
        return true;
      }

      const seq = ++saveSeqRef.current;
      if (mountedRef.current) {
        setSaveStatus('saving');
        setSaveError(null);
      }

      const promise = (async () => {
        try {
          const saved = await saveJournalDraft(workspaceId, targetDate, content);
          // Ignore stale save completion if a newer edit/save has started
          if (seq !== saveSeqRef.current) return;
          if (latestDateRef.current === targetDate) {
            lastSavedContentRef.current = extractJournalContent(saved);
            dirtyRef.current = !isJournalContentEqual(
              latestDraftRef.current,
              lastSavedContentRef.current,
            );
            if (mountedRef.current) {
              setSaveStatus(dirtyRef.current ? 'unsaved' : 'saved');
            }
          }
          if (mountedRef.current) {
            setEntries((prev) => {
              const others = prev.filter((e) => e.id !== saved.id && e.date !== saved.date);
              return [saved, ...others].sort((a, b) => b.date.localeCompare(a.date));
            });
          }
        } catch (err) {
          if (seq !== saveSeqRef.current) return;
          if (mountedRef.current) {
            setSaveStatus('error');
            setSaveError(
              err instanceof Error ? err.message : 'Unable to save journal entry locally.',
            );
          }
        }
      })();

      inFlightSaveRef.current = promise;
      await promise;
      if (inFlightSaveRef.current === promise) {
        inFlightSaveRef.current = null;
      }
      return seq === saveSeqRef.current && !dirtyRef.current;
    },
    [workspaceId],
  );

  // Flush pending edits before unmount
  useEffect(() => {
    return () => {
      clearPendingTimer();
      if (
        workspaceId &&
        dirtyRef.current &&
        latestDateRef.current &&
        !isJournalContentEqual(latestDraftRef.current, lastSavedContentRef.current)
      ) {
        void saveJournalDraft(workspaceId, latestDateRef.current, latestDraftRef.current).catch(
          () => {},
        );
      }
    };
  }, [workspaceId]);

  const openDate = useCallback(
    async (dateStr: string, options?: { scrollToEditor?: boolean }) => {
      if (!workspaceId || !ISO_DATE_RE.test(dateStr)) return;

      clearPendingTimer();
      if (inFlightSaveRef.current) {
        await inFlightSaveRef.current;
      }
      // Flush any unsaved edits on previous entry before switching dates
      if (
        dirtyRef.current &&
        latestDateRef.current &&
        latestDateRef.current !== dateStr &&
        !isJournalContentEqual(latestDraftRef.current, lastSavedContentRef.current)
      ) {
        await performSave(latestDateRef.current, latestDraftRef.current);
      }

      // Always read the latest persisted state from IndexedDB so duplicates never occur
      // and newly saved entries are never missed due to stale React state.
      let existing: JournalEntryRecord | null = null;
      try {
        existing = await getJournalEntryByDate(workspaceId, dateStr);
      } catch (err) {
        if (!mountedRef.current) return;
        setSaveStatus('error');
        setSaveError(err instanceof Error ? err.message : 'Unable to load journal entry.');
        return;
      }
      if (!mountedRef.current) return;

      const nextContent = extractJournalContent(existing);
      setActiveDate(dateStr);
      setNewEntryDate(dateStr);
      setDraft(nextContent);
      lastSavedContentRef.current = nextContent;
      dirtyRef.current = false;
      setSaveError(null);
      setValidationError(null);
      setSaveStatus(existing ? 'saved' : 'idle');
      setEditorMode(existing?.status === 'completed' ? 'read' : 'edit');
      setMobileShowEditor(true);

      if (existing) {
        setEntries((prev) => {
          const others = prev.filter((e) => e.id !== existing.id && e.date !== existing.date);
          return [existing, ...others].sort((a, b) => b.date.localeCompare(a.date));
        });
      }

      if (options?.scrollToEditor) {
        window.requestAnimationFrame(scrollEditorIntoView);
      }
    },
    [workspaceId, performSave],
  );

  // Handle incoming ?date=YYYY-MM-DD query param (Dashboard, Calendar, or direct navigation)
  const requestedDate = searchParams.get('date');
  useEffect(() => {
    if (!workspaceId || !requestedDate || !ISO_DATE_RE.test(requestedDate)) return;
    void openDate(requestedDate, { scrollToEditor: true }).finally(() => {
      if (mountedRef.current) {
        setSearchParams({}, { replace: true });
      }
    });
  }, [workspaceId, requestedDate, openDate, setSearchParams]);

  const scheduleAutosave = (targetDate: string, nextContent: JournalContentFields) => {
    clearPendingTimer();
    if (isJournalContentEqual(nextContent, lastSavedContentRef.current)) {
      dirtyRef.current = false;
      setSaveStatus(entries.some((e) => e.date === targetDate) ? 'saved' : 'idle');
      return;
    }
    dirtyRef.current = true;
    setSaveStatus('unsaved');
    setSaveError(null);

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void performSave(targetDate, latestDraftRef.current);
    }, AUTOSAVE_DEBOUNCE_MS);
  };

  const handleCreateEntry = (dateOverride?: string) => {
    const candidate = dateOverride ?? newEntryDate;
    const targetDate = ISO_DATE_RE.test(candidate) ? candidate : todayIso;
    setNewEntryDate(targetDate);
    void openDate(targetDate, { scrollToEditor: true });
  };

  const handleFieldChange = <K extends keyof JournalContentFields>(
    key: K,
    value: JournalContentFields[K],
  ) => {
    if (!activeDate) return;
    if (key === 'tasksPerformed' && value.trim().length > 0) {
      setValidationError(null);
    }
    const next = { ...draft, [key]: value };
    setDraft(next);
    scheduleAutosave(activeDate, next);
  };

  const handleMarkCompleted = async () => {
    if (!workspaceId || !activeDate) return;
    setValidationError(null);
    setSaveError(null);

    if (draft.tasksPerformed.trim().length === 0) {
      setValidationError(
        'Tasks Performed is required before marking this journal entry as Completed.',
      );
      return;
    }

    clearPendingTimer();
    if (inFlightSaveRef.current) {
      await inFlightSaveRef.current;
    }

    const seq = ++saveSeqRef.current;
    setIsCompleting(true);
    setSaveStatus('saving');

    try {
      const completed = await markJournalEntryCompleted(workspaceId, activeDate, draft);
      if (seq !== saveSeqRef.current) return;
      const savedContent = extractJournalContent(completed);
      setDraft(savedContent);
      lastSavedContentRef.current = savedContent;
      dirtyRef.current = false;
      setSaveStatus('saved');
      setEntries((prev) => {
        const others = prev.filter((e) => e.id !== completed.id && e.date !== completed.date);
        return [completed, ...others].sort((a, b) => b.date.localeCompare(a.date));
      });
      // Switch to READ MODE only after IndexedDB save succeeds
      setEditorMode('read');
    } catch (err) {
      setSaveStatus('error');
      if (err instanceof JournalValidationError) {
        setValidationError(err.message);
      } else {
        setSaveError(err instanceof Error ? err.message : 'Unable to mark entry as completed.');
      }
    } finally {
      setIsCompleting(false);
    }
  };

  const handleStartEdit = () => {
    if (!activeEntry) return;
    const savedContent = extractJournalContent(activeEntry);
    setDraft(savedContent);
    lastSavedContentRef.current = savedContent;
    dirtyRef.current = false;
    setValidationError(null);
    setSaveError(null);
    setSaveStatus('saved');
    setEditorMode('edit');
  };

  const handleCancelEdit = () => {
    if (!activeEntry || activeEntry.status !== 'completed') return;
    clearPendingTimer();
    const savedContent = extractJournalContent(activeEntry);
    setDraft(savedContent);
    lastSavedContentRef.current = savedContent;
    dirtyRef.current = false;
    setValidationError(null);
    setSaveError(null);
    setSaveStatus('saved');
    setEditorMode('read');
  };

  const handleConfirmDelete = async () => {
    if (!workspaceId || !deleteTarget || isDeleting) return;
    setIsDeleting(true);
    clearPendingTimer();
    try {
      await deleteJournalEntry(workspaceId, deleteTarget.id);
      const deletedDate = deleteTarget.date;
      setEntries((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDeleteTarget(null);
      if (activeDate === deletedDate) {
        setActiveDate(null);
        setDraft(emptyJournalContent());
        lastSavedContentRef.current = emptyJournalContent();
        dirtyRef.current = false;
        setSaveStatus('idle');
        setEditorMode('edit');
        setMobileShowEditor(false);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to delete journal entry.');
    } finally {
      setIsDeleting(false);
    }
  };

  const stats = useMemo(
    () => calculateJournalStatistics(entries, todayIso),
    [entries, todayIso],
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>([Number(todayIso.slice(0, 4))]);
    for (const e of entries) {
      const y = Number(e.date.slice(0, 4));
      if (y >= 2000 && y <= 2100) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [entries, todayIso]);

  const filteredEntries = useMemo(
    () =>
      filterAndSortJournalEntries(entries, {
        search,
        status: statusFilter,
        month: monthFilter === 'all' ? null : Number(monthFilter),
        year: yearFilter === 'all' ? null : Number(yearFilter),
        sortOrder,
      }),
    [entries, search, statusFilter, monthFilter, yearFilter, sortOrder],
  );

  const activeEntry = activeDate ? entries.find((e) => e.date === activeDate) ?? null : null;
  const isReadMode = Boolean(activeEntry && activeEntry.status === 'completed' && editorMode === 'read');
  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    monthFilter !== 'all' ||
    yearFilter !== 'all';

  if (!workspace) return null;

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setMonthFilter('all');
    setYearFilter('all');
    setSortOrder('newest');
  };

  const optionalReadSections = activeEntry
    ? [
        { key: 'learnings', label: 'Learnings', value: activeEntry.learnings },
        { key: 'challenges', label: 'Challenges', value: activeEntry.challenges },
        { key: 'dailyReflection', label: 'Daily Reflection', value: activeEntry.dailyReflection },
        { key: 'additionalNotes', label: 'Additional Notes', value: activeEntry.additionalNotes },
      ].filter((section) => section.value.trim().length > 0)
    : [];

  return (
    <PageLayout
      title="Daily Journal"
      description="Document your daily OJT tasks, learnings, challenges, and reflections offline."
      actions={
        <div className={styles.createRow}>
          <input
            type="date"
            aria-label="Journal entry date"
            className={styles.input}
            style={{ width: 'auto' }}
            value={newEntryDate}
            onChange={(e) => setNewEntryDate(e.target.value)}
          />
          <Button variant="accent" size="sm" onClick={() => handleCreateEntry()}>
            <Plus size={14} aria-hidden="true" />
            <span>Create Journal Entry</span>
          </Button>
        </div>
      }
    >
      <div className={styles.stack}>
        {/* Journal Statistics */}
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Total Entries</span>
            <span className={styles.kpiValue}>{stats.totalEntries}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completed Entries</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {stats.completedEntries}
            </span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Draft Entries</span>
            <span className={styles.kpiValue}>{stats.draftEntries}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Current Writing Streak</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {stats.currentStreakDays} {stats.currentStreakDays === 1 ? 'day' : 'days'}
            </span>
          </div>
        </div>

        {/* Timeline + Editor Split */}
        <div className={styles.workspaceGrid}>
          {/* Left: Timeline */}
          <section
            className={`${styles.panel} ${mobileShowEditor ? styles.mobileHide : ''}`}
            aria-label="Journal timeline"
          >
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>Timeline ({filteredEntries.length})</h2>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Reset</span>
                </Button>
              )}
            </div>

            <div className={styles.filterStack}>
              <input
                type="search"
                aria-label="Search journal entries"
                className={styles.input}
                placeholder="Search tasks, learnings, notes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className={styles.filterRow}>
                <select
                  aria-label="Filter by status"
                  className={styles.select}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as JournalStatusFilter)}
                >
                  <option value="all">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="completed">Completed</option>
                </select>
                <select
                  aria-label="Sort journal entries"
                  className={styles.select}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as JournalSortOrder)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>
              <div className={styles.filterRow}>
                <select
                  aria-label="Filter by month"
                  className={styles.select}
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                >
                  <option value="all">All Months</option>
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={String(idx)}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by year"
                  className={styles.select}
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                >
                  <option value="all">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading ? (
              <div className={styles.emptyState}>Loading journal entries…</div>
            ) : entries.length === 0 ? (
              <div className={styles.emptyState}>
                <BookOpen size={26} aria-hidden="true" />
                <h3 className={styles.emptyTitle}>No journal entries yet</h3>
                <p>Start documenting your daily OJT activities and learnings.</p>
                <Button variant="accent" size="sm" onClick={() => handleCreateEntry(todayIso)}>
                  <Plus size={14} aria-hidden="true" />
                  <span>Create Journal Entry</span>
                </Button>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className={styles.emptyState}>
                <h3 className={styles.emptyTitle}>No matching entries</h3>
                <p>Try clearing your search or adjusting filters.</p>
              </div>
            ) : (
              <div className={styles.timelineList}>
                {filteredEntries.map((entry) => {
                  const isActive = activeDate === entry.date;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`${styles.timelineItem} ${
                        isActive ? styles.timelineItemActive : ''
                      }`}
                      onClick={() => void openDate(entry.date, { scrollToEditor: true })}
                    >
                      <div className={styles.timelineDateRow}>
                        <span className={styles.timelineDate}>
                          {formatJournalDateHeading(entry.date)}
                        </span>
                      </div>
                      <span className={styles.timelineWeekday}>
                        {getJournalWeekday(entry.date)} · {entry.date}
                      </span>
                      <span className={styles.timelinePreview}>
                        {getTasksPreview(entry.tasksPerformed)}
                      </span>
                      <div className={styles.badgeRow}>
                        <span
                          className={`${styles.badge} ${
                            entry.status === 'completed'
                              ? styles.badgeCompleted
                              : styles.badgeDraft
                          }`}
                        >
                          {entry.status === 'completed' ? (
                            <CheckCircle2 size={10} aria-hidden="true" />
                          ) : (
                            <Clock size={10} aria-hidden="true" />
                          )}
                          {entry.status === 'completed' ? 'Completed' : 'Draft'}
                        </span>
                        {isJournalEntryEdited(entry) && (
                          <span className={`${styles.badge} ${styles.badgeEdited}`}>Edited</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Entry Viewer / Editor */}
          <section
            ref={editorPanelRef}
            className={`${styles.panel} ${styles.editorPanel} ${!mobileShowEditor ? styles.mobileHide : ''}`}
            aria-label="Journal entry editor"
          >
            {!activeDate ? (
              <div className={styles.emptyState}>
                <BookOpen size={30} aria-hidden="true" />
                <h3 className={styles.emptyTitle}>Select or create a journal entry</h3>
                <p>Choose an entry from the timeline or create a new entry for a selected date.</p>
                <Button variant="accent" size="sm" onClick={() => handleCreateEntry(todayIso)}>
                  <Plus size={14} aria-hidden="true" />
                  <span>Write Today&apos;s Journal</span>
                </Button>
              </div>
            ) : (
              <>
                <div className={styles.editorHeader}>
                  <div className={styles.editorHeadingBlock}>
                    <div className={styles.mobileBackBtn}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setMobileShowEditor(false)}
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Back to Timeline</span>
                      </Button>
                    </div>
                    <h2 className={styles.editorDateTitle}>
                      {formatJournalDateHeading(activeDate)}
                    </h2>
                    <div className={styles.editorDateSub}>
                      {getJournalWeekday(activeDate)} · {activeDate}
                    </div>
                  </div>

                  <div className={styles.editorHeaderMeta}>
                    <div className={styles.badgeRow}>
                      <span
                        className={`${styles.badge} ${
                          activeEntry?.status === 'completed'
                            ? styles.badgeCompleted
                            : styles.badgeDraft
                        }`}
                      >
                        {activeEntry?.status === 'completed' ? (
                          <CheckCircle2 size={11} aria-hidden="true" />
                        ) : (
                          <Clock size={11} aria-hidden="true" />
                        )}
                        {activeEntry?.status === 'completed' ? 'Completed' : 'Draft'}
                      </span>
                      {activeEntry && isJournalEntryEdited(activeEntry) && (
                        <span className={`${styles.badge} ${styles.badgeEdited}`}>Edited</span>
                      )}
                    </div>

                    <div
                      className={`${styles.saveStatus} ${
                        saveStatus === 'saved'
                          ? styles.saveStatusSaved
                          : saveStatus === 'error'
                            ? styles.saveStatusError
                            : ''
                      }`}
                      role="status"
                    >
                      {saveStatus === 'saving' && (
                        <>
                          <Loader2 size={13} aria-hidden="true" />
                          <span>Saving...</span>
                        </>
                      )}
                      {saveStatus === 'unsaved' && <span>Unsaved changes</span>}
                      {saveStatus === 'saved' && (
                        <>
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>Saved</span>
                        </>
                      )}
                      {saveStatus === 'error' && (
                        <>
                          <AlertTriangle size={13} aria-hidden="true" />
                          <span>Save error</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {saveError && (
                  <div className={styles.alertBox} role="alert">
                    <span>{saveError}</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void performSave(activeDate, draft)}
                    >
                      Retry Save
                    </Button>
                  </div>
                )}

                {validationError && (
                  <div className={styles.alertBox} role="alert">
                    <span>{validationError}</span>
                  </div>
                )}

                {isReadMode && activeEntry ? (
                  /* READ MODE */
                  <article className={styles.readDocument} aria-label="Saved journal entry">
                    <div className={`${styles.readSection} ${styles.readSectionPrimary}`}>
                      <h3 className={styles.readSectionLabel}>Tasks Performed</h3>
                      <p className={styles.readSectionBody}>{activeEntry.tasksPerformed}</p>
                    </div>

                    {optionalReadSections.length > 0 && (
                      <div className={styles.readOptionalGrid}>
                        {optionalReadSections.map((section) => (
                          <div key={section.key} className={styles.readSection}>
                            <h3 className={styles.readSectionLabel}>{section.label}</h3>
                            <p className={styles.readSectionBody}>{section.value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ) : (
                  /* EDIT MODE */
                  <div className={styles.editorGrid}>
                    <div className={`${styles.sectionField} ${styles.fullWidth}`}>
                      <label htmlFor="journal-tasks" className={styles.fieldLabel}>
                        Tasks Performed <span className={styles.requiredMark}>*</span>
                      </label>
                      <AutoGrowTextarea
                        id="journal-tasks"
                        className={`${styles.textarea} ${styles.textareaPrimary}`}
                        placeholder="Describe the activities, deliverables, and responsibilities you completed today..."
                        value={draft.tasksPerformed}
                        onChange={(value) => handleFieldChange('tasksPerformed', value)}
                        minHeightPx={104}
                      />
                    </div>

                    <div className={styles.sectionField}>
                      <label htmlFor="journal-learnings" className={styles.fieldLabel}>
                        Learnings <span className={styles.optionalMark}>(optional)</span>
                      </label>
                      <AutoGrowTextarea
                        id="journal-learnings"
                        className={styles.textarea}
                        placeholder="New skills, tools, concepts, or workflows learned..."
                        value={draft.learnings}
                        onChange={(value) => handleFieldChange('learnings', value)}
                        minHeightPx={88}
                      />
                    </div>

                    <div className={styles.sectionField}>
                      <label htmlFor="journal-challenges" className={styles.fieldLabel}>
                        Challenges <span className={styles.optionalMark}>(optional)</span>
                      </label>
                      <AutoGrowTextarea
                        id="journal-challenges"
                        className={styles.textarea}
                        placeholder="Obstacles, technical issues, or questions encountered..."
                        value={draft.challenges}
                        onChange={(value) => handleFieldChange('challenges', value)}
                        minHeightPx={88}
                      />
                    </div>

                    <div className={styles.sectionField}>
                      <label htmlFor="journal-reflection" className={styles.fieldLabel}>
                        Daily Reflection <span className={styles.optionalMark}>(optional)</span>
                      </label>
                      <AutoGrowTextarea
                        id="journal-reflection"
                        className={styles.textarea}
                        placeholder="Progress, collaboration, and goals for tomorrow..."
                        value={draft.dailyReflection}
                        onChange={(value) => handleFieldChange('dailyReflection', value)}
                        minHeightPx={88}
                      />
                    </div>

                    <div className={styles.sectionField}>
                      <label htmlFor="journal-notes" className={styles.fieldLabel}>
                        Additional Notes <span className={styles.optionalMark}>(optional)</span>
                      </label>
                      <AutoGrowTextarea
                        id="journal-notes"
                        className={styles.textarea}
                        placeholder="Reminders, supervisor feedback, or reference links..."
                        value={draft.additionalNotes}
                        onChange={(value) => handleFieldChange('additionalNotes', value)}
                        minHeightPx={88}
                      />
                    </div>
                  </div>
                )}

                <div className={styles.editorFooter}>
                  <div>
                    {activeEntry && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(activeEntry)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Delete Entry</span>
                      </Button>
                    )}
                  </div>
                  <div className={styles.footerRight}>
                    {isReadMode ? (
                      <Button variant="primary" size="sm" onClick={handleStartEdit}>
                        <Pencil size={14} aria-hidden="true" />
                        <span>Edit Entry</span>
                      </Button>
                    ) : (
                      <>
                        {activeEntry?.status === 'completed' && (
                          <Button variant="secondary" size="sm" onClick={handleCancelEdit}>
                            Cancel
                          </Button>
                        )}
                        <Button
                          variant="accent"
                          size="sm"
                          disabled={isCompleting}
                          onClick={() => void handleMarkCompleted()}
                        >
                          <CheckCircle2 size={15} aria-hidden="true" />
                          <span>
                            {activeEntry?.status === 'completed'
                              ? 'Save Completed Entry'
                              : 'Mark as Completed'}
                          </span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="journal-delete-title"
          onClick={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
            <div className={styles.dialogHeader}>
              <h2 id="journal-delete-title" className={styles.dialogTitle}>
                Delete Journal Entry?
              </h2>
            </div>
            <div className={styles.dialogBody}>
              This will permanently delete your journal entry for{' '}
              <strong>
                {formatJournalDateHeading(deleteTarget.date)} ({deleteTarget.date})
              </strong>
              . This action cannot be undone.
            </div>
            <div className={styles.dialogFooter}>
              <Button
                variant="ghost"
                size="sm"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
