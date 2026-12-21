import { db, type TempusDatabase } from '../db/database';
import type {
  CalendarHolidayRecord,
  HolidayCategory,
  HolidaySource,
  PhilippineHolidaySuggestion,
} from '../types/calendar';
import { generateWorkspaceId } from './workspaceKey';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface AddCalendarHolidayInput {
  date: string;
  name: string;
  category: HolidayCategory;
  source?: HolidaySource;
  isConfirmed?: boolean;
  notes?: string;
}

export async function listCalendarHolidays(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<CalendarHolidayRecord[]> {
  const all = await database.calendarHolidays
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return all.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export async function addCalendarHoliday(
  workspaceId: string,
  input: AddCalendarHolidayInput,
  database: TempusDatabase = db,
): Promise<CalendarHolidayRecord> {
  const date = input.date.trim();
  const name = input.name.trim();
  if (!ISO_DATE_RE.test(date)) {
    throw new Error('Please enter a valid date (YYYY-MM-DD).');
  }
  if (!name) {
    throw new Error('Please enter a holiday or day-off name.');
  }

  return database.transaction('rw', database.calendarHolidays, async () => {
    const existingForDate = await database.calendarHolidays
      .where('workspaceId')
      .equals(workspaceId)
      .filter((h) => h.date === date && h.category === input.category)
      .first();

    if (existingForDate) {
      throw new Error(`A "${input.category.replace(/_/g, ' ')}" entry already exists for ${date}.`);
    }

    const now = new Date().toISOString();
    const record: CalendarHolidayRecord = {
      id: generateWorkspaceId(),
      workspaceId,
      date,
      name,
      category: input.category,
      source: input.source ?? 'custom',
      isConfirmed: input.isConfirmed ?? true,
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await database.calendarHolidays.put(record);
    return record;
  });
}

export async function updateCalendarHoliday(
  workspaceId: string,
  holidayId: string,
  patch: Partial<Pick<CalendarHolidayRecord, 'date' | 'name' | 'category' | 'notes' | 'isConfirmed'>>,
  database: TempusDatabase = db,
): Promise<CalendarHolidayRecord> {
  return database.transaction('rw', database.calendarHolidays, async () => {
    const existing = await database.calendarHolidays.get(holidayId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Holiday entry not found in this workspace.');
    }

    const nextDate = (patch.date ?? existing.date).trim();
    const nextName = (patch.name ?? existing.name).trim();
    const nextCategory = patch.category ?? existing.category;

    if (!ISO_DATE_RE.test(nextDate)) {
      throw new Error('Please enter a valid date (YYYY-MM-DD).');
    }
    if (!nextName) {
      throw new Error('Holiday name cannot be empty.');
    }

    const duplicate = await database.calendarHolidays
      .where('workspaceId')
      .equals(workspaceId)
      .filter((h) => h.id !== holidayId && h.date === nextDate && h.category === nextCategory)
      .first();

    if (duplicate) {
      throw new Error(`Another entry with the same category already exists for ${nextDate}.`);
    }

    const updated: CalendarHolidayRecord = {
      ...existing,
      date: nextDate,
      name: nextName,
      category: nextCategory,
      isConfirmed: patch.isConfirmed ?? existing.isConfirmed,
      notes: patch.notes !== undefined ? patch.notes.trim() || undefined : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    await database.calendarHolidays.put(updated);
    return updated;
  });
}

export async function deleteCalendarHoliday(
  workspaceId: string,
  holidayId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.calendarHolidays, async () => {
    const existing = await database.calendarHolidays.get(holidayId);
    if (!existing || existing.workspaceId !== workspaceId) {
      throw new Error('Holiday entry not found in this workspace.');
    }
    await database.calendarHolidays.delete(holidayId);
  });
}

/**
 * Confirms selected Philippine holiday suggestions into the active workspace.
 * Skips any entry that already exists for the same [date + category].
 */
export async function confirmSuggestedHolidays(
  workspaceId: string,
  suggestions: PhilippineHolidaySuggestion[],
  database: TempusDatabase = db,
): Promise<{ added: number; skipped: number }> {
  return database.transaction('rw', database.calendarHolidays, async () => {
    const existing = await database.calendarHolidays
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();

    const keys = new Set(existing.map((h) => `${h.date}:${h.category}`));
    const now = new Date().toISOString();
    let added = 0;
    let skipped = 0;

    for (const s of suggestions) {
      const k = `${s.date}:${s.category}`;
      if (keys.has(k)) {
        skipped += 1;
        continue;
      }
      keys.add(k);
      await database.calendarHolidays.put({
        id: generateWorkspaceId(),
        workspaceId,
        date: s.date,
        name: s.name,
        category: s.category,
        source: 'ph_suggestion',
        isConfirmed: true,
        ...(s.note ? { notes: s.note } : {}),
        createdAt: now,
        updatedAt: now,
      });
      added += 1;
    }

    return { added, skipped };
  });
}
