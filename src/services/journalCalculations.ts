import type {
  JournalContentFields,
  JournalEntryRecord,
  JournalFilterOptions,
  JournalStatistics,
} from '../types/journal';
import { formatLocalIsoDate, getTodayLocalIso, parseLocalIsoDate } from './calendarCalculations';

export function emptyJournalContent(): JournalContentFields {
  return {
    tasksPerformed: '',
    learnings: '',
    challenges: '',
    dailyReflection: '',
    additionalNotes: '',
  };
}

export function extractJournalContent(entry: JournalEntryRecord | null | undefined): JournalContentFields {
  if (!entry) return emptyJournalContent();
  return {
    tasksPerformed: entry.tasksPerformed,
    learnings: entry.learnings,
    challenges: entry.challenges,
    dailyReflection: entry.dailyReflection,
    additionalNotes: entry.additionalNotes,
  };
}

export function isJournalContentEqual(a: JournalContentFields, b: JournalContentFields): boolean {
  return (
    a.tasksPerformed === b.tasksPerformed &&
    a.learnings === b.learnings &&
    a.challenges === b.challenges &&
    a.dailyReflection === b.dailyReflection &&
    a.additionalNotes === b.additionalNotes
  );
}

export function isJournalEntryEdited(entry: JournalEntryRecord): boolean {
  return entry.status === 'completed' && Boolean(entry.editedAt);
}

/**
 * Steps a YYYY-MM-DD local date backward by `days` without timezone drift.
 */
export function subtractLocalDays(dateStr: string, days: number): string {
  const dt = parseLocalIsoDate(dateStr);
  dt.setDate(dt.getDate() - days);
  return formatLocalIsoDate(dt);
}

/**
 * Computes journal statistics including the consecutive calendar-day writing streak.
 * Streak rules:
 * - Only Completed entries count (Drafts do NOT count).
 * - Uses actual calendar dates (never skips weekends or holidays).
 * - Never uses attendance records.
 * - Counts backward from `todayIso` if completed today, else from yesterday if completed yesterday.
 */
export function calculateJournalStatistics(
  entries: JournalEntryRecord[],
  todayIso: string = getTodayLocalIso(),
): JournalStatistics {
  let completedEntries = 0;
  let draftEntries = 0;
  const completedDates = new Set<string>();

  for (const entry of entries) {
    if (entry.status === 'completed') {
      completedEntries += 1;
      completedDates.add(entry.date);
    } else {
      draftEntries += 1;
    }
  }

  let currentStreakDays = 0;
  let cursor = completedDates.has(todayIso)
    ? todayIso
    : completedDates.has(subtractLocalDays(todayIso, 1))
      ? subtractLocalDays(todayIso, 1)
      : null;

  while (cursor && completedDates.has(cursor)) {
    currentStreakDays += 1;
    cursor = subtractLocalDays(cursor, 1);
  }

  return {
    totalEntries: entries.length,
    completedEntries,
    draftEntries,
    currentStreakDays,
  };
}

/**
 * Filters and sorts journal entries strictly offline across all five sections.
 */
export function filterAndSortJournalEntries(
  entries: JournalEntryRecord[],
  filters: JournalFilterOptions,
): JournalEntryRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = entries.filter((entry) => {
    if (filters.status !== 'all' && entry.status !== filters.status) {
      return false;
    }
    if (filters.year !== null) {
      const y = Number(entry.date.slice(0, 4));
      if (y !== filters.year) return false;
    }
    if (filters.month !== null) {
      const m = Number(entry.date.slice(5, 7)) - 1;
      if (m !== filters.month) return false;
    }
    if (q) {
      const haystack = [
        entry.date,
        entry.tasksPerformed,
        entry.learnings,
        entry.challenges,
        entry.dailyReflection,
        entry.additionalNotes,
      ]
        .join('\n')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) =>
    filters.sortOrder === 'oldest'
      ? a.date.localeCompare(b.date)
      : b.date.localeCompare(a.date),
  );
}

/**
 * Generates a short single-line preview of Tasks Performed for timelines & widgets.
 */
export function getTasksPreview(tasksPerformed: string, maxLength: number = 96): string {
  const clean = tasksPerformed.replace(/\s+/g, ' ').trim();
  if (!clean) return 'No tasks written yet.';
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Formats a YYYY-MM-DD local date into a friendly readable heading.
 */
export function formatJournalDateHeading(dateStr: string): string {
  const dt = parseLocalIsoDate(dateStr);
  return dt.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getJournalWeekday(dateStr: string): string {
  const dt = parseLocalIsoDate(dateStr);
  return dt.toLocaleDateString(undefined, { weekday: 'long' });
}

/**
 * Returns the latest journal entry by calendar date (YYYY-MM-DD descending).
 */
export function getLatestJournalEntry(
  entries: JournalEntryRecord[],
): JournalEntryRecord | null {
  if (entries.length === 0) return null;
  let latest = entries[0];
  for (let i = 1; i < entries.length; i += 1) {
    if (
      entries[i].date > latest.date ||
      (entries[i].date === latest.date && entries[i].updatedAt > latest.updatedAt)
    ) {
      latest = entries[i];
    }
  }
  return latest;
}
