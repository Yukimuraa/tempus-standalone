import { useCallback, useEffect, useState } from 'react';
import type { WorkingScheduleData } from '../types/onboarding';
import type { NotificationRecord, ReminderSettingsRecord } from '../types/reminders';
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

const REMINDERS_UPDATED_EVENT = 'tempus:reminders-updated';
const CHECK_INTERVAL_MS = 60_000;

export function emitRemindersUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REMINDERS_UPDATED_EVENT));
  }
}

export function useReminders(workspaceId: string | null, schedule: WorkingScheduleData | null) {
  const [settings, setSettings] = useState<ReminderSettingsRecord>(() =>
    createDefaultReminderSettings(workspaceId ?? ''),
  );
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(workspaceId));

  const refresh = useCallback(async () => {
    if (!workspaceId) {
      setNotifications([]);
      setLoading(false);
      return;
    }
    try {
      const [nextSettings, nextNotifs] = await Promise.all([
        getReminderSettings(workspaceId),
        listNotifications(workspaceId),
      ]);
      setSettings(nextSettings);
      setNotifications(nextNotifs);
    } catch {
      // Keep UI usable if transient read error occurs
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  const checkAndRefresh = useCallback(async () => {
    if (!workspaceId) return;
    try {
      await syncDueReminders(workspaceId, schedule);
    } catch {
      // Never break app rendering if reminder check fails
    }
    await refresh();
  }, [workspaceId, schedule, refresh]);

  useEffect(() => {
    void checkAndRefresh();
    if (!workspaceId) return;

    const timer = window.setInterval(() => {
      void checkAndRefresh();
    }, CHECK_INTERVAL_MS);

    const onUpdated = () => {
      void refresh();
    };
    window.addEventListener(REMINDERS_UPDATED_EVENT, onUpdated);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener(REMINDERS_UPDATED_EVENT, onUpdated);
    };
  }, [workspaceId, checkAndRefresh, refresh]);

  const updateSettings = useCallback(
    async (
      patch: Partial<Omit<ReminderSettingsRecord, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>,
    ) => {
      if (!workspaceId) return;
      const saved = await saveReminderSettings(workspaceId, patch);
      setSettings(saved);
      await syncDueReminders(workspaceId, schedule, { notifyBrowser: false });
      emitRemindersUpdated();
      await refresh();
    },
    [workspaceId, schedule, refresh],
  );

  const setRead = useCallback(
    async (id: string, isRead: boolean = true) => {
      if (!workspaceId) return;
      await markNotificationRead(workspaceId, id, isRead);
      emitRemindersUpdated();
    },
    [workspaceId],
  );

  const markAllRead = useCallback(async () => {
    if (!workspaceId) return;
    await markAllNotificationsRead(workspaceId);
    emitRemindersUpdated();
  }, [workspaceId]);

  const clearAll = useCallback(async () => {
    if (!workspaceId) return;
    await clearNotifications(workspaceId);
    emitRemindersUpdated();
  }, [workspaceId]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return {
    settings,
    notifications,
    unreadCount,
    loading,
    updateSettings,
    setRead,
    markAllRead,
    clearAll,
    refresh,
    checkAndRefresh,
  };
}
