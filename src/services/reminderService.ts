import { db, type TempusDatabase } from '../db/database';
import type { WorkingScheduleData } from '../types/onboarding';
import type { NotificationRecord, ReminderSettingsRecord } from '../types/reminders';
import { formatLocalIsoDate } from './calendarCalculations';
import { evaluateDueReminders } from './reminderScheduler';
import { generateWorkspaceId } from './workspaceKey';

export function createDefaultReminderSettings(workspaceId: string): ReminderSettingsRecord {
  const now = new Date().toISOString();
  return {
    id: generateWorkspaceId(),
    workspaceId,
    enabled: true,
    timeInEnabled: true,
    timeInMinutesBefore: 15,
    timeOutEnabled: true,
    timeOutMinutesOffset: 0,
    dailyJournalEnabled: true,
    dailyJournalTime: '18:00',
    ojtProgressEnabled: true,
    ojtProgressDayOfWeek: 0, // Sunday
    ojtProgressTime: '18:00',
    createdAt: now,
    updatedAt: now,
  };
}

export async function getReminderSettings(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<ReminderSettingsRecord> {
  const existing = await database.reminderSettings
    .where('workspaceId')
    .equals(workspaceId)
    .first();
  if (existing) return existing;
  return createDefaultReminderSettings(workspaceId);
}

export async function saveReminderSettings(
  workspaceId: string,
  patch: Partial<Omit<ReminderSettingsRecord, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>,
  database: TempusDatabase = db,
): Promise<ReminderSettingsRecord> {
  return database.transaction('rw', database.reminderSettings, async () => {
    const existing = await database.reminderSettings
      .where('workspaceId')
      .equals(workspaceId)
      .first();
    const now = new Date().toISOString();
    const base = existing ?? createDefaultReminderSettings(workspaceId);
    const updated: ReminderSettingsRecord = {
      ...base,
      ...patch,
      workspaceId,
      updatedAt: now,
    };
    await database.reminderSettings.put(updated);
    return updated;
  });
}

export async function listNotifications(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<NotificationRecord[]> {
  const all = await database.notifications
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markNotificationRead(
  workspaceId: string,
  notificationId: string,
  isRead: boolean = true,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.notifications, async () => {
    const found = await database.notifications.get(notificationId);
    if (!found || found.workspaceId !== workspaceId) return;
    await database.notifications.put({
      ...found,
      isRead,
      readAt: isRead ? new Date().toISOString() : null,
    });
  });
}

export async function markAllNotificationsRead(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.notifications, async () => {
    const all = await database.notifications
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();
    const now = new Date().toISOString();
    for (const item of all) {
      if (!item.isRead) {
        await database.notifications.put({ ...item, isRead: true, readAt: now });
      }
    }
  });
}

export async function clearNotifications(
  workspaceId: string,
  database: TempusDatabase = db,
): Promise<void> {
  await database.notifications.where('workspaceId').equals(workspaceId).delete();
}

export type BrowserNotificationPermissionState = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates due reminders for today, inserts deduplicated notification records in IndexedDB,
 * and triggers browser notifications when permission is granted.
 */
export async function syncDueReminders(
  workspaceId: string,
  schedule: WorkingScheduleData | null,
  options?: { now?: Date; notifyBrowser?: boolean },
  database: TempusDatabase = db,
): Promise<NotificationRecord[]> {
  const now = options?.now ?? new Date();
  const todayIso = formatLocalIsoDate(now);

  const created = await database.transaction(
    'rw',
    [
      database.reminderSettings,
      database.calendarHolidays,
      database.attendanceRecords,
      database.journalEntries,
      database.notifications,
    ],
    async () => {
      const settings =
        (await database.reminderSettings.where('workspaceId').equals(workspaceId).first()) ??
        createDefaultReminderSettings(workspaceId);

      if (!settings.enabled) return [];

      const [holidays, todayAttendance, todayJournal, existingNotifs] = await Promise.all([
        database.calendarHolidays.where('workspaceId').equals(workspaceId).toArray(),
        database.attendanceRecords
          .where('[workspaceId+date]')
          .equals([workspaceId, todayIso])
          .first(),
        database.journalEntries
          .where('[workspaceId+date]')
          .equals([workspaceId, todayIso])
          .first(),
        database.notifications.where('workspaceId').equals(workspaceId).toArray(),
      ]);

      const existingDedupeKeys = new Set(existingNotifs.map((n) => n.dedupeKey));
      const candidates = evaluateDueReminders({
        now,
        settings,
        schedule,
        holidays,
        todayAttendance: todayAttendance ?? null,
        todayJournal: todayJournal ?? null,
        existingDedupeKeys,
      });

      const inserted: NotificationRecord[] = [];
      const createdAt = now.toISOString();

      for (const candidate of candidates) {
        const record: NotificationRecord = {
          id: generateWorkspaceId(),
          workspaceId,
          type: candidate.type,
          dedupeKey: candidate.dedupeKey,
          title: candidate.title,
          description: candidate.description,
          route: candidate.route,
          scheduledFor: candidate.scheduledFor,
          isRead: false,
          readAt: null,
          createdAt,
        };
        await database.notifications.put(record);
        inserted.push(record);
      }

      return inserted;
    },
  );

  if (options?.notifyBrowser !== false) {
    for (const item of created) {
      showBrowserNotification(item.title, item.description);
    }
  }

  return created;
}
