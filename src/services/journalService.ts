import { db, type TempusDatabase } from '../db/database';
import type { JournalContentFields, JournalEntryRecord } from '../types/journal';
import { isJournalContentEqual } from './journalCalculations';
import { generateWorkspaceId } from './workspaceKey';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class JournalValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JournalValidationError';
  }
}

export async function listJournalEntries(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<JournalEntryRecord[]> {
  const all = await database.journalEntries
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return all.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getJournalEntryByDate(
  workspaceId: string,
  date: string,
  database: TempusDatabase = db,
): Promise<JournalEntryRecord | null> {
  const found = await database.journalEntries
    .where('[workspaceId+date]')
    .equals([workspaceId, date])
    .first();
  return found ?? null;
}

export async function getJournalEntryById(
  workspaceId: string,
  entryId: string,
  database: TempusDatabase = db,
): Promise<JournalEntryRecord | null> {
  const found = await database.journalEntries.get(entryId);
  if (!found || found.workspaceId !== workspaceId) return null;
  return found;
}

/**
 * Creates or updates a journal entry for a workspace + local date.
 * Rules:
 * - Strictly enforces one entry per [workspaceId+date].
 * - New entries always start as `draft`.
 * - Editing an already `completed` entry keeps its status as `completed` and sets `editedAt`.
 * - Skips unnecessary DB writes when content has not changed.
 */
export async function saveJournalDraft(
  workspaceId: string,
  date: string,
  content: JournalContentFields,
  database: TempusDatabase = db,
): Promise<JournalEntryRecord> {
  const cleanDate = date.trim();
  if (!ISO_DATE_RE.test(cleanDate)) {
    throw new JournalValidationError('Please select a valid date (YYYY-MM-DD).');
  }

  return database.transaction('rw', database.journalEntries, async () => {
    const existing = await database.journalEntries
      .where('[workspaceId+date]')
      .equals([workspaceId, cleanDate])
      .first();

    const now = new Date().toISOString();

    if (existing) {
      if (isJournalContentEqual(existing, content)) {
        return existing;
      }
      const updated: JournalEntryRecord = {
        ...existing,
        tasksPerformed: content.tasksPerformed,
        learnings: content.learnings,
        challenges: content.challenges,
        dailyReflection: content.dailyReflection,
        additionalNotes: content.additionalNotes,
        // Preserve Completed status and record Edited timestamp
        editedAt: existing.status === 'completed' ? now : existing.editedAt,
        updatedAt: now,
      };
      await database.journalEntries.put(updated);
      return updated;
    }

    const created: JournalEntryRecord = {
      id: generateWorkspaceId(),
      workspaceId,
      date: cleanDate,
      tasksPerformed: content.tasksPerformed,
      learnings: content.learnings,
      challenges: content.challenges,
      dailyReflection: content.dailyReflection,
      additionalNotes: content.additionalNotes,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      editedAt: null,
    };
    await database.journalEntries.put(created);
    return created;
  });
}

/**
 * Explicitly marks a journal entry as Completed.
 * Requires non-empty Tasks Performed content.
 * Preserves original `completedAt` and marks `editedAt` if re-saved with changes after completion.
 */
export async function markJournalEntryCompleted(
  workspaceId: string,
  date: string,
  content: JournalContentFields,
  database: TempusDatabase = db,
): Promise<JournalEntryRecord> {
  const cleanDate = date.trim();
  if (!ISO_DATE_RE.test(cleanDate)) {
    throw new JournalValidationError('Please select a valid date (YYYY-MM-DD).');
  }
  if (content.tasksPerformed.trim().length === 0) {
    throw new JournalValidationError(
      'Tasks Performed is required before marking this journal entry as Completed.',
    );
  }

  return database.transaction('rw', database.journalEntries, async () => {
    const existing = await database.journalEntries
      .where('[workspaceId+date]')
      .equals([workspaceId, cleanDate])
      .first();

    const now = new Date().toISOString();

    if (existing) {
      const contentChanged = !isJournalContentEqual(existing, content);
      if (existing.status === 'completed' && !contentChanged) {
        return existing;
      }

      const updated: JournalEntryRecord = {
        ...existing,
        tasksPerformed: content.tasksPerformed,
        learnings: content.learnings,
        challenges: content.challenges,
        dailyReflection: content.dailyReflection,
        additionalNotes: content.additionalNotes,
        status: 'completed',
        completedAt: existing.completedAt ?? now,
        editedAt: existing.status === 'completed' && contentChanged ? now : existing.editedAt,
        updatedAt: now,
      };
      await database.journalEntries.put(updated);
      return updated;
    }

    const created: JournalEntryRecord = {
      id: generateWorkspaceId(),
      workspaceId,
      date: cleanDate,
      tasksPerformed: content.tasksPerformed,
      learnings: content.learnings,
      challenges: content.challenges,
      dailyReflection: content.dailyReflection,
      additionalNotes: content.additionalNotes,
      status: 'completed',
      createdAt: now,
      updatedAt: now,
      completedAt: now,
      editedAt: null,
    };
    await database.journalEntries.put(created);
    return created;
  });
}

export async function deleteJournalEntry(
  workspaceId: string,
  entryId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.journalEntries, async () => {
    const existing = await database.journalEntries.get(entryId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Journal entry not found in this workspace.');
    }
    await database.journalEntries.delete(entryId);
  });
}
