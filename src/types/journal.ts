export type JournalStatus = 'draft' | 'completed';

export interface JournalContentFields {
  tasksPerformed: string;
  learnings: string;
  challenges: string;
  dailyReflection: string;
  additionalNotes: string;
}

export interface JournalEntryRecord extends JournalContentFields {
  id: string;
  workspaceId: string;
  date: string; // YYYY-MM-DD (local)
  status: JournalStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  editedAt: string | null;
}

export type JournalSortOrder = 'newest' | 'oldest';

export type JournalStatusFilter = 'all' | JournalStatus;

export interface JournalFilterOptions {
  search: string;
  status: JournalStatusFilter;
  month: number | null; // 0-indexed (0 = Jan, 11 = Dec), null = all
  year: number | null; // null = all
  sortOrder: JournalSortOrder;
}

export interface JournalStatistics {
  totalEntries: number;
  completedEntries: number;
  draftEntries: number;
  currentStreakDays: number;
}

export interface TempusBackupJournalEntry extends JournalContentFields {
  id: string;
  date: string;
  status: JournalStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  editedAt: string | null;
}

export interface TempusBackupJournal {
  entries: TempusBackupJournalEntry[];
}
